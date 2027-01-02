# Alexa MD 0.0.1

This release updates [Baileys to 7.4.0](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.4.0) and keeps the [Raganork-MD](https://github.com/souravkl11/raganork-md/tree/9de60fd1a5ffcdf1b1c27cd8870e09245634e9ba) plugin interface. See the [socket reference](baileys.md) for all 231 methods. Tests compare the SDK with an offline socket created by the pinned package.

## Upgrading

Alexa MD starts its own version sequence at `0.0.1`. Earlier `7.x` builds treat this as a lower version, so switch to the Alexa MD `main` branch or use its source archive for this upgrade.

1. Stop the previous process and back up its database and configuration. Keep the existing session names and database path. The session cleanup logic removes accounts no longer included in the configuration.
2. Use Node 24.15 or a later 24.x release, Yarn Classic and FFmpeg. Run `yarn install --frozen-lockfile`, then `npm run build`.
3. Start one bot process with `npm start`. Check the account status and test a private reply and a group command on your own account. Avoid running two copies against the same session.

The existing per-key database layout remains in use. Baileys owns transaction isolation. The bot waits for persistent key writes before acknowledging them and immediately flushes credential update events. The existing short-lived message secret cache stays in memory. Session data has no new encryption layer. The SDK does not change WhatsApp's built-in encryption.

## Optional features

Private services and media downloads remain disabled by default. The checked-in JavaScript includes the readable service implementations. Some optional integrations use external providers and require separate credentials.

The previous distribution included a compressed Go WebAssembly call engine (`core/calls/voicecall.rgnk`) and a generated codec module (`core/calls/libmlow.generated.mjs`). The repository did not contain corresponding build sources. The new checkout and Docker image exclude both, and no automatic download replaces them. An existing installation with both compatible local files can still use the worker interface. Both paths are ignored by Git and Docker. The worker executes code, so use only trusted local builds. A source-only install supports call events, rejection and links. It cannot carry live audio or video, answer voicemail or make AI calls.

Automatic updates default to off. The updater checks `origin/main`, respects tracked plugin edits during ordinary updates and uses fast-forward merges. The explicit force option can discard edits. Keep custom changes in version control.

## Verification scope

The automated tests run without a linked account and use synthetic credentials and SQLite. They cover method routing, listener cleanup, persistence, permissions, call rules and update checks. They do not exercise WhatsApp servers, PostgreSQL or external call media.
