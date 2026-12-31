"use strict";

const { mediaDownloads, requireDownloads } = require("../../core/features");

// Share one forwarding function per method across every message and account.
// Resolve the method at call time so socket extensions keep their receiver.
function expose(Type, names) {
  Object.defineProperty(Type, "socketMethods", { value: Object.freeze(names) });
  for (const name of names) {
    if (name in Type.prototype) throw new Error(`Duplicate SDK method: ${name}`);
    Object.defineProperty(Type.prototype, name, {
      value(...args) {
        if (!mediaDownloads) {
          try {
            checkMedia(name, args);
          } catch (error) {
            return Promise.reject(error);
          }
        }
        return this.client[name](...args);
      },
    });
  }
  return Type;
}

function checkUpload(input) {
  if (/^https?:\/\//i.test(String(input?.url ?? ""))) requireDownloads();
}

function checkAttachments(content) {
  if (!content) return;
  for (const key of ["image", "video", "audio", "document", "sticker", "sound"]) {
    checkUpload(content[key]);
  }
}

function checkContent(content) {
  if (!content) return;
  checkAttachments(content);
  checkUpload(content.product?.productImage);
  checkUpload(content.stickerPack?.cover);
  for (const item of content.stickerPack?.stickers || []) checkUpload(item.data);
  checkAttachments(content.replyButtons?.header);
  checkAttachments(content.template?.header);
  checkAttachments(content.interactive?.header);
  for (const card of content.interactive?.carousel?.cards || []) checkAttachments(card.header);
}

function checkMedia(name, args) {
  switch (name) {
    case "downloadMediaMessage":
    case "downloadContentFromMessage":
      return requireDownloads();
    case "sendMessage":
      return checkContent(args[1]);
    case "updateProfilePicture":
    case "newsletterUpdatePicture":
      return checkUpload(args[1]);
    case "updateCoverPhoto":
      return checkUpload(args[0]);
    case "productCreate":
    case "productUpdate":
      for (const photo of args.at(-1)?.images || []) checkUpload(photo);
  }
}

module.exports = { expose, checkContent, checkUpload };
