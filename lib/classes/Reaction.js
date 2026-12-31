"use strict";

const Base = require("./Base");

class Reaction extends Base {
  send(key, text) {
    return this.api.messaging.sendMessage(key.remoteJid, { react: { key, text } });
  }

  remove(key) {
    return this.send(key, "");
  }

  onUpdate(listener) {
    return this.api.events.on("messages.reaction", listener);
  }
}

module.exports = Reaction;
