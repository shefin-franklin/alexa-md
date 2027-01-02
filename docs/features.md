# Alexa MD commands and setup

Alexa MD is based on [Raganork-MD 7.5.21 by Sourav K](https://github.com/souravkl11/raganork-md/tree/9de60fd1a5ffcdf1b1c27cd8870e09245634e9ba). This reference build registers **226 command patterns and nine event listeners**, including [79 advanced commands and 21 shortcuts](x-asena.md). Permissions, account settings and optional dependencies determine which commands can run.

## Quick checks

- Send `.ping`, `.list` or `.menu` from the host account. Some internal commands are hidden in the menu.
- Reply to an image with `.sticker`. Reply to that sticker with `.stickcmd .ping`, then send the sticker again. The mapped command uses normal permission checks. Use `.getstick` to list mappings or reply with `.unstick` to remove one.
- Use `.services` to check service settings without contacting a provider.
- Use `.call link audio` or `.call link video` to create a WhatsApp invitation in the current chat. Anyone with the link may be able to join. Use `.callreject` to manage rejection rules.
- `ENABLE_PRIVATE_SERVICES` and `ENABLE_MEDIA_DOWNLOADS` both default to enabled. See the [feature switches](classes.md#feature-switches) for their scope.

## Plugin index

Use the configured prefix before the command name. The default is a dot. The last column lists additional event listeners. A plugin can register several listeners for the same event.

| Plugin source | Command names | Listeners |
| --- | --- | --- |
| [afk.js](../plugins/owner/afk.js) | `afk` | message |
| [autostatus.js](../plugins/optional/autostatus.js) | `autostatus` | — |
| [autovv.js](../plugins/optional/autovv.js) | `autovv` | text, message |
| [call-reject.js](../plugins/moderation/call-reject.js) | `callreject` | — |
| [call.js](../plugins/optional/call.js) | `call` `voicemail` | — |
| [commands.js](../plugins/essential/commands.js) | `info` `list` `alive` `setalive` `menu` `games` `setinfo` `setname` `setowner` `setimage` `testalive` `mem` | — |
| [converters.js](../plugins/media/converters.js) | `img` `sticker` `mp3` `slow` `sped` `bass` `photo` `doc` `upload` `square` `resize` `compress` `stickeraudio` `zap` `spoiler` | — |
| [external-plugin.js](../plugins/owner/external-plugin.js) | `install` `plugin` `remove` `pupdate` | — |
| [fancy.js](../plugins/optional/fancy.js) | `fancy` | — |
| [filter.js](../plugins/moderation/filter.js) | `filter` `delfilter` `testfilter` | — |
| [group-protect.js](../plugins/moderation/group-protect.js) | `antibot` `antispam` `pdm` `antidemote` `antipromote` `antilink` `antistatus` `antiword` | message, text |
| [group-updates.js](../plugins/group/group-updates.js) | `stickcmd` `unstick` `getstick` `automute` `autounmute` `getmute` `antifake` | group-update |
| [group.js](../plugins/group/group.js) | `clear` `kick` `add` `promote` `requests` `leave` `quoted` `demote` `mute` `unmute` `jid` `invite` `revoke` `glock` `gunlock` `gname` `gdesc` `common` `diff` `tag` `block` `join` `unblock` `getjids` `pp` `gpp` `gstatus` | — |
| [hatch.js](../plugins/optional/hatch.js) | `hatch` | text |
| [manage.js](../plugins/owner/manage.js) | `setvar` `getvar` `delvar` `setenv` `allvar` `language` `adminaccess` `settings` `mode` `antidelete` `setsudo` `getsudo` `delsudo` `enablegroup` `disablegroup` `disappear` `toggle` `alias` | — |
| [media.js](../plugins/media/media.js) | `trim` `black` `avmix` `vmix` `circle` `gif` `interp` `rotate` `flip` | — |
| [mention.js](../plugins/group/mention.js) | `mention` | text |
| [message-stats.js](../plugins/group/message-stats.js) | `msgs` `inactive` `users` | — |
| [owner-tools.js](../plugins/owner/owner-tools.js) | `platform` `uptime` | text |
| [pdf.js](../plugins/media/pdf.js) | `pdf` | — |
| [restart.js](../plugins/owner/restart.js) | `reload` `reboot` `restart` `log` | — |
| [schedule.js](../plugins/optional/schedule.js) | `schedule` `cancel` | — |
| [services.js](../plugins/essential/services.js) | `services` | — |
| [take.js](../plugins/media/take.js) | `take` `mp4` `url` | — |
| [test.js](../plugins/essential/test.js) | `age` `cntd` `ping` | — |
| [updater.js](../plugins/owner/updater.js) | `update` | — |
| [wamsg.js](../plugins/essential/wamsg.js) | `react` `edit` `send` `forward` `retry` `vv` `delete` | — |
| [warn.js](../plugins/moderation/warn.js) | `warn` `rmwarn` `resetwarn` `setwarnlimit` | — |
| [welcome.js](../plugins/group/welcome.js) | `welcome` `testwelcome` `goodbye` `testgoodbye` | — |
| [xasena.js](../plugins/optional/xasena.js) | [Advanced command reference](x-asena.md) including `watchers`, `note`, `privacy`, `groupsetup` and `policy` | Dispatcher and participant hooks |

## Optional call engine

Direct calls, recording, video playback and voicemail require two compiled dependencies. The default image and Git repository exclude both. The [installer](../scripts/install-call-media.js) fetches only `voicecall.rgnk` and `libmlow.generated.mjs` from the pinned Raganork commit above. It verifies their sizes and SHA-256 digests before writing them. Upstream does not supply their complete build sources. These files execute in the bot process's worker thread. Enable them only if you trust the upstream builds.

- **Render** — Add `INSTALL_CALL_MEDIA=true` to the Docker service's environment and rebuild the latest commit. Render passes the value as a build argument. A restart alone uses the existing image.
- **Docker** — Build with `docker build --build-arg INSTALL_CALL_MEDIA=true -t alexa-md:calls .`. Omit the argument and rebuild to return to the standard image.
- **Local Node** — With the bot stopped, run `node scripts/install-call-media.js` from the repository root, then restart it. The installer leaves existing custom builds untouched and reports mismatches. The files are ignored by Git.

Check `.services` for installed files. Actual calls require WhatsApp connectivity and working UDP relay traffic. Use `.call help` and `.voicemail` to review the available controls. Direct bot calls record the other party and send recordings to the owner. Get consent before using these features.

## External services

The [service guide](../services.md) lists provider keys, data sent to third parties and supported responses. The open implementation does not include the upstream maintainer's private credentials or hosted session backend. Use local QR or phone linking for your account. Use only content you have permission to process.

The [Render guide](render.md) covers pairing and persistent storage. Save the existing session names and database URL when upgrading.
