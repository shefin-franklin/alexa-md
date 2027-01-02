// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

// Alexa MD replacement for the generated Raganork-MD service layer.
// Based on the public call sites. See LICENSE, NOTICE and services.md.
"use strict";

const axios = require("axios");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { isIP } = require("node:net");
const { EventSource } = require("eventsource");
const { maleVoices, femaleVoices, pickVoice } = require("./calls/voices");
const exec = promisify(execFile);

function endpoint(value, name) {
  if (!value) throw new Error(`${name} is not configured`);
  let url;
  try { url = new URL(value); }
  catch { throw new Error(`Invalid ${name}`); }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`${name} requires HTTPS without embedded credentials`);
  }
  return url;
}

// Do not propagate request objects, URLs, credentials or provider error bodies to chat logs.
async function request(url, options = {}, includeHeaders = false) {
  try {
    const response = await axios.request({
      url: String(url), timeout: 20000, signal: AbortSignal.timeout(30000),
      maxContentLength: 8 * 1024 * 1024, maxRedirects: 0,
      ...options,
    });
    return includeHeaders ? response : response.data;
  } catch (error) {
    const status = error.response?.status;
    throw new Error(status ? `Service returned HTTP ${status}` : "Service request failed");
  }
}

const bearer = (token) => token ? { Authorization: `Bearer ${token}` } : {};

// Safe for owner chat. Never include a provider URL, credential or session ID.
function serviceStatus({ geminiKey = process.env.GEMINI_API_KEY } = {}) {
  const env = process.env;
  function configuredUrl(name, fallback) {
    if (!env[name]) return fallback;
    try { endpoint(env[name], name); return "configured"; }
    catch { return "invalid HTTPS endpoint"; }
  }
  const recognition = [env.ACR_ACCESS_KEY, env.ACR_ACCESS_SECRET].filter(Boolean).length;
  return {
    "Session import": configuredUrl("SESSION_IMPORT_URL", "off"),
    Announcements: configuredUrl("ANNOUNCEMENT_URL", "off"),
    "Call media": features.callMedia ? "installed" : "not installed (call links only)",
    "Media downloads": features.mediaDownloads ? "enabled" : "off",
    "Gemini Live": geminiKey ? "key set" : "key missing",
    "Gemini speech": env.GEMINI_TTS_KEY || geminiKey ? "key set" : "key missing",
    "Basic speech": !env.SPEECH_KEY ? "Google" :
      /^[a-z0-9-]+$/.test(env.SPEECH_REGION || "") ? "Azure" : "check SPEECH_REGION",
    "Music recognition": ["off", "incomplete credentials", "credentials set"][recognition],
    "Media resolver": configuredUrl("MEDIA_API_URL", "public metadata"),
    "Sticker conversion": "local FFmpeg",
  };
}

// Called only on initial import, after the local database lookup. Never send
// a session identifier to the social-media service or to a default host.
const pendingImports = new Map();

async function fetchInitialSession(sessionId) {
  if (typeof sessionId !== "string" || !sessionId.trim()) throw new Error("Missing session identifier");
  if (sessionId.length > 512 || /[\x00-\x1f\x7f]/.test(sessionId)) throw new Error("Invalid session identifier");
  // Share one backend read during concurrent startup. Do not retain credentials
  // or a failed promise after the request finishes.
  if (!pendingImports.has(sessionId)) {
    const pending = importSessionFiles(sessionId).finally(() => pendingImports.delete(sessionId));
    pendingImports.set(sessionId, pending);
  }
  return structuredClone(await pendingImports.get(sessionId));
}

