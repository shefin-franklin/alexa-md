"use strict";

const fs = require("node:fs");
const path = require("node:path");

const PLUGIN_DIR = path.resolve(__dirname, "../../plugins");
const categories = ["essential", "group", "moderation", "owner", "media", "optional"];
const builtin = new Set(require("./builtin.json"));
const isShippedFile = name => builtin.has(name.toLowerCase());

function pluginFiles(root = PLUGIN_DIR) {
  const files = new Map();
  for (const category of [...categories, ""]) {
    const dir = path.join(root, category);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
      // Root plugins keep their require("../main") path. Bundled names are reserved.
      if (!category && (isShippedFile(entry.name.slice(0, -3)) || files.has(entry.name))) continue;
      if (files.has(entry.name)) throw new Error("Duplicate plugin: " + entry.name);
      files.set(entry.name, path.join(dir, entry.name));
    }
  }
  // Preserve the original flat directory's registration order across categories.
  return [...files.keys()].sort().map(name => files.get(name));
}

module.exports = { PLUGIN_DIR, pluginFiles, isShippedFile };
