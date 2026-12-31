// Alexa MD service commands for the host account. See LICENSE and NOTICE.
"use strict";

const { Module } = require("../main");
const config = require("../config");
const { helpPrefix } = require("../core/plugins/registry");
const { hostOnly } = require("./utils/guards");
const priv = require("../core/private");

Module(
  {
    pattern: "services$",
    desc: "Show local service configuration without contacting providers",
    fromMe: true,
    use: "utility",
  },
  async (message) => {
    if (!(await hostOnly(message))) return;
    const status = priv.serviceStatus({ geminiKey: config.GEMINI_API_KEY });
    const lines = Object.entries(status).map(([name, state]) => `• ${name} — ${state}`);
    return message.sendReply(["*Alexa MD service settings*", ...lines].join("\n"));
  }
);

Module(
  {
    pattern: "speak(?:\\s+([\\s\\S]*))?$",
    desc: "Read text aloud with a Gemini voice",
    usage: ".speak {Kore} Hello",
    fromMe: true,
    use: "utility",
  },
  async (message, match) => {
    if (!(await hostOnly(message))) return;
    const input = (match[1] || "").trim();
    if (/^voices$/i.test(input)) {
      const voices = await priv.listVoices({ provider: "gemini" });
      return message.sendReply(voices.map(v => v.voice).join(", "));
    }
    const tag = input.match(/^\{([^}]+)\}\s*/);
    const text = input.slice(tag?.[0].length || 0).trim() || message.reply_message?.text;
    const prefix = helpPrefix();
    if (!text) return message.sendReply(`Try ${prefix}speak {Kore} Hello or ${prefix}speak voices`);
    const apiKey = process.env.GEMINI_TTS_KEY || config.GEMINI_API_KEY;
    if (!apiKey) return message.sendReply(`Gemini speech needs an API key. Use ${prefix}tts for basic speech.`);
    let audio;
    try {
      audio = await priv.aiTTS(text, { apiKey, voice: tag?.[1] });
    } catch (err) {
      return message.sendReply(err.badInput
        ? `Check the text and voice. Use ${prefix}speak voices to list voices.`
        : "Gemini speech failed. Check the model and API settings.");
    }
    return message.sendMessage(audio, "audio", { quoted: message.data, mimetype: "audio/mpeg", ptt: true });
  }
);
