# Alexa MD service layer

**0.0.1** uses Baileys 7.4.0. Service and media commands load by default. Providers that require credentials still need your own keys. See the [SDK guide and feature switches](docs/classes.md).

This modified version is based on [Raganork-MD by Sourav K](https://github.com/souravkl11/raganork-md). The readable implementation in [lib/services/private.js](lib/services/private.js) follows the interfaces used by the checked-in callers. It does not include upstream secrets or reproduce undocumented server protocols.

## Run with no private backend

From this checkout, install the locked packages with `yarn install --frozen-lockfile`. Use an ignored `config.env` or the hosting provider's protected settings.

```dotenv
SESSION=qr
AUTO_UPDATE=false
```

Run `node index.js` and link your own account in WhatsApp's Linked Devices screen. For phone pairing use `SESSION=pair`. A local account skips remote credential import. Existing database sessions are read first. Back up the database before changing any session identifiers, since the existing startup cleanup can delete unlisted sessions.

Docker builds this checkout. Auto-update is off by default. The updater tracks the Alexa MD `main` branch. Never share the startup logs, database, QR image, pairing codes or session IDs.

## Chat commands

The host owner can use `.services` to inspect local settings without contacting external providers or disclosing keys or session IDs. This command is unavailable to guest accounts.

## Optional services

Set these values only for features you use. Service URLs must use HTTPS. Keep all secrets out of source control.

| Feature | Configuration and behavior |
| --- | --- |
| Initial session | `SESSION_IMPORT_URL` and optional `SESSION_IMPORT_TOKEN`. Only use a service you control and trust with linked-device credentials. |
| Announcements | `ANNOUNCEMENT_URL`. Disabled when unset. An enabled server can send text to connected bot owners. |
| WebP conversion | Local node-webpmux and FFmpeg with H.264 support. Optional `FFMPEG_PATH`. No upload. |

## Service reference

Run `node lib/services/private.doc.js` to list all four functions, or `node lib/services/private.doc.js fetchInitialSession` for one entry. Both import paths expose the same CommonJS module.

## Backend contracts

The protocols below are new conventions for operator-provided services. No hosted backend is bundled.

### Initial login

For an entry such as `SESSION=IMPORT~example`, the existing parser passes the portion after the tilde to `fetchInitialSession`. If local credentials are unavailable, it POSTs JSON `{"sessionId":"example"}` to the exact import URL. An optional token is sent as Bearer authorization. The response must be a JSON file map with a nonempty `creds.json` and any companion key files. Each value is a JSON object or a serialized JSON object. The existing authentication code performs migration to database storage. Original upstream IDs alone cannot bootstrap a new installation.

Concurrent calls for one ID share only the pending import. The database layer serializes overlapping saves per session and retries dirty records on the next save after a failure. Authentication still uses the existing version 3 database format. Base64 preserves binary fields and provides no encryption. Keep database files and backups private.

### Announcement stream

`createAnnouncementFeed` opens a server-sent event stream while accounts are connected. GET query parameters are `version` and `sessions` (count only). Send untyped SSE messages such as the following, each followed by an empty line.

```text
data: {"id":"notice-1","text":"Scheduled maintenance"}
```

Named `event: announcement` messages are also supported. The manager deduplicates and delivers the notices. Calling `refresh()` adapts to account-count and URL changes, including disabling the feed. Calling `close()` shuts down permanently.

### Sticker conversion

`webpToMp4(path, options)` returns MP4 bytes. The plugin saves these bytes at its output path. Static images use a one-second hold. Animated stickers use cumulative frame timing, with limits of 3,600 source frames and 120 seconds.
