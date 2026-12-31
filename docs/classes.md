# Alexa MD SDK • 7.5.22-rc.1

This CommonJS SDK uses Baileys 7.3.1. It lives inside the bot and depends on its configuration, session features and database. Import classes from `lib/classes`. The previous paths under `core/constructors` forward to the same classes.

## Following an incoming message

1. The session manager connects each account with its own Baileys socket. The existing authentication layer reads stored credentials first. A fresh local account can use `SESSION=qr` or `SESSION=pair`. Keep existing session names unchanged when upgrading.
2. The pipeline normalizes the chat and sender, extracts text, captions or button IDs, and applies middleware. The dispatcher checks event type, command patterns and access before calling a plugin.
3. The plugin receives a message object bound to the originating socket. Use `message.client` for the full Baileys socket API. For standalone library exports, use `await require("../core/helpers").loadBaileys()` from a plugin. The SDK wraps common operations and keeps the rest accessible directly.

| File in lib/classes | Role |
| --- | --- |
| index.js | Exports all classes and maps event names to media classes. |
| Base.js | Holds the client and exposes plugin storage. |
| base.storage.js | Provides a separate Map per socket and namespace. A reconnect with a new socket starts fresh. Keep credentials in the auth layer. |
| Message.js | Provides chat and sender IDs, mentions, captions, quotes, replies, edits, reactions, typing, read receipts, deletion, forwarding, interactive UI and group status helpers. |
| ReplyMessage.js | Reads quoted text, sender, media type and metadata without changing the incoming payload. |
| GroupUpdate.js | Supplies the group ID, action, participants and author. |
| Media.js | Extends Message with media metadata. The raw media object is in message.message and the caption is in message.text. |
| Image.js | Handles image and photo events. |
| Video.js | Handles video and video notes. |
| Audio.js | Exposes duration and the voice-note flag. |
| Sticker.js | Exposes the animation flag. |
| Document.js | Handles plain and captioned documents. |
| Album.js | Looks up associated messages through the account's album cache and store. |
| message.download.js | Handles file, stream and buffer output for direct and quoted media, including albums, when enabled. |

## Example plugin

Save in the plugins directory. This owner-only listener reads video metadata without downloading the file.

```js
const { Module } = require("../main");

Module({ on: "video", fromMe: true }, async video => {
  const counts = video.storage("video-count");
  const count = (counts.get(video.jid) || 0) + 1;
  counts.set(video.jid, count);
  await video.reply(`Video #${count} in this chat • ${video.duration ?? "?"} seconds`);
});
```

## Temporary switches

Both flags default to false. Set the exact value `true` in the environment before startup and restart to enable a feature.

- `ENABLE_PRIVATE_SERVICES` controls the 19 exports of core/private.js. The disabled announcement feed is inert. Other calls reject with FEATURE_DISABLED. Backend session import, service commands and AI call screening stay paused. Local authentication continues to work.
- `ENABLE_MEDIA_DOWNLOADS` controls SDK downloads, shared URL buffer reads, remote thumbnails and the download, converter and automatic media plugins. The menu falls back to a local image. A voicemail greeting that requires remote audio can fall back to a beep. Metadata, local files and text commands remain available.
- Social and automatic download plugins need both switches. These checks apply to the bundled paths. Third-party plugins with direct network or socket access can perform their own I/O.

## Build checks

Use Node 24.15 or later in the 24.x line, Yarn Classic and FFmpeg. Run `yarn install --frozen-lockfile` and `npm run build`. The build checks JavaScript syntax and runs automated tests with synthetic data. It does not link a WhatsApp account. For Docker, run `docker build -t alexa-md .` and supply settings at runtime. Keep AUTO_UPDATE=false because the inherited updater targets upstream.
