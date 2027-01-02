# Alexa MD commands and setup

Alexa MD is based on [Raganork-MD 7.5.21 by Sourav K](https://github.com/souravkl11/raganork-md/tree/9de60fd1a5ffcdf1b1c27cd8870e09245634e9ba). With the default settings, its 32 upstream plugins register 166 command patterns and 12 event handlers. Alexa MD adds two commands in `services.js` and [88 advanced commands](x-asena.md) in `xasena.js`, bringing the default total to **256 command patterns and 12 event handlers**. Registration means the command is recognized. Permissions, chat settings, provider access and optional dependencies still determine whether it can run.

## Quick checks

- Send `.ping`, `.list` or `.menu` from the host account. Some internal commands are hidden in the menu.
- Reply to an image with `.sticker`. Reply to that sticker with `.stickcmd .ping`, then send the sticker again. The mapped command uses normal permission checks. Use `.getstick` to list mappings or reply with `.unstick` to remove one.
- Use `.services` to inspect provider settings. Use `.tts voices` for basic speech languages or `.speak voices` to see Gemini voice names.
- Use `.call link audio` or `.call link video` to create a WhatsApp invitation in the current chat. Anyone with the link may be able to join. Use `.callreject` to manage rejection rules.
- Existing hosts can set `ENABLE_PRIVATE_SERVICES=true` and `ENABLE_MEDIA_DOWNLOADS=true` and restart. Both default to enabled. Neither overrides private mode. Automatic downloads, voicemail and AI screening each have their own settings.

## Plugin index

Use the configured prefix before the command name. The default is a dot. The last column lists additional event listeners. A plugin can register several listeners for the same event.

| Plugin source | Command names | Listeners |
| --- | --- | --- |
| [afk.js](../plugins/afk.js) | `afk` | message |
| [autodl.js](../plugins/autodl.js) | `autodl` | text |
| [autostatus.js](../plugins/autostatus.js) | `autostatus` | — |
| [autovv.js](../plugins/autovv.js) | `autovv` | text, message |
| [call-reject.js](../plugins/call-reject.js) | `callreject` | — |
| [call.js](../plugins/call.js) | `call` `voicemail` | — |
| [chatbot.js](../plugins/chatbot.js) | `chatbot` `ai` | text |
| [commands.js](../plugins/commands.js) | `info` `list` `alive` `setalive` `menu` `games` `setinfo` `setname` `setowner` `setimage` `testalive` `mem` | — |
| [converters.js](../plugins/converters.js) | `img` `sticker` `mp3` `slow` `sped` `bass` `photo` `tts` `doc` `upload` `square` `resize` `compress` `stickeraudio` `zap` `spoiler` | — |
| [external-plugin.js](../plugins/external-plugin.js) | `install` `plugin` `remove` `pupdate` | — |
| [fancy.js](../plugins/fancy.js) | `fancy` | — |
| [filter.js](../plugins/filter.js) | `filter` `delfilter` `testfilter` | — |
| [group-protect.js](../plugins/group-protect.js) | `antibot` `antispam` `pdm` `antidemote` `antipromote` `antilink` `antistatus` `antiword` | message, text |
| [group-updates.js](../plugins/group-updates.js) | `stickcmd` `unstick` `getstick` `automute` `autounmute` `getmute` `antifake` | group-update |
| [group.js](../plugins/group.js) | `clear` `kick` `add` `promote` `requests` `leave` `quoted` `demote` `mute` `unmute` `jid` `invite` `revoke` `glock` `gunlock` `gname` `gdesc` `common` `diff` `tag` `block` `join` `unblock` `getjids` `pp` `gpp` `gstatus` | — |
| [hatch.js](../plugins/hatch.js) | `hatch` | text |
| [manage.js](../plugins/manage.js) | `setvar` `getvar` `delvar` `setenv` `allvar` `language` `adminaccess` `settings` `mode` `antidelete` `setsudo` `getsudo` `delsudo` `enablegroup` `disablegroup` `disappear` `toggle` `alias` | — |
| [media.js](../plugins/media.js) | `trim` `black` `avmix` `vmix` `circle` `gif` `interp` `find` `rotate` `flip` | — |
| [mention.js](../plugins/mention.js) | `mention` | text |
| [message-stats.js](../plugins/message-stats.js) | `msgs` `inactive` `users` | — |
| [owner-tools.js](../plugins/owner-tools.js) | `platform` `uptime` | text |
| [pdf.js](../plugins/pdf.js) | `pdf` | — |
| [restart.js](../plugins/restart.js) | `reload` `reboot` `restart` `log` | — |
| [schedule.js](../plugins/schedule.js) | `schedule` `cancel` | — |
| [services.js](../plugins/services.js) | `services` `speak` | — |
| [social.js](../plugins/social.js) | `insta` `fb` `ig` `story` `pinterest` `tiktok` | — |
| [take.js](../plugins/take.js) | `take` `mp4` `url` | — |
| [test.js](../plugins/test.js) | `age` `cntd` `ping` | — |
| [updater.js](../plugins/updater.js) | `update` | — |
| [wamsg.js](../plugins/wamsg.js) | `react` `edit` `send` `forward` `retry` `vv` `delete` | — |
| [warn.js](../plugins/warn.js) | `warn` `rmwarn` `resetwarn` `setwarnlimit` | — |
| [welcome.js](../plugins/welcome.js) | `welcome` `testwelcome` `goodbye` `testgoodbye` | — |
| [xasena.js](../plugins/xasena.js) | [Advanced command reference](x-asena.md) including `agent`, `note`, `privacy`, `groupsetup` and `policy` | Dispatcher and participant hooks |
| [youtube.js](../plugins/youtube.js) | `song` `yts` `ytv` `video` `yta` `play` `ytlogin` `ytlogout` `spotify` | text |

## Optional call engine

Direct calls, recording, video playback and voicemail require two compiled dependencies. The default image and Git repository exclude both. The [installer](../scripts/install-call-media.js) fetches only `voicecall.rgnk` and `libmlow.generated.mjs` from the pinned Raganork commit above. It verifies their sizes and SHA-256 digests before writing them. Upstream does not supply their complete build sources. These files execute in the bot process's worker thread. Enable them only if you trust the upstream builds.

- **Render** — Add `INSTALL_CALL_MEDIA=true` to the Docker service's environment and rebuild the latest commit. Render passes the value as a build argument. A restart alone uses the existing image.
- **Docker** — Build with `docker build --build-arg INSTALL_CALL_MEDIA=true -t alexa-md:calls .`. Omit the argument and rebuild to return to the standard image.
- **Local Node** — With the bot stopped, run `node scripts/install-call-media.js` from the repository root, then restart it. The installer leaves existing custom builds untouched and reports mismatches. The files are ignored by Git.

Check `.services` for installed files. Actual calls require WhatsApp connectivity and working UDP relay traffic. Use `.call help` and `.voicemail` to review the available controls. Direct bot calls record the other party and send recordings to the owner. Get consent before using these features. AI calls and screening also require `GEMINI_API_KEY` and send audio to Google.

## External services

The [service guide](../services.md) lists provider keys, data sent to third parties and supported responses. The open implementation does not include the upstream maintainer's private credentials or hosted session backend. Use local QR or phone linking for your account. Use only content you have permission to process. Public metadata readers can fail when a platform requires sign-in or changes its page format.

The [Render guide](render.md) covers pairing and persistent storage. Save the existing session names and database URL when upgrading.
