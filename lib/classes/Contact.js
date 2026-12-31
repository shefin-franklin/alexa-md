"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Contact extends Base {
  send(jid, contacts, displayName, options) {
    return this.api.messaging.sendMessage(jid, { contacts: { contacts, displayName } }, options);
  }
}

module.exports = expose(Contact, [
  "addOrEditContact",
  "removeContact",
  "onWhatsApp",
  "fetchStatus",
  "fetchDisappearingDuration",
  "getBotListV2",
]);
