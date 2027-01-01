"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Newsletter extends Base {}

module.exports = expose(Newsletter, [
  "newsletterCreate",
  "newsletterUpdate",
  "newsletterSubscribers",
  "newsletterMetadata",
  "newsletterFollow",
  "newsletterUnfollow",
  "newsletterMute",
  "newsletterUnmute",
  "newsletterUpdateName",
  "newsletterUpdateDescription",
  "newsletterUpdatePicture",
  "newsletterRemovePicture",
  "newsletterReactMessage",
  "newsletterFetchMessages",
  "newsletterAdminCount",
  "newsletterChangeOwner",
  "newsletterDemote",
  "newsletterDelete",
  "subscribeNewsletterUpdates",
  "newsletterAdminCapabilities",
]);
