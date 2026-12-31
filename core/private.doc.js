// Alexa MD • service reference for core/private.js (see LICENSE and NOTICE).
// Run "node core/private.doc.js" for all entries or pass one function name.
// The reference never reads a key, connects to a provider or starts the bot.
"use strict";

const services = require("./private");

const reference = {
  serviceStatus: ["{geminiKey} = {}", "Configuration summary", "plugins/services.js",
    "Inspect settings without contacting providers or displaying keys, URLs or session IDs."],
  fetchInitialSession: ["sessionId", "Baileys JSON file map", "core/auth.js",
    "Only after the database lookup. QR and phone pairing skip this endpoint. Concurrent imports share a request, then each receives an independent copy."],
  createAnnouncementFeed: ["{version, getSessionCount, onAnnouncement, onError}", "{refresh, close}", "core/session/manager.js",
    "Subscribe to optional server-sent notices for connected account owners. Close the feed during shutdown."],
  geminiLive: ["{apiKey, instruction, voiceName, tools, signal}, handlers", "Promise of {sendText, sendAudio, close}", "core/session/features/call-screen.js",
    "Open a live audio session with Google. Send 16 kHz mono PCM and receive 24 kHz PCM plus transcript and tool events."],
  listVoices: ["{provider} = {}", "Array of {locale, voice, gender}", "plugins/converters.js",
    "List Google languages or Azure voices. Pass provider 'gemini' for the multilingual Gemini voices."],
  tts: ["text, options", "MP3 Buffer", "plugins/converters.js",
    "Synthesize speech for text commands and voicemail. Options include lang, gender, speed and voice."],
  aiTTS: ["text, options", "MP3 Buffer", "plugins/services.js",
    "Generate Gemini speech with apiKey or GEMINI_TTS_KEY, voice and speed. Uses ordinary tts when no key is supplied."],
  identifyMusic: ["sample", "Track metadata or null", "plugins/media.js",
    "Submit the supplied audio sample to the configured ACRCloud account for recognition."],
  webpToMp4: ["inputPath, options", "MP4 Buffer", "plugins/utils/mediaProcessors.js",
    "Decode sticker frames and encode locally with FFmpeg. Pass framerate to override the frame rate."],
  apiCall: ["operation, params", "Resolver JSON", "plugins/utils/misc.js",
    "Send the selected operation to MEDIA_API_URL. This endpoint is separate from account import."],
  instagram: ["url", "Array of media URLs", "plugins/social.js",
    "Resolve public post and story metadata. An optional oEmbed fallback can return a post preview."],
  instagramStory: ["userOrUrl", "Array of media URLs", "plugins/social.js",
    "Resolve a username, @handle or a specific public Instagram story URL."],
  instagramAudio: ["url", "{url}", "plugins/social.js",
    "Look for an audio URL in public Instagram metadata."],
  igStalk: ["username", "Profile fields", "plugins/social.js",
    "Read public profile information when available. Counts and privacy labels are estimates."],
  facebook: ["url", "{url}", "plugins/social.js",
    "Look for public HD, standard and preview video links in that order."],
  tiktok: ["url", "{url}", "plugins/autodl.js",
    "Try public video metadata. TikWM receives the link only when TIKTOK_RESOLVER=tikwm and no custom resolver is configured."],
  pinterestDl: ["url", "{status, result}", "plugins/utils/misc.js",
    "Return a direct URL for a public video or image."],
  pinterestSearch: ["query, limit", "{status, result: URL[]}", "plugins/social.js",
    "Limit image search results to the Pinterest CDN."],
  spotifyTrack: ["url", "{title, artist, thumbnail}", "plugins/youtube.js",
    "Look up public track metadata."],
};

if (require.main === module) {
  const name = process.argv[2];
  if (name && !Object.hasOwn(reference, name)) {
    console.error("Unknown service. Run node core/private.doc.js to list the names.");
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
