"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Transport extends Base {}

module.exports = expose(Transport, [
  "generateMessageTag",
  "query",
  "waitForMessage",
  "sendRawMessage",
  "sendNode",
  "sendWAMBuffer",
]);
