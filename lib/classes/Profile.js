"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Profile extends Base {}

module.exports = expose(Profile, [
  "profilePictureUrl",
  "updateProfilePicture",
  "removeProfilePicture",
  "updateProfileStatus",
  "updateProfileName",
  "getUsername",
  "setUsername",
  "removeUsername",
  "checkUsernameAvailability",
  "setUsernameKey",
  "removeUsernameKey",
  "resolveUsername",
  "fetchUsernames",
  "learnUsernames",
  "applySyncedOwnUsername",
  "getKnownUsername",
]);
