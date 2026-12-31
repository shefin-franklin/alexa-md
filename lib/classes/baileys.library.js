"use strict";

const { loadBaileys } = require("../../core/helpers");
const { mediaDownloads, requireDownloads } = require("../../core/features");
const { checkContent, checkUpload } = require("./socket.methods");

let library;

async function load() {
  if (library) return library;
  const lib = await loadBaileys();
  if (mediaDownloads) return lib;
  if (library) return library;

  // Preserve the module namespace used by the connection and auth layers.
  const exports = { ...lib };
  for (const name of Object.keys(lib)) {
    if (name.startsWith("download") || name === "getHttpStream") {
      exports[name] = async () => requireDownloads();
    }
  }
  for (const name of ["getStream", "getRawMediaUploadData", "encryptedStream", "generateProfilePicture"]) {
    exports[name] = async (input, ...args) => {
      checkUpload(input);
      return lib[name](input, ...args);
    };
  }
  for (const name of ["generateWAMessage", "generateWAMessageContent", "prepareWAMessageMedia"]) {
    exports[name] = async (...args) => {
      checkContent(args[name === "generateWAMessage" ? 1 : 0]);
      return lib[name](...args);
    };
  }
  library = Object.freeze(exports);
  return library;
}

module.exports = { load };
