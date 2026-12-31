"use strict";

const Media = require("./Media");

class Sticker extends Media {
  static field = "stickerMessage";
}

module.exports = Sticker;