async function importSessionFiles(sessionId) {
  const url = endpoint(process.env.SESSION_IMPORT_URL, "SESSION_IMPORT_URL");
  const files = await request(url, {
    method: "POST", data: { sessionId }, headers: bearer(process.env.SESSION_IMPORT_TOKEN),
  });
  if (!files?.["creds.json"] || Array.isArray(files)) throw new Error("Invalid session file map");
  const clean = Object.create(null);
  for (const [name, value] of Object.entries(files)) {
    if (!/^[^/\\\x00-\x1f]+\.json$/.test(name)) continue;
    if (["__proto__.json", "constructor.json", "prototype.json"].includes(name)) {
      throw new Error("Invalid session key name");
    }
    let parsed;
    try { parsed = typeof value === "string" ? JSON.parse(value) : value; }
    catch { throw new Error("Invalid session JSON"); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
        (name === "creds.json" && Object.keys(parsed).length === 0)) {
      throw new Error("Invalid session record");
    }
    clean[name] = value;
  }
  return clean;
}

// One SSE connection per manager. Refresh when the URL or connected count changes.
function createAnnouncementFeed({ version, getSessionCount, onAnnouncement, onError = () => {} }) {
  let source, count, address, closed = false;
  function disconnect() {
    source?.close();
    source = undefined;
  }
  function refresh() {
    if (closed) return;
    const configured = process.env.ANNOUNCEMENT_URL;
    if (!configured) return disconnect();
    const next = getSessionCount();
    if (source && address === configured && count === next && source.readyState !== EventSource.CLOSED) return;
    disconnect();
    address = configured;
    count = next;
    if (!count) return;
    try {
      const url = endpoint(address, "ANNOUNCEMENT_URL");
      url.searchParams.set("version", version);
      url.searchParams.set("sessions", String(count));
      const feed = new EventSource(url.href, {
        fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
      });
      source = feed;
      feed.onerror = () => {
        if (feed === source) onError(new Error("Announcement stream unavailable"));
      };
      const receive = async (event) => {
        if (feed !== source) return;
        try {
          const { text, id } = JSON.parse(event.data);
          if (typeof text !== "string" || !text.trim() || text.length > 4096) {
            throw new Error("Invalid announcement");
          }
          const key = id ?? event.lastEventId;
          if (key != null && !(typeof key === "string" && key.length <= 256) && !Number.isSafeInteger(key)) {
            throw new Error("Invalid announcement ID");
          }
          await onAnnouncement(text, key);
        } catch (error) { onError(error); }
      };
      feed.onmessage = receive;
      feed.addEventListener("announcement", receive);
    } catch (error) { onError(error); }
  }
  refresh();
  return { refresh, close() { closed = true; disconnect(); } };
}

// Audio arrives from WhatsApp at 16 kHz. The call screen downsamples 24 kHz replies.
async function geminiLive({ apiKey, instruction, voiceName, tools = [], signal }, handlers = {}) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is required for live calls");
  if (signal?.aborted) throw new Error("Gemini call cancelled");
  const model = process.env.GEMINI_LIVE_MODEL || "gemini-2.5-flash-native-audio-preview-12-2025";
  const url = new URL("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent");
  url.searchParams.set("key", apiKey);
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    let ready = false, closed = false;
    const timer = setTimeout(() => finish("Gemini setup timed out"), 15000);
    const cancel = () => finish(ready ? undefined : "Gemini call cancelled");
    signal?.addEventListener("abort", cancel, { once: true });
    function finish(reason) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      socket.close();
      if (!ready) reject(new Error(reason));
      else if (reason) handlers.close?.(reason);
    }
    function send(payload) {
      if (closed || socket.readyState !== WebSocket.OPEN) return;
      if (socket.bufferedAmount > 1024 * 1024) return finish("Gemini connection stalled");
      socket.send(JSON.stringify(payload));
    }
    const session = {
      sendText(text) { send({ realtimeInput: { text } }); },
      sendAudio(pcm) {
        send({ realtimeInput: { audio: {
          mimeType: "audio/pcm;rate=16000", data: Buffer.from(pcm).toString("base64"),
        } } });
      },
      close() { finish(); },
    };
    socket.onopen = () => send({ setup: {
      model: model.startsWith("models/") ? model : "models/" + model,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName || "Aoede" } } },
      },
      systemInstruction: { parts: [{ text: instruction || "" }] },
      tools: tools.length ? [{ functionDeclarations: tools }] : [],
      inputAudioTranscription: {}, outputAudioTranscription: {},
    } });
    socket.onerror = () => finish("Gemini connection failed");
    socket.onclose = (event) => finish(`Gemini disconnected (${event.code})`);
    socket.onmessage = ({ data }) => {
      if (closed) return;
      try {
        const msg = JSON.parse(typeof data === "string" ? data : Buffer.from(data).toString());
        if (msg.error) return finish("Gemini rejected the request");
        if (msg.setupComplete) {
          clearTimeout(timer);
          ready = true;
          resolve(session);
        }
        if (!ready) return;
        const content = msg.serverContent || {};
        if (content.interrupted) handlers.interrupted?.();
        if (content.inputTranscription?.text) handlers.heard?.(content.inputTranscription.text);
        if (content.outputTranscription?.text) handlers.said?.(content.outputTranscription.text);
        const parts = content.interrupted ? [] : content.modelTurn?.parts || [];
        for (const { inlineData } of parts) {
          if (inlineData?.mimeType?.startsWith("audio/pcm") && inlineData.data) {
            handlers.audio?.(Buffer.from(inlineData.data, "base64"));
          }
        }
        if (content.generationComplete) handlers.generated?.();
        for (const { name, args, id } of msg.toolCall?.functionCalls || []) {
          if (!tools.some((tool) => tool.name === name)) continue;
          handlers.tool?.(name, args || {});
          send({ toolResponse: { functionResponses: [{ id, name, response: { received: true } }] } });
        }
        if (content.turnComplete) handlers.turn?.();
      } catch { finish("Failed to process Gemini event"); }
    };
  });
}

