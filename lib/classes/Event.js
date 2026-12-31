"use strict";

const Base = require("./Base");

class Event extends Base {
  create(jid, event, options) {
    return this.api.messaging.sendMessage(jid, { event }, options);
  }

  respond(key, response, extraGuestCount = 0) {
    const eventResponse = { key, response, extraGuestCount };
    return this.api.messaging.sendMessage(key.remoteJid, { eventResponse });
  }

  async responses(message) {
    const lib = await this.api.library();
    return lib.getAggregateResponsesInEventMessage(message, this.client.user?.id);
  }
}

module.exports = Event;
