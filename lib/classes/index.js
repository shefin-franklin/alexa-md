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

// Plugin authors may also import a service class directly.
const Baileys = require("./Baileys");
module.exports.Baileys = Baileys;
for (const [key, load] of Object.entries(Baileys.services)) {
  const name = key[0].toUpperCase() + key.slice(1);
  Object.defineProperty(module.exports, name, { enumerable: true, get: load });
}