// Azure Speech supports the plugin's named voices and genders. Basic speech
// uses the same Google TTS provider already used by converters and voicemail.
function speechUrl(path) {
  const region = process.env.SPEECH_REGION;
  if (!/^[a-z0-9-]+$/.test(region || "")) throw new Error("Invalid SPEECH_REGION");
  return `https://${region}.tts.speech.microsoft.com/cognitiveservices/${path}`;
}

// Share the catalog across concurrent commands, never the text or generated audio.
let catalog;
async function listVoices({ provider } = {}) {
  if (provider === "gemini") {
    return [...femaleVoices, ...maleVoices].map(voice => ({
      locale: "mul", voice, gender: femaleVoices.includes(voice) ? "Female" : "Male",
    }));
  }
  if (!process.env.SPEECH_KEY) {
    return ["en-US", "ml-IN", "hi-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN", "pa-IN", "es-ES", "fr-FR",
      "pt-BR", "id-ID", "tr-TR", "zh-CN", "ar-SA", "de-DE", "ja-JP"].map((locale) => ({
      locale, voice: locale + "-Google" + locale.split("-")[0].toUpperCase(), gender: "Unspecified",
    }));
  }
  const url = speechUrl("voices/list");
  if (catalog?.url !== url || Date.now() >= catalog.expires) {
    const pending = request(url, {
      headers: { "Ocp-Apim-Subscription-Key": process.env.SPEECH_KEY },
    }).then(voices => {
      if (!Array.isArray(voices)) throw new Error("Invalid speech catalog");
      const entries = voices.filter(v => v && typeof v.Locale === "string" &&
        typeof v.ShortName === "string" && typeof v.Gender === "string");
      if (!entries.length) throw new Error("Empty speech catalog");
      return entries.map(v => ({ locale: v.Locale, voice: v.ShortName, gender: v.Gender }));
    });
    catalog = { url, expires: Date.now() + 3600000, pending };
    pending.catch(() => { if (catalog?.pending === pending) catalog = undefined; });
  }
  return structuredClone(await catalog.pending);
}

function badInput() {
  return Object.assign(new Error("Unsupported voice or speech input"), { badInput: true });
}

