"use strict";

const { UserError } = require("./pipeline/errors");

// Opt in at process startup. Credentials alone must never activate a paused feature.
const privateServices = process.env.ENABLE_PRIVATE_SERVICES === "true";
const mediaDownloads = process.env.ENABLE_MEDIA_DOWNLOADS === "true";

// The optional call engine requires separate local builds of both codecs.
const callMedia = ["voicecall.rgnk", "libmlow.generated.mjs"].every(file =>
  require("node:fs").existsSync(require("node:path").join(__dirname, "calls", file))
);

function paused(feature) {
  return Object.assign(new UserError(feature + " temporarily disabled."), { code: "FEATURE_DISABLED" });
}

function requireDownloads() {
  if (!mediaDownloads) throw paused("Media downloads are");
}

module.exports = { privateServices, mediaDownloads, callMedia, paused, requireDownloads };
