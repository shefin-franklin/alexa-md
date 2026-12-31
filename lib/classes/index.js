"use strict";

const Image = require("./Image");
const mediaEvents = new Map([
  ["image", Image], ["photo", Image], ["video", require("./Video")],
  ["sticker", require("./Sticker")], ["audio", require("./Audio")],
  ["document", require("./Document")], ["album", require("./Album")],
]);

module.exports = {
  Base: require("./Base"),
  Message: require("./Message"),
  ReplyMessage: require("./ReplyMessage"),
  GroupUpdate: require("./GroupUpdate"),
  Media: require("./Media"),
  ...Object.fromEntries([...mediaEvents.values()].map(Type => [Type.name, Type])),
  mediaClass: event => mediaEvents.get(event),
};
