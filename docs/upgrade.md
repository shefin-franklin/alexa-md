# Alexa MD 0.0.1

This release updates [Baileys to 7.4.0](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.4.0) and keeps the [Raganork-MD](https://github.com/souravkl11/raganork-md/tree/9de60fd1a5ffcdf1b1c27cd8870e09245634e9ba) plugin interface. See the [socket reference](baileys.md) for all 231 methods. Tests compare the SDK with an offline socket created by the pinned package.

## Upgrading

Alexa MD starts its own version sequence at `0.0.1`. Earlier `7.x` builds treat this as a lower version, so switch to the Alexa MD `main` branch or use its source archive for this upgrade.

1. Stop the previous process and back up its database and configuration. Keep the existing session names and database path. The session cleanup logic removes accounts no longer included in the configuration.
2. Use Node 24.15 or a later 24.x release, Yarn Classic and FFmpeg. Run `yarn install --frozen-lockfile`, then `npm run build`.
3. Start one bot process with `npm start`. Check the account status and test a private reply and a group command on your own account. Avoid running two copies against the same session.

The existing per-key database layout remains in use. Baileys owns transaction isolation. The bot waits for persistent key writes before acknowledging them and immediately flushes credential update events. The existing short-lived message secret cache stays in memory. Session data has no new encryption layer. The SDK does not change WhatsApp's built-in encryption.

## Optional features

Service and media commands now load by default. Existing deployments with explicit `ENABLE_PRIVATE_SERVICES=false` or `ENABLE_MEDIA_DOWNLOADS=false` keep those restrictions until the settings change. The checked-in JavaScript includes the readable service implementations. Some optional integrations use external providers and require separate credentials.

The default checkout and image contain no prebuilt call components. [Call engine setup](features.md#optional-call-engine) describes the separate installer and Docker build option. Both use the same pinned upstream version. Call links and rejection work without the engine.

Automatic updates default to off. The updater checks `origin/main`, respects tracked plugin edits during ordinary updates and uses fast-forward merges. The explicit force option can discard edits. Keep custom changes in version control.

## Verification scope

The automated tests run without a linked account and use synthetic credentials and SQLite. They cover method routing, listener cleanup, persistence, permissions, call rules and update checks. They do not exercise WhatsApp servers, PostgreSQL or external call media.
