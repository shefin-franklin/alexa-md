"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Presence extends Base {
  async watch(jid, listener) {
    const off = this.api.events.on("presence.update", update => {
      if (update.id === jid) listener(update.presences);
    });
    try {
      await this.presenceSubscribe(jid);
      return off;
    } catch (error) {
      off();
      throw error;
    }
  }
}

module.exports = expose(Presence, [
  "sendPresenceUpdate",
  "presenceSubscribe",
]);
