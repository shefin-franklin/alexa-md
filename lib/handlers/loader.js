// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

// order matters: plugins read config (HANDLERS, MODE, LANGUAGE) when they load
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const config = require("../../config");
const { setCurrentSource } = require("./registry");

const { PLUGIN_DIR, pluginFiles, isShippedFile } = require("./plugin-files");
const FETCH_TIMEOUT_MS = () => parseInt(process.env.PLUGIN_FETCH_TIMEOUT || "15000", 10);
const MAX_PLUGIN_BYTES = 2 * 1024 * 1024;

async function loadDbConfig() {
  const { BotVariable } = require("../database/initialize");
  await BotVariable.sync();
  const variables = await BotVariable.findAll();
  if (variables.length > 0) {
    const dbConfig = {};
    for (const v of variables) dbConfig[v.key] = v.value;
    config.loadFromDB(dbConfig);
    require("../utils/timezone").applyTimezone();
  }
}

const { privateServices, mediaDownloads } = require("../utils/features");
const downloadPlugins = new Set(["autovv", "converters", "media", "pdf", "take"]);

function requirePlugin(file, { swallow }) {
  const name = path.basename(file, ".js");
  if (!privateServices && name === "services") return;
  if (!mediaDownloads && downloadPlugins.has(name)) return;
  const abs = path.resolve(file);
  setCurrentSource(abs);
  try {
    require(abs);
  } catch (error) {
    if (!swallow) throw error;
    console.error(`Error loading plugin ${path.basename(file)}:`, error);
  } finally {
    setCurrentSource(null);
  }
}

async function syncTables() {
  const {
    Chat,
    User,
    UserStats,
    AntiDeleteCache,
    ensureFullContentColumnExists,
  } = require("../database/store");
  const {
    AutoMuteDB,
    AutoUnMuteDB,
    StickyCmdDB,
    ScheduledMessageDB,
  } = require("../database/models/schedules");

  await Chat.sync();
  await User.sync();
  // add new columns before sync(), which would otherwise try to index a missing column
  await ensureFullContentColumnExists();
  await AntiDeleteCache.sync();
  await UserStats.sync();
  await AutoMuteDB.sync();
  await AutoUnMuteDB.sync();
  await StickyCmdDB.sync();
  await ScheduledMessageDB.sync();
  await config.sequelize.sync();
  const { ensureColumns } = require("../database/initialize");
  const { AntiStatusMentionDB } = require("../database/models/group");
  const { DataTypes } = require("sequelize");
  await ensureColumns(AntiStatusMentionDB, {
    postEnabled: { type: DataTypes.BOOLEAN, defaultValue: false },
  });
  await ensureColumns(ScheduledMessageDB, {
    repeat: { type: DataTypes.STRING, allowNull: true },
  });
  // postgres keeps the enum it was created with
  if (config.sequelize.getDialect() === "postgres") {
    await config.sequelize
      .query(`ALTER TYPE "enum_account_anti_status_mentions_action" ADD VALUE IF NOT EXISTS 'warn'`)
      .catch((err) => console.warn("Could not add 'warn' to the antistatus action enum:", err.message));
  }
}

async function restoreExternalPlugins() {
  const { PluginDB } = require("../database/models/plugin");
  const plugins = await PluginDB.findAll();
  for (const plugin of plugins) {
    const { name } = plugin.dataValues;
    if (typeof name !== "string" || isShippedFile(name)) continue;
    const pluginPath = path.join(PLUGIN_DIR, name + ".js");
    // the name comes from the db: never write outside plugins/
    if (!/^[a-z0-9_-]+$/i.test(name) || path.dirname(pluginPath) !== PLUGIN_DIR) {
      console.error(`Skipping plugin with an unsafe name: ${plugin.dataValues.name}`);
      continue;
    }
    if (fs.existsSync(pluginPath)) continue;
    try {
      const response = await axios(plugin.dataValues.url, {
        timeout: FETCH_TIMEOUT_MS(),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS()),
        maxContentLength: MAX_PLUGIN_BYTES,
        responseType: "text",
        transformResponse: (data) => data,
      });
      fs.writeFileSync(pluginPath, response.data);
      requirePlugin(pluginPath, { swallow: false });
    } catch (error) {
      console.error(`Error on plugin: ${plugin.dataValues.name}\n\n${error}`);
    }
  }
}

async function loadAll() {
  // migrations first: syncing a model before them can index a column that does not exist yet
  await require("../database/initialize").initializeDatabase();
  await loadDbConfig();
  require("../database/models/plugin");
  for (const file of pluginFiles()) requirePlugin(file, { swallow: true });
  await syncTables();
  await restoreExternalPlugins();
}

module.exports = { loadAll, loadDbConfig, restoreExternalPlugins };
