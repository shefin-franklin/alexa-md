// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const config = require("../../config");
const context = require("../context");
const { Message, mediaClass } = require("../../lib/classes");
const { commands, patternFor, commandName, currentHandlerPrefix } = require("../plugins/registry");
const { derived } = require("../config/derived");
const { parseBool } = require("../config/store");
const { isOwner, isStatus, adminAccessFor, isGroupAdmin } = require("../identity");
const { parseText, isControlMessage } = require("./normalize");
const { classify, POLICY } = require("./errors");
const advanced = require("../advanced/commands");
const operations = require("../advanced/operations");
const state = require("../advanced/state");
const { createQueue } = require("./queue");

const { parse, groupOn } = require("./group-access");
const groupAccess = derived("GROUP_ACCESS", parse);

const disabledCommandList = derived("DISABLED_COMMANDS", (raw) =>
  Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [],
);

const parseAliases = (raw) => {
  const map = new Map();
  for (const pair of typeof raw === "string" ? raw.split(",") : []) {
    const [alias, target] = pair.split("=").map((s) => s?.trim().toLowerCase());
    if (alias && target) map.set(alias, target);
  }
  return map;
};
const aliasMap = derived("ALIASES", parseAliases);

const wordAfterPrefix = new Map();
function applyAlias(text) {
  const aliases = aliasMap();
  if (!aliases.size || !text) return text;
  const prefix = currentHandlerPrefix();
  let re = wordAfterPrefix.get(prefix);
  if (!re) {
    wordAfterPrefix.clear();
    re = new RegExp(`(${prefix})(\\S+)`, "su");
    wordAfterPrefix.set(prefix, re);
  }
  const m = text.match(re);
  const target = m && aliases.get(m[2].toLowerCase());
  return target ? m[1] + target + text.slice(m[0].length) : text;
}

const positiveInt = (value, fallback) => {
  const n = parseInt(value, 10);
  return n > 0 ? n : fallback;
};

const queue = createQueue({
  limit: () => positiveInt(config.CMD_CONCURRENCY, 8),
  timeout: () => positiveInt(config.CMD_TIMEOUT, 300) * 1000,
  onTimeout: ({ name, jid }) =>
    console.warn(`[dispatcher] ${name} in ${jid} is still running after the command timeout`),
});

function matches(cmd, env, pattern = cmd.pattern) {
  const { msg, text, parsedText, jid } = env;
  if (cmd.on && (jid.endsWith("@newsletter") || (isStatus(jid) && !cmd.status))) return false;
  if (cmd.on && cmd.on !== "group-update" && isControlMessage(msg.message)) return false;
  if (pattern !== undefined && (typeof parsedText !== "string" || !pattern.test(parsedText))) return false;
  const MediaType = mediaClass(cmd.on);
  if (MediaType) return Boolean(MediaType.content(msg.message));
  switch (cmd.on) {
    case undefined: return pattern !== undefined;
    case "text": return Boolean(text);
    case "button":
      return Boolean(msg.message?.buttonsResponseMessage || msg.message?.listResponseMessage ||
        msg.message?.templateButtonReplyMessage || msg.message?.interactiveResponseMessage);
    case "message": return Boolean(msg.message);
    case "group-update": return Boolean(msg.messageStubType);
    default: return false;
  }
}

const isOwnerMessage = (env) => Boolean(env.fromMe) || isOwner(env.sender, env.sock);
const answersTo = (env) => !config.isPrivate || isOwnerMessage(env);

function permitted(cmd, env) {
  if (cmd.selfOnly) return Boolean(env.fromMe);
  if (cmd.advanced && env.isGroup && operations.delegated(commandName(cmd), env.featureSettings?.roles, env.sender)) return true;
  if (cmd.on === "group-update") return true;
  if (!cmd.fromMe) return true;
  return isOwnerMessage(env);
}

const nameOf = commandName;

async function mayInvoke(cmd, env) {
  if (!cmd.adminOnly || isOwnerMessage(env)) return true;
  if (!env.jid.endsWith("@g.us") || !adminAccessFor(env.jid)) return false;
  try {
    return await isGroupAdmin(env.sock, env.jid, env.sender);
  } catch {
    return false;
  }
}

const isUserCommand = (cmd) => Boolean(cmd.pattern && !cmd.on);
const showReactions = (cmd, env) =>
  isUserCommand(cmd) &&
  (parseBool(config.CMD_REACTION) ?? Boolean(config.CMD_REACTION)) &&
  answersTo(env);

async function react(env, cmd, emoji) {
  try {
    await env.sock.sendMessage(env.jid, { react: { text: emoji, key: env.msg.key } });
  } catch (error) {
    console.error(`Error sending reaction for command ${cmd.pattern}:`, error);
  }
}

const INFRA_LOG_INTERVAL = 60_000;
let infraLoggedAt = 0;
let infraSkipped = 0;
function logInfra(cmd, error) {
  const now = Date.now();
  if (now - infraLoggedAt < INFRA_LOG_INTERVAL) {
    infraSkipped++;
    return;
  }
  const skipped = infraSkipped ? ` (${infraSkipped} more since the last log)` : "";
  infraLoggedAt = now;
  infraSkipped = 0;
  console.error(`[dispatcher] database error in ${cmd.pattern || cmd.on}${skipped}:`, error?.message || error);
}

async function handleError(cmd, env, error) {
  const crossed = await reportError(cmd, env, error);
  if (!crossed && showReactions(cmd, env)) await react(env, cmd, "");
}

