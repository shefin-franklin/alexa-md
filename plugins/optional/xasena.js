"use strict";

// Native Alexa MD implementations of X-Asena-style commands.
const { register, alias, commands, aliases, describe, commandName, say, first, confirm } = require("../../lib/handlers/advanced/commands");
const { privateServices, mediaDownloads } = require("../../lib/utils/features");
const config = require("../../config");

require("../../lib/handlers/advanced/productivity").install();
require("../../lib/handlers/advanced/whatsapp").install();
require("../../lib/handlers/advanced/groups").install();
require("../../lib/handlers/advanced/operations").install();
register("watchers", "add|list|cancel", "Manage local event notifications", "operations", require("../../lib/handlers/advanced/events").watchers, { self: true });
if (mediaDownloads) require("../../lib/handlers/advanced/media").install();

register("confirm", "<id>", "Approve a pending action in this chat", "owner", confirm, { self: true });
register("help", "[command]", "Show usage and access requirements", "utility", (m, text) =>
  say(m, text ? describe(text) : "Use .list for commands, .cmdlist for aliases and .help <command> for details."), { publicHelp: true });
register("cmdlist", "", "List available commands and shortcuts", "utility", m => {
  const names = commands.filter(c => c.pattern && !c.excludeFromCommands).map(commandName);
  const shortcuts = [...aliases].filter(([, a]) => names.includes(a.command)).map(([name, a]) => name + " → " + a.command);
  return say(m, names.sort().join(", ") + "\n\n*Shortcuts*\n" + shortcuts.join("\n"));
});
register("plugins", "", "List installed plugins", "utility", m =>
  say(m, [...new Set(commands.map(c => c.source && require("node:path").basename(c.source)).filter(Boolean))].sort().join("\n")));
register("status", "", "Show account and service status", "utility", m =>
  say(m, ["Alexa MD " + require("../../package.json").version, "Mode · " + config.MODE,
    "Commands · " + commands.filter(c => c.pattern).length, "Media · " + mediaDownloads, "Services · " + privateServices,
    "HTTPS dashboard configured · " + (process.env.ADMIN_HTTP_TOKEN?.trim().length >= 32)].join("\n")));
register("setup", "", "Guide to account and chat setup", "owner", m =>
  say(m, "1. Check .status and .settings.\n2. Choose .mode private or public.\n3. Review .groupsettings and .groupsetup in a group.\n4. Use .setlog in a trusted group.\n5. Review .policy and .flag.\n6. Use .help <command> for details."));
for (const [name, cmd] of Object.entries({
  anticall: "callreject", antiforeign: "antifake", autotime: "getmute", contact: "vcard", getprivacy: "privacy",
  wacheck: "checkwa", setdesc: "gdesc", unwarn: "rmwarn",
  s: "sticker", steal: "take", toimg: "photo", tomp3: "mp3", toururl: "url",
  audiosticker: "stickeraudio", asticker: "stickeraudio", sa: "stickeraudio", updatenow: "update",
})) alias(name, cmd);
alias("disappearing", "disappear", value => value ? "here " + value : "");
alias("warns", "warn", arg => arg ? "check" : "list");
alias("antiviewonce", "autovv", arg => arg === "on" ? "here" : arg);
alias("lang", "language", lang => new Map([["en","english"], ["id","indonesian"], ["hi","hinglish"]]).get(lang) || lang);
