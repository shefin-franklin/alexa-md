"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Privacy extends Base {}

module.exports = expose(Privacy, [
  "fetchPrivacySettings",
  "fetchBlocklist",
  "updateBlockStatus",
  "updateDisableLinkPreviewsPrivacy",
  "updateCallPrivacy",
  "updateMessagesPrivacy",
  "updateLastSeenPrivacy",
  "updateOnlinePrivacy",
  "updateProfilePicturePrivacy",
  "updateStatusPrivacy",
  "updateReadReceiptsPrivacy",
  "updateGroupsAddPrivacy",
  "updateDefaultDisappearingMode",
  "fetchPrivacyExceptions",
  "updatePrivacyExceptions",
  "fetchDefaultDisappearingMode",
  "fetchAccountDisclosures",
]);
