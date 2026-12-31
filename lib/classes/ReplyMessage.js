// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const { downloadMedia } = require("./message.download");
const { isBot } = require("../../core/identity");
const Base = require("./Base");
const { isSpoiler, isZap, isStickerAudio } = require("../../core/session/features/new-media");

const DOC_KINDS = [
  ["image", /^image\/(jpeg|png|webp|bmp)$/, /\.(jpe?g|png|webp|bmp)$/i],
  ["video", /^video\//, /\.(mp4|mov|mkv|webm|avi|3gp|m4v)$/i],
  ["audio", /^audio\//, /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|amr)$/i],
];

function documentKind(mimetype, fileName) {
  const hit = DOC_KINDS.find(([, mime, ext]) => mime.test(mimetype || "") || ext.test(fileName || ""));
  return hit?.[0] || null;
}

class ReplyMessage extends Base {
  constructor(client, data) {
    super(client);
    if (data) this._patch(data);
  }

  _patch(data) {
    this.id = data.stanzaId;
    this.jid = data.participant;
    this.remoteJid = data.remoteJid;

    this.message = "";
    this.caption = "";
    this.url = null;
    this.mimetype = null;
    this.height = null;
    this.width = null;
    this.mediaKey = null;
    this.animated = null;
    this.duration = null;
    this.ptt = null;
    this.fromMe = null;
    this.sticker = false;
    this.audio = false;
    this.image = false;
    this.video = false;
    this.text = null;
    this.album = false;
    this.spoiler = false;
    this.zap = false;
    this.stickerAudio = false;

    if (data.quotedMessage) {
      const quotedMsg = data.quotedMessage.documentWithCaptionMessage?.message || data.quotedMessage;
      this.spoiler = isSpoiler(quotedMsg);
      this.zap = isZap(quotedMsg);
      this.stickerAudio = isStickerAudio(quotedMsg);
      this.fromMe = isBot(data.participant, this.client);
      if (quotedMsg.imageMessage) {
        this.message = quotedMsg.imageMessage.caption || "";
        this.caption = quotedMsg.imageMessage.caption || "";
        this.url = quotedMsg.imageMessage.url;
        this.mimetype = quotedMsg.imageMessage.mimetype;
        this.height = quotedMsg.imageMessage.height;
        this.width = quotedMsg.imageMessage.width;
        this.mediaKey = quotedMsg.imageMessage.mediaKey;
        this.image = true;
      } else if (quotedMsg.stickerMessage) {
        this.animated = quotedMsg.stickerMessage.isAnimated;
        this.sticker = true;
      } else if (quotedMsg.audioMessage) {
        this.duration = quotedMsg.audioMessage.seconds ?? quotedMsg.audioMessage.duration;
        this.ptt = quotedMsg.audioMessage.ptt;
        this.mimetype = quotedMsg.audioMessage.mimetype;
        this.mediaKey = quotedMsg.audioMessage.mediaKey;
        this.url = quotedMsg.audioMessage.url;
        this.audio = true;
      } else if (quotedMsg.documentMessage) {
        this.message = quotedMsg.documentMessage.caption || "";
        this.caption = quotedMsg.documentMessage.caption || "";
        this.url = quotedMsg.documentMessage.url;
        this.mimetype = quotedMsg.documentMessage.mimetype || "";
        this.fileName = quotedMsg.documentMessage.fileName || "";
        this.height = quotedMsg.documentMessage.height;
        this.width = quotedMsg.documentMessage.width;
        this.mediaKey = quotedMsg.documentMessage.mediaKey;
        this.document = true;
        const kind = documentKind(this.mimetype, this.fileName);
        if (kind) this[kind] = true;
      } else if (quotedMsg.videoMessage || quotedMsg.ptvMessage) {
        const vid = quotedMsg.videoMessage || quotedMsg.ptvMessage;
        this.message = vid.caption || "";
        this.caption = vid.caption || "";
        this.url = vid.url;
        this.mimetype = vid.mimetype;
        this.height = vid.height;
        this.width = vid.width;
        this.mediaKey = vid.mediaKey;
        this.video = true;
      } else if (quotedMsg.albumMessage) {
        this.album = true;
      } else if (quotedMsg.conversation) {
        this.message = quotedMsg.conversation;
        this.text = quotedMsg.conversation || "";
      } else if (quotedMsg.extendedTextMessage) {
        this.message = quotedMsg.extendedTextMessage.text;
        this.text = quotedMsg.extendedTextMessage.text || "";
      }
    }
    this.data = {
      key: {
        remoteJid: data.remoteJid,
        fromMe: this.fromMe,
        id: data.stanzaId,
        participant: this.jid,
      },
      message: data.quotedMessage,
    };
    return super._patch(data);
  }

  download(type = "file") {
    return downloadMedia(this.client, this.data, type);
  }
}

module.exports = ReplyMessage;
