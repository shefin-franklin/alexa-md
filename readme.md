# Alexa MD

**0.0.1** uses Baileys 7.4.0. Service and media commands load by default. Providers that require credentials still need your own keys. See the [SDK guide and feature switches](docs/classes.md) and [full Baileys method index](docs/baileys.md).

A modified version of [Raganork-MD by Sourav K](https://github.com/souravkl11/raganork-md) with a [readable service layer](services.md).

## Source and privacy

This checkout contains readable bot source under the existing GPL terms and retains the upstream attribution in NOTICE. No source encryption or custom session encryption is added. Baileys handles WhatsApp transport and message encryption. Session credentials and persistent keys are stored in the database without additional application-level encryption. Protect database files, backups and environment settings. Never commit or share a working session.

The [7.4.0 upgrade notes](docs/upgrade.md) cover the SDK, storage and optional call media.

## Features

See the [plugin and command guide](docs/features.md) for the complete list and setup requirements.

- [X-Asena features](docs/x-asena.md) including the optional `/admin` dashboard, assistant, group presets, roles, polls, chat notes and recurring reminders. Start with `.status`, `.cmdlist` and `.help poll`.
- Call notifications, rejection and link creation. Live media and voicemail require separate components.
- [Service commands](services.md#chat-commands) including `.services`, `.speak voices` and `.speak {Kore} Hello`
- Plugins can add web pages and APIs, protected by a key
- Several numbers in one process; `.hatch` adds a bot from chat
- Group management, anti-delete, auto view-once, scheduled messages
- Media downloads, stickers and editing
- Plugins installable from a URL

## Deploy on Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/shefin-franklin/alexa-md)

The [Blueprint](render.yaml) requests a free Docker web service and Postgres database in Oregon. Use it for a new installation. Read the [Render setup guide](docs/render.md) for pairing, free-plan limits and existing sessions.

## Get started

Use [local QR or phone pairing](#session). For this version, run the checked-out code directly with `AUTO_UPDATE=false`. Docker builds this checkout. The optional updater tracks this repository’s `main` branch. See [service settings and limitations](services.md) before importing existing sessions.

> [!IMPORTANT]
> If you're deploying on platforms like Render, Koyeb, Railway, or similar cloud services, you'll need a `DATABASE_URL` (PostgreSQL) for persistent storage. VPS deployments can use local file storage.

## Installation

**You need**

- Node.js 22.22, 24.15 or newer
- Git
- FFmpeg
- Yarn package manager
- PM2 (for process management)
- Database URL (postgreSQL - for cloud deployments)

**1. Clone the repository**

```bash
npm install -g yarn pm2
git clone --branch main https://github.com/shefin-franklin/alexa-md.git
cd alexa-md
```

**2. Install dependencies**

```bash
yarn install --frozen-lockfile
npm run build
```

**3. Create `config.env`** in the root directory. See [Configuration](#configuration).

**4. Start the bot**

```bash
npm start
```

### Manage the process

```bash
# Stop bot
pm2 stop raganork-md

# Restart bot
pm2 restart raganork-md
```

## Configuration

Create a `config.env` file in the root directory (on hosting platforms, set the same names as environment variables):

### Required variables

```
# Bot Configuration
BOT_NAME=Your Bot Name
AUTO_UPDATE=false
HANDLERS=.,!
SUDO=919876543210

# Database (Required for cloud platforms)
DATABASE_URL=your_database_url

# Localization
LANGUAGE=english
TZ=Asia/Kolkata
```

### Session

Single session:

```
SESSION=qr
```

Multi-session:

```
SESSION=qr:home,qr:work
```

<details>
<summary><b>Log in from the terminal (no session generator)</b></summary>

Instead of a session string, set `SESSION` to `qr` or `pair`:

```
SESSION=qr      # prints a QR code to scan (also used when SESSION is empty)
```

```
SESSION=pair
PAIRING_NUMBER=919876543210   # your number with country code; optional if the console takes input
# PAIRING_CODE=MYCODE12       # your own 8 character code; the default is RAGANORK with one digit, e.g. R4GANORK
```

Start the bot with `npm start` and watch the console or logs. For `qr`, scan the code from WhatsApp → Settings → Linked Devices → Link a Device. For `pair`, enter the code there under "Link with phone number instead". Without `PAIRING_NUMBER`, a console you can type into (e.g. `node index.js` over SSH) asks for the number. On panels whose console takes no input (and under pm2), set `PAIRING_NUMBER`, or a QR code is shown instead.

The login is saved in the database, so later starts reconnect without a new code. Switching between `qr` and `pair` keeps an account that is already linked.

To run several sessions, separate them with commas, e.g. `SESSION=qr,pair` or `SESSION=qr:home,qr:work`. With more than one `pair` session, list the numbers in `PAIRING_NUMBER` in the same order, comma-separated.

To be able to change a terminal login later, give it a name: `qr:main` or `pair:work` (a-z, 0-9, `_`, `-`). The login is saved under that name:

- **Log in with another number:** change the name (e.g. `qr:main` → `qr:main2`) and restart. The old login is deleted and a new code is shown.
- **Remove one account:** delete its entry and restart. The other entries keep their logins. (Unnamed `qr`/`pair` entries go by position, so removing one in the middle moves the others' logins along.)
- Switching `qr:work` ↔ `pair:work` keeps the account, like the unnamed ones.

Unlinking the device from your phone (Linked Devices → log out) also clears a terminal login; the next restart shows a new code.

</details>

<details>
<summary><b>Add bots from chat with .hatch</b></summary>

`.hatch` links another number as a new bot from chat, by QR or pairing code, with no restart. Hatched bots are kept in the database and start with the `SESSION` bots. Only `SESSION` bots can use it. See `.hatch list`, `.hatch remove <n>`.

To unlink every hatched bot without using chat, set `LOGOUT_HATCHED=true` in `config.env` or your platform's environment settings and restart. Each hatched bot is logged out (removed from the phone's Linked Devices) once it connects. Remove the variable afterwards. Bots hatched while it is still set are not affected.

</details>

### All variables

Set these in `config.env`, or from WhatsApp with `.setvar KEY=VALUE` (no restart needed except for `LANGUAGE`). `.settings` shows most of them as a menu. Booleans take `true` or `false`.

<details>
<summary><b>General</b></summary>

| Variable | Default | What it does |
| --- | --- | --- |
| `MODE` | `private` | `public` lets everyone use commands; `private` limits them to you and sudo users |
| `HANDLERS` | `.,` | characters that start a command |
| `MULTI_HANDLERS` | `false` | commands work with or without a prefix |
| `SUDO` | | numbers allowed to use the bot like the owner (manage with `.setsudo`) |
| `LANGUAGE` | `english` | `english`, `manglish`, `turkish`, `indonesian`, `brazilian`, `hinglish`, `chinese`, `spanish`, or `french` (restart needed) |
| `BOT_NAME` | `Alexa MD` | bot name |
| `BOT_INFO` | `Alexa MD;Owner;default` | `name;owner;image url`, also set with `.setinfo` |
| `ALIVE` | | reply for `.alive` (see `.setalive help`) |
| `BUTTONS` | `false` | interactive buttons, experimental |
| `DISABLED_COMMANDS` | | comma-separated commands to turn off |
| `ALIASES` | | extra command names, like `steal=take` (manage with `.alias`) |
| `BLOCK_CHAT` | | comma-separated chat ids the bot ignores |

</details>

<details>
<summary><b>Presence and reading</b></summary>

| Variable | Default | What it does |
| --- | --- | --- |
| `ALWAYS_ONLINE` | `false` | always show online |
| `READ_MESSAGES` | `false` | mark every message as read |
| `READ_COMMAND` | `true` | mark commands as read |
| `CMD_REACTION` | `false` | react to commands while they run |
| `AUTO_READ_STATUS` | `false` | view statuses automatically |
| `AUTO_LIKE_STATUS` | `false` | like statuses automatically |
| `STATUS_LIKE_EMOJI` | `❤️` | emoji used to like statuses |

</details>

<details>
<summary><b>Private chats and calls</b></summary>

| Variable | Default | What it does |
| --- | --- | --- |
| `DIS_PM` | `false` | ignore private messages from people who aren't you or sudo |
| `PMB_VAR` | `false` | block people (except sudo) who message you privately |
| `PMB` | `_Personal messages not allowed, BLOCKED!_` | message sent before blocking |
| `PM_ANTISPAM` | `false` | block people who spam you privately |
| `ANTISPAM_COUNT` | `6/10` | spam limit as messages/seconds |
| `REJECT_CALLS` | `false` | reject incoming calls |
| `CALL_REJECT_MESSAGE` | | message sent after rejecting a call |
| `ALLOWED_CALLS` | | comma-separated numbers whose calls are never rejected |
| `CALL_VOICEMAIL` | `false` | answer missed calls and record a message (manage with `.voicemail`) |
| `CALL_VOICEMAIL_EXCLUDED` | | comma-separated numbers voicemail never answers (manage with `.voicemail exclude`) |
| `CALL_VOICEMAIL_AI` | `false` | an AI assistant talks to the caller instead of the greeting (needs `GEMINI_API_KEY`) |
| `CALL_AI_VOICE` | | voice for AI calls and screening (`.call voice` lists them), or `random` for a different one each call |
| `GEMINI_API_KEY` | | Gemini key for AI calls and AI screening |

</details>

<details>
<summary><b>Groups</b></summary>

| Variable | Default | What it does |
| --- | --- | --- |
| `ADMIN_ACCESS` | `false` | group admins can use group commands |
| `ANTI_DELETE` | `off` | resend deleted messages: `chat` (same chat) or `sudo` (to you); `.antidelete <jid>` for another chat |
| `WARN` | `4` | warnings before a user is removed |
| `ALLOWED` | `91,94,2` | country codes antifake lets in |
| `AUTOMUTE_MSG` | `_Group automuted!_` | message when a group is auto muted |
| `AUTOUNMUTE_MSG` | `_Group auto unmuted!_` | message when a group is auto unmuted |

</details>

<details>
<summary><b>Media</b></summary>

| Variable | Default | What it does |
| --- | --- | --- |
| `STICKER_DATA` | `Alexa MD` | `packname;author;emoji` for stickers (`.sticker` uses the sender's name as pack name) |
| `AUDIO_DATA` | `default` | `title;artist;image url` for `.take` on audio |

</details>

<details>
<summary><b>System</b></summary>

| Variable | Default | What it does |
| --- | --- | --- |
| `AUTO_UPDATE` | `false` | update automatically |
| `DISABLE_START_MESSAGE` | `false` | don't send the message on start |
| `NOLOG` | `false` | don't log command errors or reply with them |
| `SUPPORT_GROUP` | `https://t.me/raganork_in` | link shown in update notices |

</details>

Some variables are changed through their commands rather than by hand: `CHATBOT` (`.chatbot`) and `ANTI_DELETE_JID` (`.antidelete`). Performance and hosting variables are listed below; they only work in `config.env` or your platform's environment settings, as do `SESSION`, `PAIRING_NUMBER` and `DATABASE_URL`.

### Advanced

<details>
<summary><b>Performance tuning</b></summary>

```
MAX_HEAP=512              # V8 heap cap in MB used by npm start (lower = earlier GC, less RAM)
FFMPEG_CONCURRENCY=2      # max ffmpeg jobs at once
FFMPEG_TIMEOUT=600        # seconds before a stuck ffmpeg job is killed
MAX_RECONNECT_ATTEMPTS=10 # fast reconnects (with backoff) before switching to one retry every ~10 min
CMD_CONCURRENCY=8         # chats that may run a command at the same time (commands of one chat run in order)
CMD_TIMEOUT=300           # seconds before a running command stops holding its queue slot (it is not killed)
LOG_LEVEL=warn            # bot log level (silent|error|warn|info|debug), default warn
BAILEYS_LOG_LEVEL=silent  # WhatsApp library log level, separate from LOG_LEVEL, default silent
SELF_RESTART=false        # without pm2 or a hosting platform, true makes .restart/.update start a new copy itself
WA_VERSION=2.3000.x       # pin a WhatsApp web version (default: latest published)
WA_BROWSER=android        # linked device type; chrome uses the old identity (android is needed for view-once media)
```

</details>

<details>
<summary><b>Other optional settings</b></summary>

```
DATABASE_SSL=true         # set false for a PostgreSQL server without SSL (default true)
SQLITE_PATH=./bot.db      # where the SQLite file lives when DATABASE_URL is not set
PLUGIN_FETCH_TIMEOUT=15000 # milliseconds to wait for each `.install`ed plugin download at start
TEMP_DIR=temp             # folder for temporary files (default: a raganork folder in the system temp dir)
USE_SERVER=true           # set false to skip the built-in web server (health, status and plugin pages)
PORT=3000                 # port of that web server
HTTP_KEY=                 # key for plugin pages and endpoints, at least 16 characters
RENDER_API_KEY=           # Render only: lets `.update` redeploy the service
```

Use `.mem` to see the bot's memory usage. On container platforms where every MB counts, running `node --max-old-space-size=384 index.js` directly instead of `npm start` skips the PM2 daemon (~50-70 MB).

</details>

## Commands

Default prefix: `.`

- `.list` – Show available commands
- `.menu` – Commands by category
- `.settings` – Change settings from a menu
- `.ping` – Check response time
- `.call` / `.voicemail` – Calls, AI calls and voicemail
- `.hatch` – Link another number as a new bot
- `.install <url>` – Install a plugin
- `.restart` – Restart bot (sudo only)
- `.services` – Check local feature settings (host owner only)
- `.mem` – Show memory usage (sudo only)

## Calls

Use `.call link audio`, `.call link video`, `.call voice` and `.callreject` with the standard installation. Direct calls, AI screening and voicemail require the [optional call engine](docs/features.md#optional-call-engine). Get consent from participants before recording or sending audio to a provider.

- `.call <number>` calls someone and records their side; reply to an audio or video to play it to them.
- `.call <number> ai <what to say or ask>` lets an AI make the call and report back. `.call voice` picks its voice.
- `.voicemail on` answers missed calls and records a message. `.voicemail ai on` has an AI take the message and send you a summary.
- `.voicemail exclude <number>` keeps voicemail from answering that person; `.voicemail include <number>` undoes it.
- `.callreject on` declines calls, with a whitelist.

AI calling also requires `ENABLE_PRIVATE_SERVICES=true` and `GEMINI_API_KEY`. Send `.call` or `.voicemail` for all options.

## Web server

The built-in web server answers on `PORT`:

- `/health` always returns `OK` (liveness probe for hosting platforms).
- `/status` returns JSON with each session's state, uptime, memory and the message queue length. It shows no phone numbers and no session ids.

Plugins can add their own pages and endpoints with `Module({ on: "/path", http: true }, handler)`. These need `HTTP_KEY` (`Authorization: Bearer <key>` or `?key=<key>`) unless the plugin marks them public. With several bots, put the phone number first: `/919876543210/path`. The key can be any random mix of letters and numbers, at least 16 characters. Only open `PORT` to the internet over HTTPS.

## File structure

<details>
<summary><b>Show the project layout</b></summary>

```
alexa-md/
├── plugins/          # Bot commands, one file each (also where `.install` puts plugins)
│   ├── utils/        # Helpers plugins share (media, downloads, language files)
│   └── sql/          # Plugin installer table
├── core/             # Everything the plugins run on
│   ├── app.js        # Boot sequence and the /health and /status server
│   ├── http-routes.js # Pages and endpoints added by plugins
│   ├── handler.js    # Entry point for incoming messages
│   ├── pipeline/     # Message pipeline: middleware (antibot, antispam, filters, ...) and the command dispatcher
│   ├── session/      # One WhatsApp session: socket, reconnects, manager, features (albums, anti-delete, voicemail)
│   ├── calls/        # Call signaling, audio and video media
│   ├── plugins/      # Command registry and plugin loader
│   ├── db/           # Sequelize setup, models and per-session scoping
│   ├── config/       # Typed settings: schema, store, derived values
│   ├── services/     # Updater and the Render API client
│   ├── constructors/ # Message objects handed to plugins
│   └── private.js    # Readable service adapters (see services.md)
├── external-plugins/ # Optional plugins to `.install`
├── config.js         # Settings object plugins read (config.X)
├── main.js           # Module() and commands, for plugins
├── index.js          # Main entry point
├── temp/             # Temporary files (when TEMP_DIR=temp)
└── package.json      # Dependencies
```

</details>

## Support

- [Telegram Group](https://t.me/raganork_in)
- [Official Website](https://raganork.site)

## Legal notice

> [!WARNING]
> **Use at your own risk.** This bot uses unofficial WhatsApp Web API methods and may result in temporary or permanent account bans.
>
> - This code is in no way affiliated, authorized, maintained, sponsored or endorsed by WhatsApp or any of its affiliates.
> - WhatsApp is a trademark of WhatsApp Inc., registered in the U.S. and other countries.
> - This software is provided for educational and research purposes only
> - Powered by [Baileys](https://github.com/WhiskeySockets/Baileys)

## License

Copyright (C) 2021-2026 Sourav K. Licensed under the GNU GPL v3 (see [LICENSE](LICENSE)) with the additional terms in [NOTICE](NOTICE).

Forks are welcome. If you publish one, keep the [NOTICE](NOTICE) file, credit Raganork-MD with a link to this repo in your README, and use your own name and logo. Nothing has to be shown inside the bot: what your bot says stays fully yours.

### Upstream sources

- Code: [github.com/souravkl11/raganork-md](https://github.com/souravkl11/raganork-md)
- Sessions: [raganork.site](https://raganork.site)

Any other repository or session site is unofficial. A session site can read everything your linked WhatsApp account can, so only use one you trust.

---

See [services.md](services.md) for the custom session import protocol.
