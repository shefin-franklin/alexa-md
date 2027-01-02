# Alexa MD reference walkthrough

This is a working CommonJS bot for studying WhatsApp multi-device sessions, message handling and plugins. It runs without a model provider or a social media downloader. Ordinary WhatsApp attachments, local media processing, group protections, reminders and the optional dashboard remain available.

## Run the reference bot

1. Install Node.js 24.15 or later in the 24.x line, Yarn Classic and FFmpeg. Run `yarn install --frozen-lockfile` and `npm run build` in the project directory. The checks use synthetic data.
2. For a new local test account, put the following in an ignored `config.env` file.

   ```dotenv
   SESSION=qr:main
   MODE=private
   HANDLERS=.
   AUTO_UPDATE=false
   ```

3. Run `node index.js`. Use WhatsApp’s **Linked devices** screen to scan the terminal code. On Render, follow the [web pairing instructions](render.md).
4. From the linked account, send `.ping`, `.status`, then `.help poll`. Reply to a photo with `.sticker` to test attachment processing.

For an existing deployment, keep the current session names and database configuration. The bot can clean up accounts omitted from the session list. Keep QR codes, the database and credentials private.

## Follow a message through the code

| Step | Files and responsibilities |
| --- | --- |
| Start | [index.js](../index.js) and [lib/services/app.js](../lib/services/app.js) initialize the database, session manager and web server. |
| Connect | [lib/connection](../lib/connection) manages Baileys sockets and reconnects. [lib/connection/auth.js](../lib/connection/auth.js) reads and saves authentication state. |
| Receive | [events.js](../lib/connection/events.js) passes incoming messages to [handlers/index.js](../lib/handlers/index.js). |
| Prepare | [The pipeline](../lib/handlers/pipeline.js) normalizes messages and runs [middleware](../lib/middleware) for the blocklist, spam rules and sticker bindings. |
| Dispatch | [dispatcher.js](../lib/handlers/dispatcher.js) resolves aliases, checks permissions, and queues commands per chat and account. |
| Reply | [lib/classes](../lib/classes) wraps WhatsApp messages and replies. A [plugin](../plugins) handles a matching command. |
| Persist | [lib/database](../lib/database) and [lib/database/advanced.js](../lib/database/advanced.js) store account settings and chat data. |

## Add a command

Create `plugins/hello.js` with the following content in your own checkout.

```js
"use strict";

const { Module } = require("../main");

Module({
  pattern: "hello(?:\\s+(.+))?$",
  fromMe: true,
  desc: "Send a greeting",
  usage: ".hello [name]",
  use: "utility",
}, async (message, match) => {
  const name = match[1]?.trim() || "there";
  await message.sendReply("Hello, " + name + "!");
});
```

Restart the bot and send `.hello Alex`. The response should be `Hello, Alex!`. The registry adds the configured prefix. The optional capture holds the name, and the end anchor prevents matches such as `.helloworld`. The `fromMe` flag permits owners and sudo users. For an action limited to the linked account, also check `message.fromMe` inside the handler.

To extend the bot, begin with [the plugin index](features.md), [SDK guide](classes.md) and [advanced commands](x-asena.md). Only install code you trust. Plugins execute with the bot process’s privileges.

## Plugin paths

The [loader](../lib/handlers/plugin-files.js) reads JavaScript files directly under `plugins/` and in the six categories. The `optional` folder loads by default. The loader sorts filenames across all categories to preserve registration order. Keep filenames unique and reserve [bundled names](../lib/handlers/builtin.json) for their original plugins.

Installed plugins stay in `plugins/` and can keep using `require("../main")`. A plugin inside a category uses `require("../../main")`. Update older plugins that import internal files using the paths below. These examples assume a file directly under `plugins/`.

| Previous import | Current import |
| --- | --- |
| `../core/constructors` | `../lib/classes` |
| `../core/constructors/message` | `../lib/classes/Message` |
| `../core/constructors/reply-message` | `../lib/classes/ReplyMessage` |
| `../core/bot` | `../lib/connection/bot` |
| `../core/manager` | `../lib/connection/manager` |
| `./utils` | `../lib/utils` |
| `./utils/lang` | `../languages` |
| `./utils/db/functions` | `../lib/database/functions` |
| `./utils/db/cache` | `../lib/cache/database` |
| `./utils/db/models` | `../lib/database/models/group` |
| `./utils/db/schedulers` | `../lib/database/models/schedules` |
| `./utils/render-api` | `../lib/services/render-api` |
| `./sql/plugin` | `../lib/database/models/plugin` |

## Upgrading from the previous build

- Chat assistants, model tools, synthetic speech, call screening, background removal and music recognition have been removed. Account sign-in and the dashboard still use the same settings.
- YouTube, Instagram, TikTok, Facebook, Pinterest and Spotify download commands, their aliases and automatic link downloads have been removed. A link can still trigger a configured group moderation rule.
- Use `.watchers` for local, rule-based notifications. Create new rules explicitly with `.watchers add`. Existing assistant rules stay inactive. Scheduled reminders are still delivered by the normal scheduler.
- Voicemail accepts a recorded greeting from a replied audio or video message. The default is a beep. Previous text and remote greeting settings are ignored.
- This upgrade leaves existing database records intact, including any historical assistant memory or provider credentials. Remove unused secrets from your host and revoke old provider access when no longer needed. Review any separately installed plugins as they are independent of the bundled commands.
