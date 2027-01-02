# Alexa MD service layer

**0.0.1** uses Baileys 7.4.0. Service and media commands load by default. Providers that require credentials still need your own keys. See the [SDK guide and feature switches](docs/classes.md).

This modified version is based on [Raganork-MD by Sourav K](https://github.com/souravkl11/raganork-md). The readable implementation in [core/private.js](core/private.js) follows the interfaces used by the checked-in callers. It does not include upstream secrets or reproduce undocumented server protocols.

## Run with no private backend

From this checkout, install the locked packages with `yarn install --frozen-lockfile`. Use an ignored `config.env` or the hosting provider's protected settings.

```dotenv
SESSION=qr
AUTO_UPDATE=false
```

Run `node index.js` and link your own account in WhatsApp's Linked Devices screen. For phone pairing use `SESSION=pair`. A local account skips remote credential import. Existing database sessions are read first. Back up the database before changing any session identifiers, since the existing startup cleanup can delete unlisted sessions.

Docker builds this checkout. Auto-update is off by default. The updater tracks the Alexa MD `main` branch. Never share the startup logs, database, QR image, pairing codes or session IDs.

## Chat commands

The examples use the default dot prefix. The host account's owners can run the first three commands. They are disabled on additional accounts linked through `.hatch`.

| Command | What happens |
| --- | --- |
| `.services` | Shows local configuration without disclosing URLs, tokens or session IDs. This does not check provider availability, billing, model access or local binaries. |
| `.speak voices` | Lists the built-in Gemini voice names without calling Google. |
| `.speak {Kore} Hello` | Sends the supplied text to Gemini and returns MP3 audio. Omit the tag to use the default voice, or use `{random}`. Reply to a text message with `.speak` to read that message aloud. |
| `.tts voices` | Lists the basic speech languages or the configured Azure catalog. |
| `.story @username` | Looks for publicly available story media. You can also supply a specific Instagram story URL. |

To enable `.speak`, set `GEMINI_TTS_KEY` or use the account's existing `GEMINI_API_KEY`. The dedicated key takes precedence. Google may charge for usage. Only send text you have permission to share. The command reports provider failures and does not forward failed requests to another service. Ordinary `.tts` still works without a Gemini key.

## Optional services

Set these values only for features you use. Service URLs must use HTTPS. Keep all secrets out of source control.

| Feature | Configuration and behavior |
| --- | --- |
| Initial session | `SESSION_IMPORT_URL` and optional `SESSION_IMPORT_TOKEN`. Only use a service you control and trust with linked-device credentials. |
| Announcements | `ANNOUNCEMENT_URL`. Disabled when unset. An enabled server can send text to connected bot owners. |
| Live calls | Requires the optional call media engine. The call screen supplies `GEMINI_API_KEY`. The optional `GEMINI_LIVE_MODEL` overrides the default model in the code. Use an audio-capable Gemini Live model available to your account. Call audio, prompts and tool definitions go to Google during AI calls. |
| Speech | Basic TTS sends text to Google Translate TTS. Set both `SPEECH_KEY` and `SPEECH_REGION` to use Microsoft Azure Speech for named voices and gender selection. The existing caller may fall back to Google on service errors. |
| Gemini speech | Optional `GEMINI_TTS_MODEL` (default `gemini-2.5-flash-preview-tts`) and `GEMINI_TTS_VOICE` (default `Kore`). Choose a speech model available to your project. FFmpeg converts the returned 24 kHz mono PCM locally. |
| Music identification | `ACR_ACCESS_KEY`, `ACR_ACCESS_SECRET` and optionally `ACR_HOST` for the ACRCloud project. Submitted audio goes to ACRCloud. A no-match response returns null. |
| Social media | Optional `MEDIA_API_URL` and `MEDIA_API_TOKEN` for a trusted custom resolver. With no resolver, the bot reads public page metadata and uses its existing image search helper for Pinterest. Some sites omit media, restrict access or require redirects. |
| WebP conversion | Local node-webpmux and FFmpeg with H.264 support. Optional `FFMPEG_PATH`. No upload. |

## Service reference

Run `node core/private.doc.js` to list all 19 functions, or `node core/private.doc.js fetchInitialSession` for one entry. Both import paths expose the same CommonJS module.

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

Named `event: announcement` messages are also supported. The manager deduplicates and delivers the notices. Calling `refresh()` adapts to account-count and URL changes, including disabling the feed. Calling `close()` shuts down permanently.

### Call and media interfaces

- `geminiLive(options, handlers)` waits for setup acknowledgement. The returned object supports `sendAudio` (16 kHz mono PCM), `sendText` and `close`. Events include 24 kHz audio, caller and assistant transcripts, interruptions, generation and turn boundaries, declared tools and disconnection.
- `serviceStatus({ geminiKey })` returns the local settings summary used by `.services`.
- Pass an optional `signal` to `geminiLive` to cancel setup or close the active socket on hangup.
- `listVoices()` returns entries with locale, voice and gender. The default Google list is a curated set of language choices, without true gender selection. Azure supplies a named catalog cached for one hour per active region. Pass `{ provider: "gemini" }` for the multilingual Gemini list.
- `tts(text, options)` returns MP3 audio. Options include lang, speed, gender and voice. Basic speech uses the script of the text as a language hint when no language is given.
- `aiTTS(text, { apiKey, voice, speed })` returns MP3 audio using Gemini when the caller supplies a key or sets `GEMINI_TTS_KEY`. With neither, existing library calls continue to use `tts`. Both speech functions accept up to 5,000 characters and speeds from 0.5 to 2.
- `identifyMusic(buffer)` returns the first ACRCloud music metadata entry or null.
- `webpToMp4(path, options)` returns MP4 bytes. The plugin saves these bytes at its output path. Static images use a one-second hold. Animated stickers use cumulative frame timing, with limits of 3,600 source frames and 120 seconds.

### Custom media resolver

`apiCall(operation, params)` POSTs JSON `{ "operation": "instagram", "params": { "url": "…" } }` to the configured media URL. The optional media token uses Bearer authorization. Return the requested value directly as JSON. The bot forwards inputs to the resolver, so validate URLs on the server and only return safe, publicly reachable media URLs. No authentication files or import tokens are included.

| Operation | Parameters | Expected JSON result |
| --- | --- | --- |
| instagram | url | Array of direct media URLs for posts and specific story links |
| instagramStory | user | Array of direct media URLs for a username without its leading @ |
| instagramAudio, facebook, tiktok | url | Object with a url property |
| igStalk | username | Object with profile_pic, full_name, followers, following, bio, is_private and posts |
| pinterestDl | url | Object with status and result (one URL) |
| pinterestSearch | query, limit | Object with status and result (array of URLs) |
| spotifyTrack | url | Metadata with title, artist and optional thumbnail |

Built-in readers check public Open Graph tags, player tags and Facebook video metadata. They allow up to four HTTPS redirects within the selected platform's domain list. Repeated Instagram tags yield up to 20 unique links, preferring video over poster images. The readers do not sign in, enumerate private content or guarantee complete albums. An optional custom media resolver takes precedence over the built-in readers.

The media adapters require HTTPS links and reject literal IP addresses, embedded credentials, nonstandard ports and common local names in resolver output. These are URL checks only. The operator must still trust the resolver and control the destinations its links and redirects reach. The generic `apiCall` returns raw resolver JSON.

Two additional fallbacks are disabled by default.

- `INSTAGRAM_PREVIEWS=true` permits an Instagram oEmbed thumbnail for public /p/ posts when normal metadata is unavailable. A preview is only a still image.
- `TIKTOK_RESOLVER=tikwm` permits sending the public TikTok link to TikWM if the built-in lookup fails. Links from the response must use an allowed HTTPS media host.

Titles, artist names and profile fields are estimates from page metadata. The direct media service contract is inferred from consumers. Third-party plugins relying on undocumented behavior may need adaptation.

## Tests

Run `npm test` with FFmpeg and ffprobe on PATH. Tests use local files, synthetic credentials, SQLite in memory and simulated remote responses. They do not require live accounts.
