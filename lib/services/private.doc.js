// Alexa MD • service reference for lib/services/private.js (see LICENSE and NOTICE).
// Run "node lib/services/private.doc.js" for all entries or pass one function name.
// The reference never reads a key, connects to a provider or starts the bot.
"use strict";

const services = require("./private");

const reference = {
  serviceStatus: ["", "Configuration summary", "plugins/essential/services.js",
    "Inspect settings without contacting providers or displaying keys, URLs or session IDs."],
  fetchInitialSession: ["sessionId", "Baileys JSON file map", "lib/connection/auth.js",
    "Only after the database lookup. QR and phone pairing skip this endpoint. Concurrent imports share a request, then each receives an independent copy."],
  createAnnouncementFeed: ["{version, getSessionCount, onAnnouncement, onError}", "{refresh, close}", "lib/connection/manager.js",
    "Subscribe to optional server-sent notices for connected account owners. Close the feed during shutdown."],
  webpToMp4: ["inputPath, options", "MP4 Buffer", "lib/utils/mediaProcessors.js",
    "Decode sticker frames and encode locally with FFmpeg. Pass framerate to override the frame rate."],
};

if (require.main === module) {
  const name = process.argv[2];
  if (name && !Object.hasOwn(reference, name)) {
    console.error("Unknown service. Run node lib/services/private.doc.js to list the names.");
    process.exitCode = 1;
  } else {
    for (const key of name ? [name] : Object.keys(reference)) {
      const [args, result, caller, note] = reference[key];
      console.log(`${key}(${args}) → ${result}\n  ${caller}\n  ${note}\n`);
    }
  }
}

// Importing the documented entry point returns the same service functions.
// No duplicate module state, caches or connections.
module.exports = services;
