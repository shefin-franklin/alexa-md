// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const { loadBaileys } = require("../../core/helpers");
const identity = require("../../core/identity");
const Base = require("./Base");
let config = require("../../config");
const ReplyMessage = require("./ReplyMessage");
const { genThumb } = require("../../core/helpers");
const { forwardMessage } = require("../../core/session/features/forward");
const { sendStickerAudio, sendZap, isSpoiler, isZap, isStickerAudio } = require("../../core/session/features/new-media");
const { downloadMedia } = require("./message.download");

class Message extends Base {
  constructor(client, data) {
    super(client);
    if (data) this._patch(data);
  }
  _patch(data) {
    const content = data.message || {};
    const media = content.imageMessage || content.videoMessage || content.ptvMessage ||
      content.audioMessage || content.stickerMessage || content.documentMessage ||
      content.documentWithCaptionMessage?.message?.documentMessage;
    this.id = data.key.id;
    this.jid = data.key.remoteJid;
    this.isGroup = identity.isGroup(data.key.remoteJid);
    this.fromMe = data.key.fromMe;
    this.fromBot = data.key.id?.startsWith("3EB0");

    this.sender = identity.messageSender(data.key);

    const botNumeric = identity.botIds(this.client).lid;

    this.fromOwner = data.key.fromMe || identity.isSudo(this.sender);

    this.senderName = data.pushName;
    this.myjid = botNumeric;
    this.message =
      data.message?.extendedTextMessage?.text ??
      data.message?.conversation ??
      media?.caption ??
      "";
    this.text = this.message;
    this.timestamp = data.messageTimestamp;
    this.data = data;

    this.ephemeral = this._extractEphemeralSettings(data);
    this.spoiler = isSpoiler(data.message);
    this.zap = isZap(data.message);
    this.stickerAudio = isStickerAudio(data.message);

    this.reply_message = false;
    this.quoted = false;

    const contextInfo =
      data.message?.extendedTextMessage?.contextInfo ||
      media?.contextInfo;

    if (contextInfo?.quotedMessage) {
      const remoteJid = contextInfo.remoteJid || this.jid;
      this.reply_message = new ReplyMessage(this.client, { ...contextInfo, remoteJid });

      const quotedParticipantJid = contextInfo.participant;
      this.quoted = {
        key: {
          remoteJid,
          fromMe: this.reply_message.fromMe,
          id: this.reply_message.id,
          participant: quotedParticipantJid,
        },
        message: this.reply_message.data.message,
      };
    }
    const response = content.interactiveResponseMessage || content.listResponseMessage;
    this.list = content.interactiveResponseMessage
      ? require("../../core/pipeline/normalize").interactiveId(response)
      : response?.singleSelectReply?.selectedRowId ?? null;
    this.isOwnResponse = identity.isBot(response?.contextInfo?.participant, this.client);
    if (data.message.hasOwnProperty("templateButtonReplyMessage")) {
      this.button = data.message.templateButtonReplyMessage.selectedId;
    } else if (data.message.buttonsResponseMessage?.selectedButtonId) {
      this.button = data.message.buttonsResponseMessage.selectedButtonId;
    } else {
      this.button = null;
    }
    if (data.hasOwnProperty("messageStubType")) {
      this.update = data.messageStubType;
      this.participant = data.messageStubParameters;
    } else {
      this.update = null;
    }
    this.mention = contextInfo?.mentionedJid ?? null;
    this.reply = this.sendReply;

    return super._patch(data);
  }

  useCaptionMedia() {
    const content = this.data.message;
    const own = ["imageMessage", "videoMessage", "documentMessage", "documentWithCaptionMessage"];
    if (this.reply_message || !own.some((k) => content?.[k])) return;
    const media = new ReplyMessage(this.client, {
      stanzaId: this.data.key.id,
      remoteJid: this.jid,
      quotedMessage: content,
    });
    media.fromMe = media.data.key.fromMe = Boolean(this.data.key.fromMe);
    media.data.key.participant = this.data.key.participant;
    media.message = media.caption = "";
    this.reply_message = media;
    this.quoted = { key: this.data.key, message: content };
  }

  _extractEphemeralSettings(data) {
    const contextInfo =
      data.message?.extendedTextMessage?.contextInfo ||
      data.message?.conversation?.contextInfo ||
      data.message?.imageMessage?.contextInfo ||
      data.message?.videoMessage?.contextInfo ||
      data.message?.audioMessage?.contextInfo ||
      data.message?.documentMessage?.contextInfo ||
      data.message?.stickerMessage?.contextInfo;

    if (contextInfo && contextInfo.expiration) {
      return {
        expiration: contextInfo.expiration,
        ephemeralSettingTimestamp: contextInfo.ephemeralSettingTimestamp,
        disappearingMode: contextInfo.disappearingMode,
      };
    }
    return null;
  }

