"use strict";

const { commands, commandName, patternFor, first, fail, helpPrefix } = require("./commands");
const state = require("./state");
const config = require("../../config");

// The web console and model may only suggest commands from this list.
// No configuration, shell, plugin installation, secrets or raw socket access.
const allowed = new Set(("poll group groupinfo admins groupsettings note remind reminders cancelremind " +
  "pin react warn rmwarn mute unmute gname gdesc glock gunlock antispam antilink " +
  "welcome goodbye automute autounmute wrapped agentwatchers").split(" "));

async function execute(m, input, source) {
  const [name, args] = first(input.replace(/^[.#]/, ""));
  if (!allowed.has(name) || !m.fromMe) fail("This command requires direct use in WhatsApp.");
  const settings = await state.read("settings");
  const disabled = String(config.DISABLED_COMMANDS || "").split(",");
  if (source === "agent" && (settings.flags?.agent === false || disabled.includes("agent") || disabled.includes("ask")))
    fail("Agent actions disabled.");
  if (disabled.includes(name) || !require("./operations").check(name, settings, true)) fail("Command disabled.");
  const cmd = commands.find(c => c.pattern && commandName(c) === name);
  if (!cmd) fail("Command unavailable.");
  const text = helpPrefix() + name + (args ? " " + args : "");
  const match = text.match(patternFor(cmd));
  if (!match) fail("Check the command arguments.");
  try {
    const owner = Object.create(m);
    owner.text = owner.message = text;
    await cmd.function(owner, match);
  } catch (err) {
    await state.audit(name, "failed", source);
    throw err;
  }
  await state.audit(name, "ok", source);
}

module.exports = { execute, allowed };
