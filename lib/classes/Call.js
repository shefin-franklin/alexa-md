"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Call extends Base {
  onUpdate(listener) {
    return this.api.events.on("call", listener);
  }
}

module.exports = expose(Call, [
  "rejectCall",
  "setCallStanzaHandler",
  "createCallLink",
]);
