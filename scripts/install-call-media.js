"use strict";

// Optional prebuilt dependencies from the upstream version used by this
// checkout. Do not load the worker or import any upstream application code.
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const revision = "9de60fd1a5ffcdf1b1c27cd8870e09245634e9ba";
const files = [
  ["voicecall.rgnk", 3169779, "65ecdb12cd108af1123504b4436ab78159229c23a25a88123c231a6e0b98b011"],
  ["libmlow.generated.mjs", 642918, "5671c53a76e0fcbdebc97b7b643629d9ab0b61d02093ece0c2e842b3467c5108"],
];

async function download(name, size) {
  const url = `https://raw.githubusercontent.com/souravkl11/raganork-md/${revision}/core/calls/${name}`;
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${name} download failed (HTTP ${response.status})`);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > size) throw new Error(`Unexpected size for ${name}`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function install(directory, get = download) {
  const missing = [];
  for (const [name, size, hash] of files) {
    const target = path.join(directory, name);
    const existing = await fs.readFile(target).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    const data = existing ?? await get(name, size);
    if (data.length !== size || createHash("sha256").update(data).digest("hex") !== hash) {
      throw new Error(`Unexpected ${existing ? "local file" : "download"} for ${name}. No files changed.`);
    }
    if (!existing) missing.push({ target, data });
  }
  // Check both files before publishing either. Never replace a local build.
  for (const { target, data } of missing) {
    const temp = await fs.mkdtemp(path.join(directory, ".media-"));
    const staged = path.join(temp, "download");
    try {
      await fs.writeFile(staged, data);
      await fs.link(staged, target);
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  }
}

module.exports = { install };
if (require.main === module) {
  install(path.resolve(__dirname, "../lib/connection/calls")).then(() => {
    console.log(`Verified Raganork call media at ${revision}. Restart Alexa MD to use it.`);
  }).catch(error => {
    console.error(error.message, error.cause?.message || "");
    process.exitCode = 1;
  });
}
