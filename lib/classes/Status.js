"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Status extends Base {
  post(content, viewers, options) {
    if (!Array.isArray(viewers) || !viewers.length ||
        viewers.some(jid => typeof jid !== "string" || !jid.trim())) {
      throw new TypeError("Select at least one status viewer");
    }
    return this.api.messaging.sendMessage("status@broadcast", content, {
      ...options, broadcast: true, statusJidList: [...new Set(viewers)],
    });
  }

  group(jid, content, options) {
    if (!jid?.endsWith("@g.us")) throw new TypeError("Expected a group JID");
    return this.api.messaging.sendMessage(jid, content, { ...options, groupStatus: true });
  }
}

module.exports = expose(Status, [
  "updateStatusAudience",
  "updateStatusMute",
]);
