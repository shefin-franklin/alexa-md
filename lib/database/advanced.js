"use strict";

const { DataTypes } = require("sequelize");
const { sequelize } = require(".");
const context = require("../utils/context");
const { UserError } = require("../handlers/errors");

const Entry = sequelize.define("alexa_feature", {
  account: { type: DataTypes.STRING, primaryKey: true },
  space: { type: DataTypes.STRING, primaryKey: true },
  value: { type: DataTypes.TEXT, allowNull: false },
}, { tableName: "alexa_features" });

function account() {
  const id = context.accountId();
  if (!id) throw new UserError("Wait for your WhatsApp account to connect.");
  return String(id);
}

const pending = new Map();
const settings = new Map();
async function read(space, fallback = {}) {
  const id = account();
  if (space === "settings" && settings.has(id)) return structuredClone(settings.get(id));
  const row = await Entry.findOne({ where: { account: id, space }, raw: true });
  const value = row ? JSON.parse(row.value) : structuredClone(fallback);
  if (space === "settings") settings.set(id, structuredClone(value));
  return value;
}

// Serialize changes even when two chats update an account-wide list together.
function change(space, fn, fallback) {
  const id = account();
  const key = JSON.stringify([id, space]);
  const task = (pending.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
    const value = await read(space, fallback);
    const result = await fn(value);
    const json = JSON.stringify(value);
    if (Buffer.byteLength(json) > 512 * 1024) throw new UserError("Storage limit reached. Remove old entries first.");
    await Entry.upsert({ account: id, space, value: json });
    if (space === "settings") settings.set(id, structuredClone(value));
    return result;
  }).finally(() => {
    if (pending.get(key) === task) pending.delete(key);
  });
  pending.set(key, task);
  return task;
}

function append(space, item, limit = 100) {
  return change(space, rows => {
    rows.unshift({ at: Date.now(), ...item });
    rows.length = Math.min(limit, rows.length);
  }, []);
}

async function audit(action, outcome = "ok", source = "chat") {
  if (!context.accountId()) return;
  await append("audit", { action, outcome, source }, 250);
}

const stats = new Map();
function metrics() {
  const id = account();
  if (!stats.has(id)) stats.set(id, { commands: 0, failed: 0, denied: 0, received: 0, started: Date.now() });
  return stats.get(id);
}

module.exports = { Entry, account, read, change, append, audit, metrics };
