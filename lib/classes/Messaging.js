"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Messaging extends Base {
  schedule(jid, content, scheduledTimestamp, options) {
    return this.sendMessage(jid, content, { ...options, scheduledTimestamp });
  }

  keep(jid, key, keep = true) {
    return this.sendMessage(jid, keep ? { keep: key } : { unkeep: key });
  }
}

module.exports = expose(Messaging, [
  "sendMessage",
  "relayMessage",
  "sendReceipt",
  "sendReceipts",
  "readMessages",
  "sendMessageAck",
  "sendRetryRequest",
  "requestPlaceholderResend",
  "upsertMessage",
  "unscheduleMessage",
  "upsertInboundMessage",
  "markPlayed",
]);
