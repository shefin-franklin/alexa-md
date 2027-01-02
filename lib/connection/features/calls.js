// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const config = require("../../../config");
const { logger } = config;

const callerNumbers = (from, callerPn) =>
  [from, callerPn].filter(Boolean).map((jid) => jid.split("@")[0].split(":")[0]);

function isAllowedCaller(from, callerPn) {
  const allowedCallers = config.ALLOWED_CALLS
    ? config.ALLOWED_CALLS.split(",").map((num) => num.trim().replace(/^\+/, "")).filter(Boolean)
    : [];
  const numbers = callerNumbers(from, callerPn);
  return allowedCallers.some((allowed) => numbers.includes(allowed));
}

const willReject = (from, callerPn) => config.REJECT_CALLS === true && !isAllowedCaller(from, callerPn);

// "number/lid@lid" entries, an offer may carry only the lid
const voicemailExcluded = () =>
  String(config.CALL_VOICEMAIL_EXCLUDED || "")
    .split(",")
    .map((entry) => entry.split("/").map((id) => id.trim().replace(/^\+/, "")).filter(Boolean))
    .filter((ids) => ids.length);

function isVoicemailExcluded(from, callerPn) {
  const numbers = callerNumbers(from, callerPn);
  return voicemailExcluded().some((ids) => callerNumbers(...ids).some((id) => numbers.includes(id)));
}

const voicemailTakes = (from, callerPn) =>
  config.CALL_VOICEMAIL === true && !willReject(from, callerPn) && !isVoicemailExcluded(from, callerPn);

async function handleCall(bot, callUpdate) {
  if (config.REJECT_CALLS !== true) return;
  const socket = bot.sock;
  for (const call of callUpdate || []) {
    if (call?.status !== "offer" || call.offline || !call.id || !call.from) continue;
    if (isAllowedCaller(call.from, call.callerPn)) continue;
    try {
      await socket.rejectCall(call.id, call.from);
    } catch (error) {
      logger.warn({ session: bot.sessionId, err: error.message }, "Failed to reject call");
      continue;
    }
    const text = config.CALL_REJECT_MESSAGE?.trim();
    if (text) {
      try {
        await socket.sendMessage(call.from, { text });
      } catch (error) {
        logger.warn({ session: bot.sessionId, err: error.message }, "Failed to send rejection message");
      }
    }
  }
}

module.exports = { handleCall, isAllowedCaller, willReject, voicemailExcluded, voicemailTakes };
