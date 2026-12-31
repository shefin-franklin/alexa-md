# Alexa MD service layer

This modified version is based on [Raganork-MD by Sourav K](https://github.com/souravkl11/raganork-md). The readable implementation in [core/private.js](core/private.js) follows the interfaces used by the checked-in callers. It does not include upstream secrets or reproduce undocumented server protocols.

## Run with no private backend

From this checkout, install the locked packages with `yarn install --frozen-lockfile`. Use an ignored `config.env` or the hosting provider's protected settings.

```dotenv
SESSION=qr
AUTO_UPDATE=false
```

Run `node index.js` and link your own account in WhatsApp's Linked Devices screen. For phone pairing use `SESSION=pair`. A local account skips remote credential import. Existing database sessions are read first. Back up the database before changing any session identifiers, since the existing startup cleanup can delete unlisted sessions.

The current Dockerfile clones the upstream repository, and the updater still targets upstream. Run this checkout directly and leave auto-update off to keep the replacement. Never share the startup logs, database, QR image, pairing codes or session IDs.

## Optional services

Set these values only for features you use. Service URLs must use HTTPS. Keep all secrets out of source control.

| Feature | Configuration and behavior |
| --- | --- |
| Initial session | `SESSION_IMPORT_URL` and optional `SESSION_IMPORT_TOKEN`. Only use a service you control and trust with linked-device credentials. |
| Announcements | `ANNOUNCEMENT_URL`. Disabled when unset. An enabled server can send text to connected bot owners. |
| Live calls | The call screen supplies `GEMINI_API_KEY`. The optional `GEMINI_LIVE_MODEL` overrides the default model in the code. Use an audio-capable Gemini Live model available to your account. Call audio, prompts and tool definitions go to Google during AI calls. |
| Speech | Basic TTS sends text to Google Translate TTS. Set both `SPEECH_KEY` and `SPEECH_REGION` to use Microsoft Azure Speech for named voices and gender selection. The existing caller may fall back to Google on service errors. |
| Music identification | `ACR_ACCESS_KEY`, `ACR_ACCESS_SECRET` and optionally `ACR_HOST` for the ACRCloud project. Submitted audio goes to ACRCloud. A no-match response returns null. |
| Social media | Optional `MEDIA_API_URL` and `MEDIA_API_TOKEN` for a trusted custom resolver. With no resolver, the bot reads public page metadata and uses its existing image search helper for Pinterest. Some sites omit media, restrict access or require redirects. |
| WebP conversion | Local node-webpmux and FFmpeg with H.264 support. Optional `FFMPEG_PATH`. No upload. |

## Service reference

Run `node core/private.doc.js` to list all 18 functions, or `node core/private.doc.js fetchInitialSession` for one entry. Both import paths expose the same CommonJS module.

The [X-Asena public source](https://github.com/Neeraj-x0/X-Asena/tree/9a4fa22c632326a33ceb15a5a9aa7fa48d6bc377) by Neeraj was used as a feature reference for link fallbacks and ordered saves. Alexa MD runs its own implementation and has no X-Asena runtime dependency.

## Call contracts

The protocols below are new conventions for operator-provided services. No hosted backend is bundled.

### Initial login

For an entry such as `SESSION=IMPORT~example`, the existing parser passes the portion after the tilde to `fetchInitialSession`. If local credentials are unavailable, it POSTs JSON `{"sessionId":"example"}` to the exact import URL. An optional token is sent as Bearer authorization. The response must be a JSON file map with a nonempty `creds.json` and any companion key files. Each value is a JSON object or a serialized JSON object. The existing authentication code performs migration to database storage. Original upstream IDs alone cannot bootstrap a new installation.

Concurrent calls for one ID share only the pending import. The database layer serializes overlapping saves per session and retries dirty records on the next save after a failure. Authentication still uses the existing version 3 database format. Base64 preserves binary fields and provides no encryption. Keep database files and backups private.

### Announcement stream

`createAnnouncementFeed` opens a server-sent event stream while accounts are connected. GET query parameters are `version` and `sessions` (count only). Send untyped SSE messages such as the following, each followed by an empty line.

```text
data: {"id":"notice-1","text":"Scheduled maintenance"}
```

The manager deduplicates and delivers the notices. Calling `refresh()` adapts to account-count changes. Calling `close()` shuts down permanently.

### Call and media interfaces

- `geminiLive(options, handlers)` waits for setup acknowledgement. The returned object supports `sendAudio` (16 kHz mono PCM), `sendText` and `close`. Events include 24 kHz audio, caller and assistant transcripts, interruptions, generation and turn boundaries, declared tools and disconnection.
- `listVoices()` returns entries with locale, voice and gender. The default Google list is a curated set of language choices, without true gender selection. Azure supplies the full named catalog.
- `tts(text, options)` and `aiTTS(text, options)` return MP3 buffers. Options include lang, speed, gender and voice. Only a forwarding wrapper for aiTTS was present, so this implementation shares the tts contract.
- `identifyMusic(buffer)` returns the first ACRCloud music metadata entry or null.
- `webpToMp4(path, options)` returns MP4 bytes. The plugin saves these bytes at its output path. Static images use a one-second hold.

### Custom media resolver

`apiCall(operation, params)` POSTs JSON `{ "operation": "instagram", "params": { "url": "…" } }` to the configured media URL. The optional media token uses Bearer authorization. Return the requested value directly as JSON. The bot forwards inputs to the resolver, so validate URLs on the server and only return safe, publicly reachable media URLs. No authentication files or import tokens are included.

| Operation | Parameters | Expected JSON result |
| --- | --- | --- |
| instagram | url | Array of direct media URLs, including story links passed by the story plugin |
| instagramStory | user | Array of direct media URLs |
| instagramAudio, facebook, tiktok | url | Object with a url property |
| igStalk | username | Object with profile_pic, full_name, followers, following, bio, is_private and posts |
| pinterestDl | url | Object with status and result (one URL) |
| pinterestSearch | query, limit | Object with status and result (array of URLs) |
| spotifyTrack | url | Metadata with title, artist and optional thumbnail |

Built-in readers check public Open Graph tags, player tags and Facebook video metadata. They allow up to four HTTPS redirects within the selected platform's domain list. They do not sign in, enumerate private content or guarantee complete albums. An optional custom media resolver takes precedence over the built-in readers.

Two additional fallbacks are disabled by default.

- `INSTAGRAM_PREVIEWS=true` permits an Instagram oEmbed thumbnail for public /p/ posts when normal metadata is unavailable. A preview is only a still image.
- `TIKTOK_RESOLVER=tikwm` permits sending the public TikTok link to TikWM if the built-in lookup fails. Links from the response must use an allowed HTTPS media host.

Titles, artist names and profile fields are estimates from page metadata. The direct media service contract is inferred from consumers. Third-party plugins relying on undocumented behavior may need adaptation.

## Tests

Run `npm test` with FFmpeg and ffprobe on PATH. Tests use local files, synthetic credentials, SQLite in memory and simulated remote responses. They do not require live accounts.
