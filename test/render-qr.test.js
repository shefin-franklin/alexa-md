"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
process.env.DATABASE_URL = process.env.SQLITE_PATH = ":memory:";
process.env.SESSION = "qr:main";
process.env.RENDER = "true";
process.env.USE_SERVER = "true";

const { showRenderQr, clearQr, handleRenderQr } = require("../dashboard/render-qr");

test("Render QR access is private, rotates the image, and ends with the socket", async (t) => {
  const bot = { sock: {}, sessionId: "local-main" };
  const manager = { bots: new Map([[bot.sessionId, bot]]) };
  const server = http.createServer((req, res) => {
    const path = req.url.split("?")[0];
    if (!handleRenderQr(req, res, manager, path)) res.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    clearQr(bot.sock);
    server.close();
  });
  const url = "http://127.0.0.1:" + server.address().port + "/qr";
  const image = key => fetch(url + "/image", { headers: { Authorization: "Bearer " + key } });
  const logs = [];
  t.mock.method(console, "log", line => logs.push(line));
  assert.equal(showRenderQr(bot, bot.sock, "first QR"), true);
  const key = logs[0].split(" ").pop();
  assert.match(key, /^[\w-]{24}$/);
  const logsForChat = require("../lib/utils/logbuffer");
  logsForChat._push("out", logs[0]);
  assert.ok(!logsForChat.getLogs("out", 1, {}).text.includes(key));
  const page = await (await fetch(url)).text();
  assert.ok(!page.includes(key) && !page.includes("first QR"));
  assert.equal((await fetch(url + "/image")).status, 401);
  assert.equal((await fetch(url + "/image?key=" + key)).status, 401);
  assert.equal((await image("x".repeat(24))).status, 401);
  const first = await image(key);
  assert.equal(first.status, 200);
  assert.match(first.headers.get("cache-control"), /no-store/);
  assert.equal(first.headers.get("content-type"), "image/png");
  const png = Buffer.from(await first.arrayBuffer());
  assert.equal(png.toString("ascii", 1, 4), "PNG");

  showRenderQr(bot, bot.sock, "next QR");
  assert.equal(logs.length, 1);
  const next = await image(key);
  assert.equal(next.status, 200);
  assert.notDeepEqual(Buffer.from(await next.arrayBuffer()), png);
  clearQr(bot.sock);
  assert.equal((await image(key)).status, 401);

  bot.sock = {};
  showRenderQr(bot, bot.sock, "another QR");
  assert.equal((await image(key)).status, 401);
  const otherKey = logs[1].split(" ").pop();
  bot.isConnected = true;
  assert.equal((await image(otherKey)).status, 401);
  bot.isConnected = false;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  showRenderQr(bot, bot.sock, "final QR");
  t.mock.timers.tick(66000);
  t.mock.timers.reset();
  assert.equal((await image(otherKey)).status, 401);
  bot.hatch = {};
  assert.equal(showRenderQr(bot, bot.sock, "hatch"), false);
  delete process.env.RENDER;
  assert.equal((await fetch(url)).status, 404);
});
