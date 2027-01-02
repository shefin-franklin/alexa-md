// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const config = require("../../../config");
const { callsFor } = require("../../calls/manager");
const { voicemailTakes } = require("./calls");
const audio = require("../../calls/audio");
const { ownerTarget, phoneLabel } = require("../../identity");
const { loadMedia, mediaRef } = require("../../db/models/media");

const { logger } = config;

const MAX_RECORD_SECONDS = 300;

const seconds = (raw, fallback, max) => {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback;
};

async function greetingPcm() {
  const ref = mediaRef(config.CALL_VOICEMAIL_GREETING || "");
  if (!ref) return null;
  const media = await loadMedia(ref);
  if (!media) throw new Error("Stored greeting is missing");
  return audio.toCallPcm(media.data);
}

async function callerNumber(bot, call) {
  const Lang = require("../../../plugins/utils/lang").getString("call");
  return (await phoneLabel(bot.sock, call.callerPn || call.peer)) || Lang.UNKNOWN_NUMBER;
}

function handleVoicemail(bot, call) {
  const Lang = require("../../../plugins/utils/lang").getString("call");
  const delay = seconds(config.CALL_VOICEMAIL_DELAY, 15, 50);
  const limit = seconds(config.CALL_VOICEMAIL_SECONDS, 60, MAX_RECORD_SECONDS) || 60;
  const recording = [];
  let recordingOn = false;
  let recorded = 0;
  let limitTimer = null;

  const greeting = greetingPcm().catch((err) => {
    logger.warn({ err: err?.message }, "voicemail greeting unavailable, using the beep only");
    return null;
  });

  let played = false;
  const playGreeting = async () => {
    if (played || call.ended) return;
    played = true;
    const pcm = await greeting;
    if (call.ended) return;
    if (pcm) call.play(pcm);
    call.play(audio.beep());
    call.once("played", () => {
      recordingOn = true;
      limitTimer = setTimeout(() => call.hangup(), limit * 1000);
      limitTimer.unref?.();
    });
  };
  call.once("ready", playGreeting);
  const answerTimer = setTimeout(() => {
    if (!bot.sock) return;
    if (call.ended || !voicemailTakes(call.from, call.callerPn)) return;
    call.answer();
    setTimeout(playGreeting, 3000).unref?.();
  }, delay * 1000);
  answerTimer.unref?.();

  call.on("audio", (pcm) => {
    if (!recordingOn || recorded > (limit + 5) * audio.SAMPLE_RATE * 2) return;
    recording.push(pcm);
    recorded += pcm.length;
  });

  call.once("end", async () => {
    clearTimeout(answerTimer);
    clearTimeout(limitTimer);
    if (!call.answered) return;
    const pcm = Buffer.concat(recording);
    const seconds = audio.pcmSeconds(pcm);
    if (seconds < 1) return;
    try {
      const owner = ownerTarget(bot.sock);
      const number = await callerNumber(bot, call);
      await bot.sock.sendMessage(owner, { text: Lang.VOICEMAIL_FROM.format(number, Math.round(seconds)) });
      const voice = await audio.pcmToVoiceNote(pcm);
      await bot.sock.sendMessage(owner, { audio: voice, mimetype: "audio/ogg; codecs=opus", ptt: true });
    } catch (err) {
      logger.warn({ err }, "failed to deliver voicemail");
    }
  });
}

function wireVoicemail(bot) {
  if (bot._voicemailWired) return;
  bot._voicemailWired = true;
  callsFor(bot).onIncoming(
    (call) => handleVoicemail(bot, call),
    voicemailTakes,
  );
}

module.exports = { wireVoicemail, handleVoicemail };