  async react(emoji, key = this.data.key) {
    if (!emoji) throw new Error("Emoji is required for reaction.");
    return await this.client.sendMessage(key.remoteJid, {
      react: { text: emoji, key },
    });
  }

  _isGroupStatusType(type = "") {
    if (!type || typeof type !== "string") return false;
    const normalized = type.toLowerCase();
    return [
      "groupstatus",
      "group-status",
      "group_status",
      "groupstatusmessage",
      "groupstatusmessagev2",
      "gstatus",
      "gs",
    ].includes(normalized);
  }

  _buildGroupStatusPayload(content, messageOptions = {}) {
    const source =
      content &&
      typeof content === "object" &&
      !Buffer.isBuffer(content) &&
      content.groupStatusMessage
        ? content.groupStatusMessage
        : content;

    if (typeof source === "string") {
      return { text: source, ...messageOptions };
    }

    if (Buffer.isBuffer(source) || source instanceof Uint8Array) {
      const mediaType = (messageOptions.mediaType || "image").toLowerCase();
      const payload = { ...messageOptions };
      delete payload.mediaType;

      if (mediaType === "video") {
        payload.video = source;
      } else if (mediaType === "audio") {
        payload.audio = source;
      } else {
        payload.image = source;
      }
      return payload;
    }

    if (source && typeof source === "object") {
      return { ...source, ...messageOptions };
    }

    return { text: "", ...messageOptions };
  }

  async sendGroupStatus(content, options = {}) {
    const { generateWAMessageFromContent, generateWAMessageContent } = await loadBaileys();

    if (!this.jid.endsWith("@g.us")) {
      throw new Error("Group status can only be sent to a group chat.");
    }

    if (
      typeof generateWAMessageFromContent !== "function" ||
      typeof generateWAMessageContent !== "function"
    ) {
      throw new Error("Baileys helpers are not ready to send group status.");
    }

    const { quoted, closeFriends: closeFriendsOpt, style = {}, ...messageOptions } = options;
    const payload = this._buildGroupStatusPayload(content, messageOptions);
    const closeFriends = closeFriendsOpt ?? payload.closeFriends ?? {};
    delete payload.closeFriends;

    if ((payload.image || payload.video) && payload.text && !payload.caption) {
      payload.caption = payload.text;
      delete payload.text;
    }

    // statuses only play voice notes (mono opus ogg, ptt); plain audio files don't render
    if (payload.audio) {
      const baileys = await loadBaileys();
      const { toBuffer, convertToOgg } = require("../../core/helpers");
      const ogg = await convertToOgg(await toBuffer(payload.audio), { voice: true });
      payload.audio = ogg;
      payload.ptt = true;
      payload.mimetype = "audio/ogg; codecs=opus";
      payload.seconds ??= Math.round((await baileys.getAudioDuration(ogg).catch(() => 0)) || 0);
      payload.waveform ??= await baileys.getAudioWaveform(ogg).catch(() => undefined);
      delete payload.text;
    }

    const userJid = this.client.user?.id || this.client.user?.jid;
    const waMsgContent =
      payload.message && typeof payload.message === "object"
        ? payload.message
        : await generateWAMessageContent(payload, {
            upload: this.client.waUploadToServer,
            mediaCache: this.client.mediaCache,
            options: this.client.options,
            logger: this.client.logger,
            userJid,
            jid: this.jid,
          });

    const inner = waMsgContent.message || waMsgContent;
    if (typeof inner.conversation === "string") {
      inner.extendedTextMessage = { text: inner.conversation };
      delete inner.conversation;
    }
    const text = inner.extendedTextMessage;
    if (text && style.background != null) {
      text.backgroundArgb = style.background;
      text.textArgb = style.textColor ?? 0xffffffff;
    }
    if (text && style.font != null) text.font = style.font;
    if (inner.audioMessage && style.background != null) {
      inner.audioMessage.backgroundArgb = style.background;
    }
    if (closeFriends) {
      const type = Object.keys(inner).find((k) => k !== "messageContextInfo");
      if (type && inner[type] && typeof inner[type] === "object") {
        inner[type].contextInfo = {
          ...inner[type].contextInfo,
          isGroupStatus: true,
          statusAttributions: [{ type: 10 }],
          statusAudienceMetadata: {
            audienceType: 2,
            listName: closeFriends.name || (config.BOT_INFO || "").split(";")[0] || "Raganork",
            listEmoji: closeFriends.emoji || "\u26A1",
          },
        };
      }
    }
    const groupStatusContent = {
      messageContextInfo: {
        messageSecret: inner.messageContextInfo?.messageSecret || require("crypto").randomBytes(32),
      },
      groupStatusMessageV2: { message: inner },
    };

    const waMessage = generateWAMessageFromContent(
      this.jid,
      groupStatusContent,
      {
        quoted,
        userJid,
      }
    );

    const relayed = Object.assign(
      Object.create(waMessage.message.groupStatusMessageV2.message),
      waMessage.message
    );

    await this.client.relayMessage(this.jid, relayed, {
      messageId: waMessage.key.id,
      additionalNodes: [{ tag: "meta", attrs: { is_group_status: "true" } }],
    });

    return waMessage;
  }

