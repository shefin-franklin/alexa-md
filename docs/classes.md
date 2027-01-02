# Alexa MD SDK • 0.0.1

This CommonJS SDK uses Baileys 7.4.0. It lives inside the bot and depends on its configuration, session features and database. Import classes from `lib/classes`. The previous paths under `core/constructors` forward to the same classes.

## Following an incoming message

1. The session manager connects each account with its own Baileys socket. The existing authentication layer reads stored credentials first. A fresh local account can use `SESSION=qr` or `SESSION=pair`. Keep existing session names unchanged when upgrading.
2. The pipeline normalizes the chat and sender, extracts text, captions or button IDs, and applies middleware. The dispatcher checks event type, command patterns and access before calling a plugin.
3. The plugin receives a message object bound to the originating socket. Access the socket services through `message.api`.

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

## Using the socket services

Every class derived from Base exposes `api`. It uses the socket that received the message. The first read of a service creates a small object for that socket. Further messages reuse the object. A replacement socket gets new services. No listener, timer, login or network operation starts just because a plugin reads a service.

The [Baileys method index](baileys.md) lists all 231 socket methods, their arguments and the corresponding PascalCase class files. The names follow Baileys 7.4.0. Existing calls through `message.client` still work.

```js
const { Module } = require("../main");

Module({ pattern: "groupinfo", fromMe: true }, async message => {
  if (!message.isGroup) return message.reply("Use this command in a group.");
  const { group } = message.api;
  const info = await group.groupMetadata(message.jid);
  await message.reply(`${info.subject} • ${info.participants.length} members`);
});
```

Call methods on their service object so JavaScript retains the receiver. For code outside a message handler, use `const { Baileys } = require("../lib/classes")` and `const api = Baileys.for(socket)`. Use `await api.library()` for standalone helpers such as `jidNormalizedUser`, `getContentType` and `generateWAMessageContent`.

### Additional helpers

| Service on message.api | Example | Behavior |
| --- | --- | --- |
| chat | `chat.pin(jid, true)` | Pin or unpin a chat. Also supports `mute(jid, until)`, `archive(jid, lastMessages, archived)` and `markRead(jid, lastMessages, read)`. |
| messaging | `messaging.schedule(jid, { text }, date)` | Ask WhatsApp to schedule a supported message using a Date or Unix seconds. Use `keep(jid, key, false)` to undo keeping a disappearing message. |
| contact | `contact.send(jid, contacts, displayName)` | Send an array of contact cards. |
| status | `status.post({ text }, viewers)` | Require explicit viewer JIDs. Use `status.group(jid, { text })` for a group status. |
| poll | `poll.create(jid, { name, values, selectableCount: 1 })` | Also supports `vote(key, selectedOptions)`, `addOption(key, optionName)` and `results(message)`. Supply the original poll with updates for aggregation. |
| event | `event.create(jid, { name, startDate })` | Create a calendar event, `respond(key, response, extraGuestCount)` or aggregate `responses(message)`. |
| location | `location.send(jid, latitude, longitude)` | Send coordinates or use `request(jid)` to ask the recipient to share a location. |
| reaction | `reaction.send(key, emoji)` | Send a reaction, `remove(key)` or subscribe with `onUpdate(listener)`. |
| events | `events.on(name, listener)` | Subscribe to socket events. Also supports `once(name, listener)` and batch `process(listener)`. |
| presence | `await presence.watch(jid, listener)` | Subscribe to presence updates for one chat and return a local unsubscribe function. |
| call | `call.onUpdate(listener)` | Subscribe to incoming call updates. |
| connection | `connection.status` | Read current socket status and `connection.user` without caching account details. |
| business | `business.updateBusinessProfile(profile)` | Native 7.4.0 method alongside the older `updateBussinesProfile` method. |

Register long-lived listeners once per socket. Keep and call the returned unsubscribe function at teardown. Do not register a persistent listener on every incoming message. A message key is available as `message.data.key`. Helpers documented with a raw message argument expect the Baileys payload, usually `message.data`.

The SDK supplies plugin methods. It does not register chat commands for sensitive socket operations. Keep account changes, session management and low-level operations restricted to trusted code. Feature availability depends on account type, chat permissions and WhatsApp support. Using an unofficial client can lead to account restrictions.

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

## Feature switches

Both flags default to enabled when omitted. Set either one to `false` before startup to disable it. When a value is supplied, only the exact string `true` enables it. Restart to apply changes. The restrictions below apply when the corresponding switch is off.

- `ENABLE_PRIVATE_SERVICES` controls the 19 exports of `core/private.js`. The disabled announcement feed is inert. Other calls reject with FEATURE_DISABLED. Backend session import, service commands and AI call screening stay paused. Local authentication continues to work.
- `ENABLE_MEDIA_DOWNLOADS` controls SDK downloads, shared URL buffer reads, remote thumbnails and the download, converter and automatic media plugins. The SDK also pauses standalone download helpers and remote uploads that require fetching the source media. The menu falls back to a local image. A voicemail greeting that requires remote audio can fall back to a beep. Metadata, local files and text commands remain available.
- Social and automatic download plugins need both switches. These checks apply to the bundled paths. Third-party plugins with direct network or socket access can perform their own I/O.

## Build checks

Use Node 24.15 or later in the 24.x line, Yarn Classic and FFmpeg. Run `yarn install --frozen-lockfile` and `npm run build`. The build checks JavaScript syntax and runs automated tests with synthetic data. It does not link a WhatsApp account. For Docker, run `docker build -t alexa-md .` and supply settings at runtime. Automatic updates from the Alexa MD branch are opt-in.
