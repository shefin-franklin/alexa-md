"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Session extends Base {}

module.exports = expose(Session, [
  "issuePrivacyTokens",
  "assertSessions",
  "resetGroupSenderKeyMemory",
  "forgetGroupSenderKey",
  "createParticipantNodes",
  "uploadPreKeys",
  "uploadPreKeysToServerIfRequired",
  "digestKeyBundle",
  "rotateSignedPreKey",
  "requestPairingCode",
  "sendUnifiedSession",
]);