  async revokeGroupStatus(key) {
    if (!this.jid.endsWith("@g.us")) {
      throw new Error("Group status can only be revoked in a group chat.");
    }
    const author = (key.participant || "").replace(/:\d+@/, "@");
    if (!author) throw new Error("Revoking a group status needs its author (key.participant).");
    const { relayGroupStatusStanza } = require("../../core/session/features/status-stanza");
    return await relayGroupStatusStanza(
      this.client,
      this.jid,
      {
        protocolMessage: {
          key: { remoteJid: this.jid, fromMe: false, id: key.id, participant: author },
          type: 0,
        },
        messageContextInfo: {},
      },
      { edit: "8" }
    );
  }

  async sendMessage(content, type = "text", options = {}) {
    if (typeof content?.url === "string" && /^https?:\/\//i.test(content.url)) {
      require("../../core/features").requireDownloads();
    }
    const { ephemeralExpiration, quoted, ...messageOptions } = options;

    const realOptions = {};
    if (this.ephemeral && !ephemeralExpiration) {
      realOptions.ephemeralExpiration = this.ephemeral.expiration;
    } else if (ephemeralExpiration) {
      realOptions.ephemeralExpiration = ephemeralExpiration;
    }
    if (quoted) {
      realOptions.quoted = quoted;
    }

    const hasGroupStatusPayload =
      content &&
      typeof content === "object" &&
      !Buffer.isBuffer(content) &&
      content.groupStatusMessage;

    if (this._isGroupStatusType(type) || hasGroupStatusPayload) {
      return await this.sendGroupStatus(content, {
        ...messageOptions,
        quoted: realOptions.quoted,
      });
    }

    if (type == "text") {
      const textMessage = { text: content, ...messageOptions };
      return await this.client.sendMessage(this.jid, textMessage, realOptions);
    }
    if ((type == "image" || type == "video") && messageOptions.zap) {
      return await sendZap(this.client, this.jid, content, type, {
        caption: messageOptions.caption,
        quoted: realOptions.quoted,
        ephemeralExpiration: realOptions.ephemeralExpiration,
      });
    }
    if (type == "image") {
      const { thumbnail, ...otherOptions } = messageOptions;
      const imageMessage = { image: content, ...otherOptions };

      if (thumbnail) {
        const thumbBuffer = await genThumb(thumbnail);
        imageMessage.jpegThumbnail = thumbBuffer;
      }

      return await this.client.sendMessage(this.jid, imageMessage, realOptions);
    }
    if (type == "video") {
      const { thumbnail, ...otherOptions } = messageOptions;
      let msgContent = { video: content, ...otherOptions };
      if (thumbnail) {
        const thumbBuffer = await genThumb(thumbnail);
        msgContent.jpegThumbnail = thumbBuffer;
      }
      return await this.client.sendMessage(this.jid, msgContent, realOptions);
    }
    if (type == "audio") {
      if (messageOptions.ptt) {
        try {
          const { toBuffer, convertToOgg } = require("../../core/helpers");
          const inputBuffer = await toBuffer(content);
          let oggBuffer = null;
          if (inputBuffer) {
            try {
              oggBuffer = await convertToOgg(inputBuffer);
            } catch (e) {
              console.error(
                "PTT conversion failed, falling back to original content:",
                e
              );
            }
          }

          if (oggBuffer && Buffer.isBuffer(oggBuffer)) {
            return await this.client.sendMessage(
              this.jid,
              {
                audio: oggBuffer,
                mimetype: "audio/ogg; codecs=opus",
                ptt: true,
                ...messageOptions,
              },
              realOptions
            );
          }
          return await this.client.sendMessage(
            this.jid,
            {
              audio: content,
              mimetype: "audio/ogg",
              ptt: true,
              ...messageOptions,
            },
            realOptions
          );
        } catch (err) {
          console.error("Error preparing ptt audio:", err);
          return await this.client.sendMessage(
            this.jid,
            { audio: content, mimetype: "audio/ogg", ...messageOptions },
            realOptions
          );
        }
      }

      return await this.client.sendMessage(
        this.jid,
        { audio: content, mimetype: "audio/mp4", ...messageOptions },
        realOptions
      );
    }
    if (type == "sticker") {
      if (messageOptions.audio) {
        const { audio, emojis } = messageOptions;
        return await sendStickerAudio(this.client, this.jid, content, audio, {
          emojis,
          quoted: realOptions.quoted,
          ephemeralExpiration: realOptions.ephemeralExpiration,
        });
      }
      return await this.client.sendMessage(
        this.jid,
        { sticker: content, ...messageOptions },
        realOptions
      );
    }
    if (type == "document") {
      const { fileName, mimetype, ...otherOptions } = messageOptions;
      const documentMessage = {
        document: content,
        fileName: fileName || "document",
        mimetype: mimetype || "application/octet-stream",
        ...otherOptions,
      };

      return await this.client.sendMessage(
        this.jid,
        documentMessage,
        realOptions
      );
    }
  }
  async send(content, type = "text", options = {}) {
    return await this.sendMessage(content, type, options);
  }

