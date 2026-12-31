"use strict";

const Message = require("./Message");

class Media extends Message {
  constructor(client, data) {
    super(client, data);
    const media = this.constructor.content(data.message);
    if (!media) throw new TypeError("Missing " + this.constructor.name + " content");
    this.message = media;
    this.caption = media.caption || "";
    this.mimetype = media.mimetype;
    this.width = media.width;
    this.height = media.height;
    this.duration = media.seconds;
    this.fileName = media.fileName;
    this.ptt = Boolean(media.ptt);
    this.animated = Boolean(media.isAnimated);
  }

  static content(message) {
    return message?.[this.field];
  }
}

module.exports = Media;
