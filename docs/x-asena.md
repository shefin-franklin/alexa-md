# Advanced commands and dashboard

Alexa MD implements features from [X-Asena 4.3.0 by Neeraj-x0 and contributors](https://github.com/Neeraj-x0/X-Asena/tree/9a4fa22c632326a33ceb15a5a9aa7fa48d6bc377) using Alexa MD’s existing Baileys socket, command registry, database and scheduler. Keep your current `SESSION` and `DATABASE_URL`. This module adds 79 commands and 21 shortcuts. See the [plugin index](features.md) for the rest.

## Start here

Use the linked WhatsApp account. Replace the dot with your prefix. Send `.status` to see enabled services, `.setup` for setup steps, `.cmdlist` for names and shortcuts, `.plugins` for loaded files and `.help <command>` for syntax and access. Try these in your own chat or a test group.

```text
.note set meeting Friday at 4
.note get meeting
.poll Meeting day? | Friday | Saturday
.remind 30m Check replies
.remind weekly 1d Review the next meeting
.reminders
```

Most new commands require owner or sudo access. Account, business and operations controls require a message from the linked account itself. WhatsApp also enforces its own group, channel and business permissions. A reply in a group is visible to its members. Use your self-chat for private settings.

## Dashboard

Set `ADMIN_HTTP_TOKEN` in your host’s secret settings, restart and open `/admin` on your service over HTTPS. Generate a unique random token with `openssl rand -hex 32`. A missing token or one shorter than 32 characters disables both dashboard routes. The sign-in form keeps the token in page memory. Sign out or reload to clear it. Rotate the secret on the host to revoke access. [Render instructions](render.md#optional-dashboard) include QR and phone pairing.

The token grants administrative access to all directly hosted accounts. Guest sessions created by `.hatch` are excluded. The page identifies accounts by number in the session list, displays metrics, flags, policies and recent actions, and refreshes the overview every 15 seconds. Select **Load groups** to see members and protections. Review the selected account, group and member before confirming a promotion, demotion or removal.

The console can send a message to one chat or run a listed command. Some commands require a quoted message or mention and work best through WhatsApp. The API uses a bearer token on `POST /admin/api` and requires confirmation for changes. The Render QR page continues to use its separate, short-lived key.

## Confirmations and local watchers

Some actions, such as clearing a chat, prompt for confirmation. Send `.confirm <id>` from the same linked account in the same chat within 60 seconds. The approval works once. Pending requests expire on restart. Review the original reply or mention as well as the arguments.

Use `.watchers add message_contains meeting`, `.watchers list` or `.watchers cancel <id>` in the target chat. Watchers accept `member_join`, `member_leave`, `member_promote`, `member_demote`, `link_detected`, `media_received`, `message_contains <phrase>` and `profanity_detected <phrase>`. Both phrase checks use literal matching. Each watcher can send one alert per minute with its event type and ID to your own account or the configured log group. Up to 30 watchers can be active per account.

## Chat and media

| Commands | How to use them |
| --- | --- |
| `.note set`, `.note get`, `.note del`, `.note list` | Store up to 100 named text entries per chat. Supply a name and text or reply to text. |
| `.savequoted <name>`, `.getquoted [name]`, `.delquoted <name>` | Save, list, forward or remove a quoted message. Media references can expire. `.quoted name` and `.quoted del name` are shortcuts. Bare `.quoted` retains Alexa’s nested quote lookup. |
| `.remind [daily or weekly] <delay> <text>`, `.reminders`, `.cancelremind <id>` | Durations use s, m, h, d or w. The scheduler checks each minute while running. The delay sets the first occurrence. Recurring reminders repeat every 24 hours or seven days. |
| `.poll`, `.pin` | Separate a question and 2–12 distinct options with vertical bars. Reply with `.pin 24h`, `.pin 7d`, `.pin 30d` or `.pin unpin`. |
| `.vcard Name \| number`, `.loc 9.93,76.27 Kochi`, `.html <markup>` | Send a contact, coordinates or a sanitized static HTML document. |
| `.quote`, `.ttp`, `.attp` | Use supplied or quoted text to create a PNG quote card, static sticker or animated sticker. Rendering uses Jimp’s bundled font and FFmpeg. Glyph coverage is limited. |
| `.exif` | Reply to a sticker for pack details. |
| `.archive`, `.unarchive`, `.pinchat`, `.unpinchat`, `.star`, `.unstar`, `.clearchat`, `.mutechat` | Star or unstar a reply. Clearing unstarred messages requires confirmation. Mute accepts a duration, `forever` or `off`. |
| `.online`, `.offline`, `.typing`, `.recording`, `.autotyping on/off` | Set availability, send a brief presence update, or show typing during commands. |

## WhatsApp account and groups

| Commands | Behavior |
| --- | --- |
| `.privacy` | View privacy settings or change `lastseen`, `online`, `profile`, `status`, `readreceipts`, `groupadd` or `calls`. Example — `.privacy online match_last_seen`. |
| `.setnamebot`, `.setbio`, `.setpp`, `.delpp` | Update the WhatsApp profile. Reply to an image for the profile photo. |
| `.blocklist`, `.checkwa`, `.whois`, `.getbio`, `.inspect` | View blocked contacts in a private chat, check one number, read visible contact data or preview a group invitation. |
| `.channel` | Use `create Name \| Description`, `info <invite or ID>`, or `follow`, `unfollow`, `mute`, `unmute` or `post` with a channel ID. Posting accepts text or replied media. |
| `.community` | Use `create Name \| Description`, `info`, `groups` or `leave` with a community ID. For `link` or `unlink`, supply the community ID followed by a group ID. |
| `.business`, `.catalog`, `.collections`, `.setbiz`, `.coverphoto` | Use `.business enable` on a supported business account. Update description, email, address or website, or reply to an image for the cover. |
| `.group`, `.admins`, `.groupinfo`, `.notify`, `.setppgc`, `.delppgc` | Open, close, lock or unlock a group, inspect membership, mention members or change the group photo. Use `.gname` for the group subject. Alexa’s existing `.setname` changes bot branding. |
| `.approve`, `.reject` | Select a pending request by mention, reply or number. `all` requires confirmation. |
| `.groupsettings`, `.groupsetup` | Review protections. `minimal` enables anti-spam and disables anti-link. `recommended` enables both. `off` disables both. Anti-spam can remove members. Review before confirming. |
| `.createlog`, `.setlog`, `.setlog off` | Create or select a trusted event log group, or return notifications to your own chat. |
| `.save`, `.statussaver on/off`, `.poststatus` | Forward a reply to yourself, opt into saving incoming statuses or publish to selected viewers. Use `.poststatus number,number \| text` for up to 25 viewers. Respect the sender’s privacy and get permission before saving or sharing. |

## Operations and storage

- `.role set @user viewer` grants group information, settings and admin lists. A `moderator` also gets polls and pins. Use `blocked` to deny ordinary commands, `none` to remove the role, or `.role list` to inspect it. Roles apply across this account’s groups. Owner and sudo permissions take precedence.
- `.flag` lists switches for media, stickers, moderation, watchers, broadcast and maintenance. Use `.flag watchers off` to pause notifications. Maintenance and quiet hours restrict ordinary users. Existing background jobs and group protections have their own controls.
- `.policy rate 20` sets the per-sender command allowance per minute from 1 to 120. `.policy quiet 22:00-07:00` uses server local time. Use `.policy quiet off` to clear it. `.disable <command>` and `.enable <command>` control individual commands.
- `.audit [count or command]` shows recent outcomes. The database keeps up to 250 entries. Use `.audit clear` to clear history. `.metrics` shows process-lifetime counters. `.wrapped` summarizes chat activity and `.wrapped reset` starts a new baseline.
- `.monitor on` enables storage of up to 200 event times, directions and message types for this chat. Use `status`, `list`, `chats`, `export`, `off` or `clear`. Turning it off leaves prior entries until cleared. Only enable this where participants agree.
- Announcements default to off. After obtaining consent, select up to ten chats with `.broadcast join`. Remove one with `.broadcast leave`. Enable `.policy broadcast on`, then use `.broadcast send <text>` and review the confirmation.
- `.backup` sends a JSON export of selected settings to your own account. Treat it as private because it includes chat and role identifiers. Session credentials, provider keys, notes and conversations are excluded. Back up the database separately.

The implementation lives in [plugins/optional/xasena.js](../plugins/optional/xasena.js) and [lib/handlers/advanced](../lib/handlers/advanced). Settings and chat data use the `alexa_features` table with an account and storage key. A single running instance serializes writes for each key. Use one instance per account. Data is stored without additional application encryption.

## Compatibility

Shortcuts include `.s` for stickers, `.contact` for contacts, `.sa` for audio stickers, `.getprivacy` for privacy and `.sudo list` for the sudo list. `.sudo add` and `.sudo del` use a reply or mention in groups and the current contact in a direct chat. Use these only for people you trust with owner-level commands.
