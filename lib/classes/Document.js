"use strict";

const Media = require("./Media");

class Document extends Media {
  static field = "documentMessage";
  static content(message) {
    return super.content(message) || message?.documentWithCaptionMessage?.message?.documentMessage;
  }
}

module.exports = Document;
