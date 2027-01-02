"use strict";

const { register, fail, say } = require("./commands");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(require("node:child_process").execFile);

async function render(text, kind) {
  if (!text || text.length > 160) fail("Supply up to 160 characters.");
  const Jimp = require("jimp");
  const font = await Jimp.loadFont(Jimp.FONT_SANS_32_WHITE);
  const base = new Jimp(512, 512, kind === "quote" ? 0x152836ff : 0x00000000);
  base.print(font, 24, 16, { text, alignmentX: Jimp.HORIZONTAL_ALIGN_CENTER, alignmentY: Jimp.VERTICAL_ALIGN_MIDDLE }, 464, 480);
  if (kind === "quote") return base.getBufferAsync(Jimp.MIME_PNG);
  const dir = await fs.mkdtemp(require("../helpers").uniqueTempPath("text-"));
  try {
    const colors = kind === "attp" ? [0xffcc66ff, 0x44ddffff, 0xff88ccff, 0x88ff99ff] : [0xffffffff];
    for (const [i, color] of colors.entries()) {
      const frame = base.clone();
      frame.scan(0, 0, 512, 512, function (x, y, pos) {
        if (this.bitmap.data[pos + 3]) this.bitmap.data.writeUInt32BE(color, pos);
      });
      await frame.writeAsync(path.join(dir, i + ".png"));
    }
    await exec(process.env.FFMPEG_PATH || "ffmpeg", ["-loglevel","error","-framerate","4","-i","%d.png","-c:v","libwebp","-loop","0","out.webp"], { cwd: dir, timeout: 20000 });
    return await fs.readFile(path.join(dir, "out.webp"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function install() {
  for (const kind of ["quote","ttp","attp"]) register(kind, "<text>", "Make a " + (kind === "quote" ? "quote image" : "text sticker"), "edit", async (m, input) => {
    const buffer = await render(input || m.reply_message?.text, kind);
    return m.sendMessage(buffer, kind === "quote" ? "image" : "sticker", { quoted: m.data });
  });
  register("exif", "", "Read sticker pack metadata", "edit", async m => {
    if (!m.reply_message?.sticker) fail("Reply to a sticker.");
    const img = new (require("node-webpmux").Image)();
    await img.load(await m.reply_message.download("buffer"));
    const exif = img.exif?.toString("utf8") || "";
    let data;
    try { data = JSON.parse(exif.slice(exif.indexOf("{"), exif.lastIndexOf("}") + 1)); }
    catch { fail("No readable sticker pack metadata."); }
    return say(m, [data["sticker-pack-name"], data["sticker-pack-publisher"], data["sticker-pack-id"]].filter(Boolean).join("\n"));
  });
  if (!require("../features").privateServices) return;
  register("removebg", "", "Submit a replied image to remove.bg", "edit", async m => {
    if (!await require("../../plugins/utils/guards").hostOnly(m)) return;
    if (!process.env.REMOVEBG_API_KEY || !m.reply_message?.image) fail("Configure REMOVEBG_API_KEY and reply to an image.");
    const data = await m.reply_message.download("buffer");
    if (data.length > 10000000) fail("Image exceeds 10 MB.");
    const body = new FormData();
    body.set("image_file", new Blob([data]), "image.jpg");
    const res = await fetch("https://api.remove.bg/v1.0/removebg", { method: "POST", body,
      headers: { "X-Api-Key": process.env.REMOVEBG_API_KEY }, signal: AbortSignal.timeout(30000), redirect: "error" });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) fail("Background removal failed.");
    return m.sendMessage(Buffer.from(await res.arrayBuffer()), "image");
  }, { self: true });
}

module.exports = { install, render };