const xml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const scripts = [
  [/\p{Script=Malayalam}/u, "ml"], [/\p{Script=Devanagari}/u, "hi"],
  [/\p{Script=Tamil}/u, "ta"], [/\p{Script=Telugu}/u, "te"], [/\p{Script=Kannada}/u, "kn"],
  [/\p{Script=Bengali}/u, "bn"], [/\p{Script=Gujarati}/u, "gu"], [/\p{Script=Gurmukhi}/u, "pa"],
  [/\p{Script=Arabic}/u, "ar"], [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, "ja"],
  [/\p{Script=Han}/u, "zh"],
];

function validateSpeech(text, speed) {
  if (typeof text !== "string" || !text.trim() || text.length > 5000 ||
      !Number.isFinite(speed) || speed < 0.5 || speed > 2) throw badInput();
}

async function encodeSpeech(audio, inputArgs, speed) {
  const child = exec(process.env.FFMPEG_PATH || "ffmpeg", [
    "-v", "error", ...inputArgs, "-i", "pipe:0", "-af", `atempo=${speed}`, "-f", "mp3", "pipe:1",
  ], { encoding: "buffer", timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
  child.child.stdin.on("error", () => {}); // exec reports encoder failure
  child.child.stdin.end(audio);
  return (await child).stdout;
}

// Keep keyless callers on ordinary speech. Gemini requires an explicit key.
async function aiTTS(text, options = {}) {
  if (typeof options === "string") options = { lang: options };
  const { apiKey = process.env.GEMINI_TTS_KEY, speed = 1 } = options;
  if (!apiKey) return tts(text, options);
  validateSpeech(text, speed);
  const voiceName = pickVoice(options.voice || process.env.GEMINI_TTS_VOICE || "Kore");
  if (!voiceName) throw badInput();
  const model = process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";
  if (!/^[a-z0-9._-]+$/i.test(model)) throw new Error("Invalid GEMINI_TTS_MODEL");
  const response = await request(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": apiKey },
    data: {
      contents: [{ parts: [{ text: "Read the following text aloud verbatim in its original language:\n" + text }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
      },
    },
  });
  const parts = response?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) throw new Error("Gemini returned no speech");
  const chunks = [];
  for (const part of parts) {
    const audio = part.inlineData;
    if (!audio) continue;
    if (!/^audio\/(L16|pcm)\b/i.test(audio.mimeType) || !/;\s*rate=24000(?:;|$)/i.test(audio.mimeType) ||
        typeof audio.data !== "string") throw new Error("Unsupported Gemini speech format");
    chunks.push(Buffer.from(audio.data, "base64"));
  }
  const pcm = Buffer.concat(chunks);
  if (!pcm.length || pcm.length % 2) throw new Error("Invalid Gemini speech data");
  return encodeSpeech(pcm, ["-f", "s16le", "-ar", "24000", "-ac", "1"], speed);
}

async function tts(text, options = {}) {
  if (typeof options === "string") options = { lang: options };
  const { voice, gender, speed = 1 } = options;
  validateSpeech(text, speed);
  const lang = options.lang || scripts.find(([re]) => re.test(text))?.[1] || "en";
  if (typeof lang !== "string" || !/^[a-z]{2,3}(-[\w]+)*$/i.test(lang)) throw badInput();
  if (process.env.SPEECH_KEY) {
    const voices = await listVoices();
    const selected = voice ? voices.find(v => v.voice === voice) : voices.find(v =>
      (v.locale === lang || v.locale.startsWith(lang + "-")) &&
      (!gender || v.gender.toLowerCase() === gender.toLowerCase()));
    if (!selected || !/^[\w-]+$/.test(selected.voice) || !/^[\w-]+$/.test(selected.locale)) throw badInput();
    const data = await request(speechUrl("v1"), {
      method: "POST", responseType: "arraybuffer",
      headers: {
        "Ocp-Apim-Subscription-Key": process.env.SPEECH_KEY,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
      },
      data: `<speak version="1.0" xml:lang="${selected.locale}"><voice name="${selected.voice}"><prosody rate="${speed}">${xml(text)}</prosody></voice></speak>`,
    });
    return Buffer.from(data);
  }

  if (voice && !(await listVoices()).some(v => v.voice === voice)) throw badInput();
  const language = (voice || lang).split("-")[0];
  const parts = require("google-tts-api").getAllAudioUrls(text, { lang: language, splitPunct: "\n" });
  const chunks = [];
  for (const { url } of parts) {
    chunks.push(Buffer.from(await request(url, { responseType: "arraybuffer" })));
  }
  const mp3 = Buffer.concat(chunks);
  if (speed === 1) return mp3;
  return encodeSpeech(mp3, ["-f", "mp3"], speed);
}

async function identifyMusic(sample) {
  const { ACR_HOST: host, ACR_ACCESS_KEY: access_key, ACR_ACCESS_SECRET: access_secret } = process.env;
  if (!access_key || !access_secret) throw new Error("ACRCloud credentials are missing");
  if (host && !/^[a-z0-9-]+\.acrcloud\.com$/i.test(host)) throw new Error("Invalid ACR_HOST");
  const ACRCloud = require("acrcloud");
  if (!Buffer.isBuffer(sample) || !sample.length) throw new Error("Expected an audio sample");
  let result;
  try {
    result = await new ACRCloud({ host, access_key, access_secret }).identify(sample);
  } catch {
    throw new Error("Music identification failed");
  }
  if (result?.status?.code === 1001) return null;
  if (result?.status?.code !== 0) throw new Error("Music identification failed");
  return result.metadata?.music?.[0] ?? null;
}

// Frame compositing adapted from the original mediaProcessors.js. Older
// FFmpeg builds cannot decode animated WebP directly, so feed raw RGBA.
function compositeFrame(canvas, width, rgba, fr) {
  const x0 = fr.x * 2, y0 = fr.y * 2;
  for (let y = 0; y < fr.height; y++) {
    for (let x = 0; x < fr.width; x++) {
      const s = (y * fr.width + x) * 4, d = ((y0 + y) * width + x0 + x) * 4;
      const a = rgba[s + 3];
      if (!fr.blend || a === 255) {
        canvas[d] = rgba[s]; canvas[d + 1] = rgba[s + 1]; canvas[d + 2] = rgba[s + 2]; canvas[d + 3] = a;
      } else if (a) {
        const k = a / 255;
        for (let c = 0; c < 3; c++) canvas[d + c] = rgba[s + c] * k + canvas[d + c] * (1 - k);
        canvas[d + 3] = a + canvas[d + 3] * (1 - k);
      }
    }
  }
}

function clearRect(canvas, width, fr) {
  const x0 = fr.x * 2, y0 = fr.y * 2;
  for (let y = 0; y < fr.height; y++) canvas.fill(0, ((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + fr.width) * 4);
}

function webpFrameRate(frames) {
  const shortest = frames.reduce((ms, frame) => Math.min(ms, frame.delay || 100), Infinity);
  return Math.min(30, Math.max(1, Math.ceil(1000 / shortest)));
}

async function* stickerFrames(image, fps) {
  if (!image.hasAnim) {
    const still = Buffer.from(await image.getImageData());
    for (let i = 0; i < fps; i++) yield still;
    return;
  }
  const canvas = Buffer.alloc(image.width * image.height * 4);
  let elapsed = 0, emitted = 0;
  for (const [i, frame] of image.frames.entries()) {
    if (frame.x * 2 + frame.width > image.width || frame.y * 2 + frame.height > image.height) {
      throw new Error("Invalid WebP frame bounds");
    }
    compositeFrame(canvas, image.width, await image.getFrameData(i), frame);
    // Round the timeline, not every frame. Even skipped frames affect later blends.
    elapsed += frame.delay || 100;
    const target = Math.max(1, Math.round(elapsed * fps / 1000));
    if (target > emitted) {
      const snapshot = Buffer.from(canvas);
      for (; emitted < target; emitted++) yield snapshot;
    }
    if (frame.dispose) clearRect(canvas, image.width, frame);
  }
}

async function webpToMp4(inputPath, options = {}) {
  const { Image } = require("node-webpmux");
  const { pipeline } = require("node:stream/promises");
  const image = new Image();
  await Image.initLib();
  await image.load(inputPath);
  if (image.width * image.height > 4096 * 4096) throw new Error("WebP dimensions too large");
  if (image.hasAnim && (!image.frames.length || image.frames.length > 3600 ||
      image.frames.reduce((ms, frame) => ms + (frame.delay || 100), 0) > 120000)) {
    throw new Error("Unsupported sticker duration or frame count");
  }
  const fallback = image.hasAnim ? webpFrameRate(image.frames) : 25;
  const fps = Math.min(60, Math.max(1, Math.round(Number(options.framerate) || fallback)));
  const encoder = exec(process.env.FFMPEG_PATH || "ffmpeg", [
    "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${image.width}x${image.height}`,
    "-r", String(fps), "-i", "pipe:0", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
    "-an", "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p",
    "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1",
  ], { encoding: "buffer", timeout: 30000, maxBuffer: 32 * 1024 * 1024 });
  const [{ stdout }] = await Promise.all([
    encoder, pipeline(stickerFrames(image, fps), encoder.child.stdin),
  ]);
  return stdout;
}

// Optional operator-controlled resolver. Callers select an operation, never
// the server receiving the bearer token. Session imports use separate settings.
async function apiCall(operation, params = {}) {
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(operation)) throw new Error("Invalid service operation");
  return request(endpoint(process.env.MEDIA_API_URL, "MEDIA_API_URL"), {
    method: "POST", headers: bearer(process.env.MEDIA_API_TOKEN), data: { operation, params },
  });
}

function hostMatches(url, domains) {
  return domains.some((d) => url.hostname === d || url.hostname.endsWith("." + d));
}

function pageUrl(value, domains) {
  const url = endpoint(value, "Media URL");
  if (url.port || !hostMatches(url, domains)) throw new Error("Unsupported media host");
  return url;
}

// A trusted custom service may use its own CDN. Reject malformed responses,
// embedded credentials, local names and address literals before delivery.
function resolverLink(value) {
  if (typeof value !== "string") throw new Error("Invalid resolver link");
  const url = endpoint(value, "Resolver link");
  const host = url.hostname.replace(/\.$/, "");
  if (url.port || isIP(host) || !host.includes(".") || /\.(localhost|internal|local|home\.arpa)$/i.test(host)) {
    throw new Error("Unsupported resolver host");
  }
  return url.href;
}

function mediaList(values, limit = 20) {
  if (!Array.isArray(values)) throw new Error("Expected a media list");
  return [...new Set(values.map(resolverLink))].slice(0, limit);
}

// Read public metadata only. Every redirect must stay on the same platform.
// Resolver and session API requests use the stricter no-redirect request default.
async function metadata(value, domains) {
  let page = pageUrl(value, domains);
  const signal = AbortSignal.timeout(20000);
  for (let hop = 0; hop <= 4; hop++) {
    const response = await request(page, {
      responseType: "text", headers: { Accept: "text/html" }, signal,
      validateStatus: status => (status >= 200 && status < 300) || [301, 302, 303, 307, 308].includes(status),
    }, true);
    if (response.status >= 300) {
      if (!response.headers.location) throw new Error("Missing redirect destination");
      page = pageUrl(new URL(response.headers.location, page), domains);
      continue;
    }

    const html = response.data;
    const $ = require("cheerio").load(html);
    return (key, all = false) => {
      if (key === "playable_url_quality_hd" || key === "playable_url") {
        // Facebook sometimes embeds the public CDN URL as a JSON string.
        const field = new RegExp('"' + key + '"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")');
        const match = field.exec(html);
        if (match) return JSON.parse(match[1]);
      }
      const tag = key.startsWith("twitter:") ? key : "og:" + key;
      const tags = $(`meta[property="${tag}"],meta[name="${tag}"]`);
      return all ? tags.map((_, el) => $(el).attr("content")).get() : tags.first().attr("content");
    };
  }
  throw new Error("Too many media redirects");
}

function publicMedia(value, domains) {
  if (!value) return null;
  try { return pageUrl(value, domains).href; }
  catch { return null; }
}

async function social(operation, url, sites, cdns, types) {
  const page = pageUrl(url, sites);
  if (process.env.MEDIA_API_URL) {
    const result = await apiCall(operation, { url: page.href });
    return { url: resolverLink(result?.url) };
  }
  const meta = await metadata(page, sites);
  for (const type of types) {
    const link = publicMedia(meta(type), cdns);
    if (link) return { url: link };
  }
  throw new Error(`No public ${operation} media. Configure MEDIA_API_URL for a custom resolver.`);
}

const instagramHosts = ["instagram.com", "instagr.am"];
const instagramCdn = ["cdninstagram.com", "fbcdn.net"];
const videoFields = ["video:secure_url", "video:url", "video", "twitter:player:stream"];

async function instagram(url) {
  const page = pageUrl(url, instagramHosts);
  if (process.env.MEDIA_API_URL) return mediaList(await apiCall("instagram", { url: page.href }));
  try {
    const meta = await metadata(page, instagramHosts);
    // Prefer videos over their poster images. Keep repeated carousel tags in order.
    for (const field of [...videoFields, "image:secure_url", "image:url", "image", "twitter:image"]) {
      const links = meta(field, true).map(value => publicMedia(value, instagramCdn)).filter(Boolean);
      if (links.length) return mediaList(links);
    }
    throw new Error("No public Instagram media available");
  } catch (error) {
    // opt-in previews are never passed off as full reels or stories
    if (process.env.INSTAGRAM_PREVIEWS !== "true" || !page.pathname.startsWith("/p/")) throw error;
    const preview = await request("https://www.instagram.com/api/v1/oembed", {
      params: { url: page.href }, timeout: 10000,
    });
    const link = publicMedia(preview?.thumbnail_url, instagramCdn);
    if (!link) throw error;
    return [link];
  }
}

const instagramAudio = (url) => social("instagramAudio", url, instagramHosts, instagramCdn,
  ["audio:secure_url", "audio:url", "audio"]);
const facebook = (url) => social("facebook", url, ["facebook.com", "fb.watch"], ["fbcdn.net"],
  ["playable_url_quality_hd", "playable_url", ...videoFields]);

async function tiktok(url) {
  const hosts = ["tiktok.com"];
  const cdns = ["tiktokcdn.com", "tiktokv.com"];
  const page = pageUrl(url, hosts);
  try {
    return await social("tiktok", page, hosts, cdns, videoFields);
  } catch (error) {
    // Never send a user's link to a third party without explicit configuration.
    if (process.env.MEDIA_API_URL || process.env.TIKTOK_RESOLVER !== "tikwm") throw error;
    const result = await request("https://www.tikwm.com/api/", {
      params: { url: page.href, hd: 1 },
    });
    const data = result?.data;
    for (const value of [data?.hdplay, data?.play, data?.wmplay]) {
      const link = publicMedia(value, [...cdns, "tikwm.com"]);
      if (link) return { url: link };
    }
    throw error;
  }
}

function instagramUser(input) {
  const name = decodeURIComponent(input.trim()).replace(/^@/, "");
  if (!/^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{1,30}$/i.test(name)) throw new Error("Invalid username");
  return name;
}

async function instagramStory(input) {
  if (/^https?:/i.test(input)) {
    const page = pageUrl(input, instagramHosts);
    if (!/^\/stories\/[^/]+(?:\/\d+)?\/?$/.test(page.pathname)) throw new Error("Expected an Instagram story");
    // Preserve the specific story ID and the existing resolver URL contract.
    return instagram(page.href);
  }
  const user = instagramUser(input);
  if (process.env.MEDIA_API_URL) return mediaList(await apiCall("instagramStory", { user }));
  return instagram(`https://www.instagram.com/stories/${user}/`);
}

async function igStalk(username) {
  const name = instagramUser(username);
  if (process.env.MEDIA_API_URL) {
    const profile = await apiCall("igStalk", { username: name });
    return { ...profile, profile_pic: resolverLink(profile?.profile_pic) };
  }
  const meta = await metadata(`https://www.instagram.com/${name}/`, instagramHosts);
  const description = meta("description") || "";
  const counts = description.match(/^([\d.,KM]+) Followers, ([\d.,KM]+) Following, ([\d.,KM]+) Posts/i);
  if (!counts || !meta("image")) throw new Error("Profile metadata unavailable");
  return {
    profile_pic: pageUrl(meta("image"), instagramCdn).href,
    full_name: meta("title")?.split(" (@")[0] || name,
    followers: counts[1], following: counts[2], posts: counts[3],
    bio: description.match(/"([^"]+)"$/)?.[1] || "",
    is_private: /this account is private/i.test(description),
  };
}

async function pinterestDl(url) {
  if (process.env.MEDIA_API_URL) {
    const page = pageUrl(url, ["pinterest.com", "pin.it"]);
    const data = await apiCall("pinterestDl", { url: page.href });
    if (!data?.status) return { status: false, result: null };
    return { status: true, result: resolverLink(data.result) };
  }
  const media = await social("pinterestDl", url, ["pinterest.com", "pin.it"], ["pinimg.com"], [...videoFields, "image"]);
  return { status: true, result: media.url };
}

async function pinterestSearch(query, limit = 10) {
  limit = Math.max(1, Math.min(50, Math.trunc(limit) || 10));
  if (typeof query !== "string" || !query.trim()) return { status: false, result: [] };
  query = query.trim();
  if (process.env.MEDIA_API_URL) {
    const data = await apiCall("pinterestSearch", { query, limit });
    const result = data?.status ? mediaList(data.result, limit) : [];
    return { status: result.length > 0, result };
  }
  const { gis } = require("../plugins/utils/gis");
  const images = await gis(`site:i.pinimg.com ${query}`, 50);
  const result = mediaList(images.map(value => publicMedia(value, ["pinimg.com"])).filter(Boolean), limit);
  return { status: result.length > 0, result };
}

async function spotifyTrack(url) {
  const page = pageUrl(url, ["open.spotify.com"]);
  if (!/^\/(?:intl-[a-z]+\/)?track\/[a-zA-Z0-9]+\/?$/.test(page.pathname)) {
    throw new Error("Expected a Spotify track URL");
  }
  if (process.env.MEDIA_API_URL) {
    const track = await apiCall("spotifyTrack", { url: page.href });
    if (typeof track?.title !== "string" || typeof track.artist !== "string") throw new Error("Invalid track metadata");
    return { title: track.title, artist: track.artist, thumbnail: track.thumbnail ? resolverLink(track.thumbnail) : undefined };
  }
  const meta = await metadata(page, ["open.spotify.com"]);
  const artist = meta("description")?.split(/ · | • /)[0];
  if (!meta("title") || !artist) throw new Error("Track metadata unavailable");
  return { title: meta("title"), artist, thumbnail: publicMedia(meta("image"), ["scdn.co", "spotifycdn.com"]) };
}

const implementations = {
  serviceStatus, fetchInitialSession, createAnnouncementFeed, geminiLive,
  listVoices, tts, aiTTS, identifyMusic, webpToMp4, apiCall,
  instagram, instagramAudio, instagramStory, igStalk, facebook, tiktok,
  pinterestDl, pinterestSearch, spotifyTrack,
};

const features = require("./features");
const mediaOperations = new Set([
  "instagram", "instagramAudio", "instagramStory", "igStalk", "facebook", "tiktok",
  "pinterestDl", "pinterestSearch", "spotifyTrack", "apiCall",
]);

// Preserve named imports and the synchronous feed interface while paused.
for (const [name, fn] of Object.entries(implementations)) {
  if (!features.privateServices && name === "createAnnouncementFeed") {
    exports[name] = () => ({ refresh() {}, close() {} });
  } else if (!features.privateServices) {
    exports[name] = async () => { throw features.paused("Private services are"); };
  } else if (!features.mediaDownloads && mediaOperations.has(name)) {
    exports[name] = async () => features.requireDownloads();
  } else {
    exports[name] = fn;
  }
}