  download(type = "file") {
    return downloadMedia(this.client, this.data, type);
  }

  get quotedMessage() { return this.reply_message || null; }
  get mentions() { return this.mention || []; }

  sendTyping() { return this.client.sendPresenceUpdate("composing", this.jid); }
  stopTyping() { return this.client.sendPresenceUpdate("paused", this.jid); }
  sendRead() { return this.client.readMessages([this.data.key]); }
  delete() { return this.client.sendMessage(this.jid, { delete: this.data.key }); }

  async sendReply(content, type = "text", options = {}) {
    const optionsWithQuoted = {
      ...options,
      quoted: options.quoted || this.data,
    };
    return await this.sendMessage(content, type, optionsWithQuoted);
  }
  async edit(text = "", _jid = this.jid, _key = false) {
    return await this.client.sendMessage(_jid, {
      text,
      edit: _key,
    });
  }
  async getThumb(url) {
    return await genThumb(url);
  }

  async sendInteractiveMessage(jid, list, options) {
    return require("../../core/ui").sendInteractive(this.client, jid, list, options);
  }

  async sendButtonMessage(content, options = {}) {
    const ui = require("../../core/ui");
    const ephemeralExpiration =
      content.ephemeralExpiration || (this.ephemeral ? this.ephemeral.expiration : null);
    const sent = await ui.sendInteractive(this.client, this.jid, content, {
      quoted: content.quoted || null,
      ephemeralExpiration,
    });
    return sent.key.id;
  }

  async sendList(opts, { quoted = this.data } = {}) {
    return require("../../core/ui").sendList(this.client, this.jid, opts, { quoted });
  }

  async sendButtons(opts, { quoted = this.data } = {}) {
    return require("../../core/ui").sendButtons(this.client, this.jid, opts, { quoted });
  }

  async sendTable(opts, { quoted = this.data } = {}) {
    return require("../../core/ui").sendTable(this.client, this.jid, opts, { quoted });
  }

  async sendCard(opts, { quoted = this.data } = {}) {
    return require("../../core/ui").sendCard(this.client, this.jid, opts, { quoted });
  }

  async forwardMessage(jid, message, options = {}) {
    return forwardMessage(this.client, jid, message, options, { legacy: true });
  }

  setEphemeral(expiration) {
    this.ephemeral = {
      expiration: expiration,
      ephemeralSettingTimestamp: Math.floor(Date.now() / 1000).toString(),
      disappearingMode: {
        initiator: "CHANGED_IN_CHAT",
        trigger: "CHAT_SETTING",
        initiatedByMe: true,
      },
    };
  }

  hasEphemeralMessages() {
    return this.ephemeral !== null;
  }

  getEphemeralExpiration() {
    return this.ephemeral ? this.ephemeral.expiration : null;
  }
}

module.exports = Message;
