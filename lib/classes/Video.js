"use strict";

const Media = require("./Media");

class Video extends Media {
  static field = "videoMessage";
  static content(message) {
    return super.content(message) || message?.ptvMessage;
  }
}

module.exports = Video;
