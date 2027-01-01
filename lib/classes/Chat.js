"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Chat extends Base {
  pin(jid, pin = true) {
    return this.chatModify({ pin }, jid);
  }

  archive(jid, lastMessages, archive = true) {
    return this.chatModify({ archive, lastMessages }, jid);
  }

  markRead(jid, lastMessages, markRead = true) {
    return this.chatModify({ markRead, lastMessages }, jid);
  }

  mute(jid, until) {
    return this.chatModify({ mute: until }, jid);
  }
}

module.exports = expose(Chat, [
  "chatModify",
  "star",
  "fetchMessageHistory",
  "setFavorites",
  "reportChat",
  "fetchRecentConversations",
]);
