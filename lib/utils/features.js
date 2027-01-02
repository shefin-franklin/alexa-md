"use strict";

const { UserError } = require("../handlers/errors");

// Bundled commands are available on a fresh install. An explicit setting
// still needs to be true, so a typo never reactivates a disabled feature.
const enabled = value => value === undefined || value === "true";
const privateServices = enabled(process.env.ENABLE_PRIVATE_SERVICES);
const mediaDownloads = enabled(process.env.ENABLE_MEDIA_DOWNLOADS);

// Both files must be present before the optional call worker can run.
const callMedia = ["voicecall.rgnk", "libmlow.generated.mjs"].every(file =>
  require("node:fs").existsSync(require("node:path").join(__dirname, "../connection/calls", file))
);

function paused(feature) {
  return Object.assign(new UserError(feature + " temporarily disabled."), { code: "FEATURE_DISABLED" });
}

function requireDownloads() {
  if (!mediaDownloads) throw paused("Media downloads are");
}

module.exports = { privateServices, mediaDownloads, callMedia, paused, requireDownloads };
