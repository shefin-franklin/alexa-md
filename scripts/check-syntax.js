"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { Script } = require("node:vm");
const { wrap } = require("node:module");

let checked = 0;
function check(file) {
  if (file.endsWith(".mjs")) execFileSync(process.execPath, ["--check", file]);
  else if (file.endsWith(".js")) new Script(wrap(fs.readFileSync(file, "utf8")), { filename: file });
  else return;
  checked++;
}

for (const entry of fs.readdirSync(".", { withFileTypes: true })) {
  if (entry.isFile()) check(entry.name);
}
for (const folder of ["dashboard", "languages", "lib", "plugins", "scripts", "test"]) {
  for (const file of fs.readdirSync(folder, { recursive: true })) check(path.join(folder, file));
}
console.log(`Checked ${checked} source files`);
