"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Connection extends Base {
  get user() {
    return this.client.user;
  }

  get status() {
    return this.client.status;
  }
}

module.exports = expose(Connection, [
  "connect",
  "disconnect",
  "destroy",
  "getStatus",
  "waitForSocketOpen",
  "waitForConnectionUpdate",
  "logout",
  "end",
  "registerSocketEndHandler",
  "registerConnectionEndHandler",
  "onUnexpectedError",
  "updateServerTimeOffset",
  "fetchAccountReachoutTimelock",
  "fetchNewChatMessageCap",
  "fetchNewChatThreadCap",
]);
