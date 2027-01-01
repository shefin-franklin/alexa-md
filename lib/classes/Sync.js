"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Sync extends Base {}

module.exports = expose(Sync, [
  "appPatch",
  "resyncAppState",
  "cleanDirtyBits",
  "executeUSyncQuery",
  "getUSyncDevices",
  "sendPeerDataOperationMessage",
  "learnLIDMappings",
]);
