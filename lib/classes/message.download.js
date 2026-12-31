"use strict";

const { requireDownloads } = require("../../core/features");
const { loadBaileys, uniqueTempPath, saveStream } = require("../../core/helpers");

async function downloadMedia(client, data, type = "file") {
  requireDownloads();
  if (!["file", "stream", "buffer"].includes(type)) throw new TypeError("Unknown media return type");
  const content = data.message;
  if (content.albumMessage) {
    const album = await client.getAlbumMessages(data.key.id);
    const result = { images: [], videos: [], complete: album.complete };
    for (const kind of ["images", "videos"]) {
      for (const item of album[kind] || []) {
        try {
          result[kind].push(await downloadMedia(client, item, type));
        } catch {
          result.complete = false;
        }
      }
    }
    return result;
  }
  const message = content.ptvMessage ? { videoMessage: content.ptvMessage }
    : content.documentWithCaptionMessage?.message || content;
  const media = message.imageMessage || message.videoMessage || message.audioMessage ||
    message.documentMessage || message.stickerMessage;
  if (!media) throw new TypeError("Expected a media message");
  const { downloadMediaMessage } = await loadBaileys();
  const output = await downloadMediaMessage({ ...data, message }, type === "file" ? "stream" : type, {});
  if (type !== "file") return output;
  const ext = /\.([a-z0-9]{1,8})$/i.exec(media.fileName || "")?.[1] ||
    /\/([a-z0-9]{1,8})\b/i.exec(media.mimetype || "")?.[1] || "bin";
  return saveStream(output, uniqueTempPath("media." + ext));
}

module.exports = { downloadMedia };
