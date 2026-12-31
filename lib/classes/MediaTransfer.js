"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class MediaTransfer extends Base {}

module.exports = expose(MediaTransfer, [
  "refreshMediaConn",
  "getMediaHost",
  "getMediaUrl",
  "downloadMediaMessage",
  "downloadContentFromMessage",
  "waUploadToServer",
  "updateMediaMessage",
]);