async function reportError(cmd, env, error) {
  if (config.NOLOG === "true") return false;
  const kind = classify(error);
  const policy = POLICY[kind];
  if (policy.log === "infra") {
    logInfra(cmd, error);
  } else if (policy.log === "error") {
    console.error(`[dispatcher] ${cmd.pattern || cmd.on} failed in ${env.jid}:`, error?.stack || error);
  } else if (policy.log === "warn") {
    console.warn(`[dispatcher] ${cmd.pattern || cmd.on} was rate limited in ${env.jid}: ${error?.message}`);
  } else if (policy.log === "debug") {
    config.logger?.debug?.({ err: error?.message }, "command failed on a connection error");
  }
  if (config.DEBUG) console.log(error);
  const quiet = !answersTo(env);
  const ownerSees = (kind === "bug" || kind === "rate-limit") && isOwnerMessage(env);
  // listeners run on messages not addressed to the bot, so never post their errors
  if (!quiet && isUserCommand(cmd) && (policy.reply || ownerSees) && error?.message?.trim()) {
    try {
      await env.sock.sendMessage(
        env.jid,
        { text: "_" + error.message.trim() + "_" },
        { quoted: env.msg },
      );
    } catch {
      return false;
    }
  }
  if (quiet || !policy.react || !isUserCommand(cmd)) return false;
  await react(env, cmd, "❌");
  return true;
}

const brokenConstructors = new WeakSet();

function build(cmd, env) {
  const Type = mediaClass(cmd.on) || Message;
  return new Type(env.sock, env.msg);
}

async function prepare(cmd, env, disabled, pattern) {
  const { msg, sock, jid } = env;
  if (!(await mayInvoke(cmd, env))) return null;
  const tracked = isUserCommand(cmd) && env.featureSettings;
  if (tracked && !operations.check(nameOf(cmd), tracked, isOwnerMessage(env), env.sender)) {
    state.metrics().denied++;
    if (isOwnerMessage(env)) await sock.sendMessage(jid, { text: "This feature is disabled. Check the account flags." });
    return null;
  }
  if (!config.READ_MESSAGES && config.READ_COMMAND && cmd.on === undefined && answersTo(env)) {
    await sock.readMessages([msg.key]);
  }
  if (cmd.pattern && disabled.includes(nameOf(cmd))) {
    if (answersTo(env)) {
      await sock.sendMessage(
        jid,
        { text: require("../../plugins/utils/lang").getString("guards").COMMAND_DISABLED },
        { quoted: msg },
      );
    }
    return null;
  }
  if (showReactions(cmd, env)) await react(env, cmd, "🔃");
  const match = env.text ? env.parsedText.match(pattern) : null;

  let whats;
  try {
    whats = build(cmd, env);
    if (isUserCommand(cmd)) whats.useCaptionMedia?.();
  } catch (error) {
    if (!brokenConstructors.has(cmd.function)) {
      brokenConstructors.add(cmd.function);
      console.error(`[dispatcher] cannot build the message object for ${cmd.on}:`, error?.stack || error);
    }
    return null;
  }

  return async () => {
    let outcome = "ok";
    const typing = tracked?.typing && typeof sock.sendPresenceUpdate === "function";
    if (tracked) state.metrics().commands++;
    if (typing) await sock.sendPresenceUpdate("composing", jid).catch(() => {});
    try {
      await cmd.function(whats, match);
      if (showReactions(cmd, env)) await react(env, cmd, "✅");
    } catch (error) {
      outcome = "failed";
      if (tracked) state.metrics().failed++;
      await handleError(cmd, env, error);
    } finally {
      if (typing) await sock.sendPresenceUpdate("paused", jid).catch(() => {});
      if (tracked) await state.audit(nameOf(cmd), outcome).catch(() => console.warn("Audit entry could not be saved."));
    }
  };
}

function runCommand(cmd, env, disabled, pattern) {
  const prepared = prepare(cmd, env, disabled, pattern);
  if (!isUserCommand(cmd) || cmd.bypassQueue) return prepared.then((run) => run?.());
  prepared.catch(() => {});
  return queue(
    `${context.accountId() || "_"}:${env.jid}`,
    async () => {
      const run = await prepared;
      if (run) await run();
    },
    { name: String(cmd.pattern), jid: env.jid },
  );
}

async function dispatch(env) {
  const route = advanced.resolve(applyAlias(parseText(env.text)), env);
  env.parsedText = route.text;
  if (context.accountId() && !env.offline) {
    env.featureSettings = await state.read("settings");
    require("../advanced/events").incoming(env, env.featureSettings).catch(() => console.warn("Event notification failed."));
  }
  const disabled = disabledCommandList();
  const groupOff = env.jid.endsWith("@g.us") && !groupOn(groupAccess(), env.jid) && !isOwnerMessage(env);
  for (const cmd of commands) {
    try {
      if (env.offline && !cmd.offline) continue;
      if (isUserCommand(cmd) && (route.unavailable || (route.exact && cmd !== route.exact))) continue;
      const pattern = patternFor(cmd);
      if (!matches(cmd, env, pattern) || !permitted(cmd, env)) continue;
      if (groupOff && (isUserCommand(cmd) || cmd.followUp)) continue;
      runCommand(cmd, env, disabled, pattern).catch((error) => {
        console.error(`[dispatcher] ${cmd.pattern || cmd.on} failed before it started:`, error?.stack || error);
      });
    } catch (error) {
      console.error("[dispatcher] could not match a command:", error?.stack || error);
    }
  }
}

module.exports = { dispatch, matches, permitted, answersTo, runCommand, handleError, queue, parseAliases, applyAlias };
