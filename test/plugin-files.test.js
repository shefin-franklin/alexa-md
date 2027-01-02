"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { PLUGIN_DIR, pluginFiles } = require("../lib/handlers/plugin-files");

test("each bundled plugin has a reserved name and loads from a category", () => {
  const bundled = pluginFiles().filter(file => path.dirname(file) !== PLUGIN_DIR);
  const filenames = bundled.map(file => path.basename(file));
  const expected = require("../lib/handlers/builtin.json").map(name => name + ".js");
  assert.deepEqual(filenames, expected.sort());
});

test("discovery preserves filename order, protects bundled names and ignores helper directories", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alexa-plugins-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const file of [
    "owner/manage.js", "essential/commands.js", "group/welcome.js", "hello.js",
    "commands.js", "MANAGE.js", "misc/utils.js", "owner/data.json", "group/nested/skip.js",
  ]) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), "");
  }
  assert.deepEqual(pluginFiles(dir), [
    "essential/commands.js", "hello.js", "owner/manage.js", "group/welcome.js",
  ].map(file => path.join(dir, file)));
  fs.writeFileSync(path.join(dir, "group/manage.js"), "");
  assert.throws(() => pluginFiles(dir), /Duplicate plugin: manage\.js/);
});
