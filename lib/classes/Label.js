"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Label extends Base {}

module.exports = expose(Label, [
  "addLabel",
  "addChatLabel",
  "removeChatLabel",
  "addMessageLabel",
  "removeMessageLabel",
  "reorderLabels",
]);
