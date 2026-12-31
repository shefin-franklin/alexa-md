"use strict";

const Media = require("./Media");

class Album extends Media {
  static field = "albumMessage";
  get items() {
    return this.client.getAlbumMessages(this.id);
  }
}

module.exports = Album;
