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
const { EventSource } = require("eventsource");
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

// Called only on initial import, after the local database lookup. Never send
// a session identifier to the social-media service or to a default host.
const pendingImports = new Map();

async function fetchInitialSession(sessionId) {
  if (typeof sessionId !== "string" || !sessionId.trim()) throw new Error("Missing session identifier");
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
    if (!/^[^/\\]+\.json$/.test(name)) continue;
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

// One SSE connection per manager. Reconnect only when the connected count changes.
function createAnnouncementFeed({ version, getSessionCount, onAnnouncement, onError = () => {} }) {
  let source, count, closed = false;
  function disconnect() {
    source?.close();
    source = undefined;
  }
  function refresh() {
    if (closed || !process.env.ANNOUNCEMENT_URL) return;
    const next = getSessionCount();
    if (source && count === next && source.readyState !== EventSource.CLOSED) return;
    disconnect();
    count = next;
    if (!count) return;
    try {
      const url = endpoint(process.env.ANNOUNCEMENT_URL, "ANNOUNCEMENT_URL");
      url.searchParams.set("version", version);
      url.searchParams.set("sessions", String(count));
      const feed = new EventSource(url.href, {
        fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
      });
      source = feed;
      feed.onerror = () => {
        if (feed === source) onError(new Error("Announcement stream unavailable"));
      };
      feed.onmessage = async (event) => {
        if (feed !== source) return;
        try {
          const { text, id } = JSON.parse(event.data);
          if (typeof text !== "string" || !text.trim() || text.length > 4096) {
            throw new Error("Invalid announcement");
          }
          await onAnnouncement(text, id ?? event.lastEventId);
        } catch (error) { onError(error); }
      };
    } catch (error) { onError(error); }
  }
  refresh();
  return { refresh, close() { closed = true; disconnect(); } };
}

// Audio arrives from WhatsApp at 16 kHz. The call screen downsamples 24 kHz replies.
async function geminiLive({ apiKey, instruction, voiceName, tools = [] }, handlers = {}) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is required for live calls");
  const model = process.env.GEMINI_LIVE_MODEL || "gemini-2.5-flash-native-audio-preview-12-2025";
  const url = new URL("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent");
  url.searchParams.set("key", apiKey);
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    let ready = false, closed = false;
    const timer = setTimeout(() => finish("Gemini setup timed out"), 15000);
    function finish(reason) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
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
        for (const { inlineData } of content.modelTurn?.parts || []) {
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

async function listVoices() {
  if (!process.env.SPEECH_KEY) {
    return ["en-US", "ml-IN", "hi-IN", "ta-IN", "te-IN", "kn-IN", "es-ES", "fr-FR",
      "pt-BR", "id-ID", "tr-TR", "zh-CN", "ar-SA", "de-DE", "ja-JP"].map((locale) => ({
      locale, voice: locale + "-Google" + locale.split("-")[0].toUpperCase(), gender: "Unspecified",
    }));
  }
  const voices = await request(speechUrl("voices/list"), {
    headers: { "Ocp-Apim-Subscription-Key": process.env.SPEECH_KEY },
  });
  return voices.map(({ Locale, ShortName, Gender }) => ({
    locale: Locale, voice: ShortName, gender: Gender,
  }));
}

function badInput() {
  return Object.assign(new Error("Unsupported voice or speech input"), { badInput: true });
}

const xml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

async function tts(text, options = {}) {
  if (typeof options === "string") options = { lang: options };
  const { voice, gender, speed = 1 } = options;
  if (typeof text !== "string" || !text.trim() || text.length > 5000 ||
      !Number.isFinite(speed) || speed < 0.5 || speed > 2) throw badInput();
  const lang = options.lang || (/[ഀ-ൿ]/.test(text) ? "ml" : /[ऀ-ॿ]/.test(text) ? "hi" : "en");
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

  const language = (voice || lang).split("-")[0];
  if (voice && !(await listVoices()).some(v => v.voice === voice)) throw badInput();
  const parts = require("google-tts-api").getAllAudioUrls(text, { lang: language, splitPunct: "\n" });
  const chunks = [];
  for (const { url } of parts) {
    chunks.push(Buffer.from(await request(url, { responseType: "arraybuffer" })));
  }
  const mp3 = Buffer.concat(chunks);
  if (speed === 1) return mp3;
  const child = exec(process.env.FFMPEG_PATH || "ffmpeg", [
    "-v", "error", "-f", "mp3", "-i", "pipe:0", "-af", `atempo=${speed}`, "-f", "mp3", "pipe:1",
  ], { encoding: "buffer", timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
  child.child.stdin.on("error", () => {}); // exec reports encoder failure
  child.child.stdin.end(mp3);
  return (await child).stdout;
}

async function identifyMusic(sample) {
  const { ACR_HOST: host, ACR_ACCESS_KEY: access_key, ACR_ACCESS_SECRET: access_secret } = process.env;
  if (!access_key || !access_secret) throw new Error("ACRCloud credentials are missing");
  if (host && !/^[a-z0-9-]+\.acrcloud\.com$/i.test(host)) throw new Error("Invalid ACR_HOST");
  const ACRCloud = require("acrcloud");
  const result = await new ACRCloud({ host, access_key, access_secret }).identify(sample);
  if (result.status?.code === 1001) return null;
  if (result.status?.code !== 0) throw new Error("Music identification failed");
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
  const avg = frames.reduce((sum, f) => sum + (f.delay || 100), 0) / frames.length;
  return Math.min(30, Math.max(1, Math.round(1000 / avg)));
}

async function* stickerFrames(image, fps) {
  if (!image.hasAnim) {
    const still = Buffer.from(await image.getImageData());
    for (let i = 0; i < fps; i++) yield still;
    return;
  }
  const canvas = Buffer.alloc(image.width * image.height * 4);
  for (const [i, frame] of image.frames.entries()) {
    if (frame.x * 2 + frame.width > image.width || frame.y * 2 + frame.height > image.height) {
      throw new Error("Invalid WebP frame bounds");
    }
    compositeFrame(canvas, image.width, await image.getFrameData(i), frame);
    const snapshot = Buffer.from(canvas);
    const repeats = Math.max(1, Math.round(((frame.delay || 100) * fps) / 1000));
    for (let r = 0; r < repeats; r++) yield snapshot;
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
  const fallback = image.hasAnim ? webpFrameRate(image.frames) : 25;
  const fps = Math.min(60, Math.max(1, Number(options.framerate) || fallback));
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
    return (key) => {
      if (key === "playable_url_quality_hd" || key === "playable_url") {
        // Facebook sometimes embeds the public CDN URL as a JSON string.
        const field = new RegExp('"' + key + '"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")');
        const match = field.exec(html);
        if (match) return JSON.parse(match[1]);
      }
      const tag = key.startsWith("twitter:") ? key : "og:" + key;
      return $(`meta[property="${tag}"],meta[name="${tag}"]`).first().attr("content");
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
  if (process.env.MEDIA_API_URL) return apiCall(operation, { url });
  const meta = await metadata(url, sites);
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
  if (process.env.MEDIA_API_URL) return apiCall("instagram", { url });
  const page = pageUrl(url, instagramHosts);
  try {
    return [(await social("instagram", page, instagramHosts, instagramCdn, [...videoFields, "image"])).url];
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
  if (process.env.MEDIA_API_URL) return apiCall("tiktok", { url });
  const hosts = ["tiktok.com"];
  const cdns = ["tiktokcdn.com", "tiktokv.com"];
  const page = pageUrl(url, hosts);
  try {
    return await social("tiktok", page, hosts, cdns, videoFields);
  } catch (error) {
    // Never send a user's link to a third party without explicit configuration.
    if (process.env.TIKTOK_RESOLVER !== "tikwm") throw error;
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

async function instagramStory(user) {
  if (process.env.MEDIA_API_URL) return apiCall("instagramStory", { user });
  return instagram(`https://www.instagram.com/stories/${encodeURIComponent(user)}/`);
}

async function igStalk(username) {
  const name = decodeURIComponent(username).replace(/^@/, "");
  if (process.env.MEDIA_API_URL) return apiCall("igStalk", { username: name });
  if (!/^[a-z0-9_.]{1,30}$/i.test(name)) throw new Error("Invalid username");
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
  if (process.env.MEDIA_API_URL) return apiCall("pinterestDl", { url });
  const media = await social("pinterestDl", url, ["pinterest.com", "pin.it"], ["pinimg.com"], [...videoFields, "image"]);
  return { status: true, result: media.url };
}

async function pinterestSearch(query, limit = 10) {
  limit = Math.max(1, Math.min(50, Math.trunc(limit) || 10));
  if (process.env.MEDIA_API_URL) return apiCall("pinterestSearch", { query, limit });
  const { gis } = require("../plugins/utils/gis");
  const images = await gis(`site:i.pinimg.com ${query}`, 50);
  const result = images.filter(value => {
    try { return Boolean(pageUrl(value, ["pinimg.com"])); }
    catch { return false; }
  }).slice(0, limit);
  return { status: result.length > 0, result };
}

async function spotifyTrack(url) {
  if (process.env.MEDIA_API_URL) return apiCall("spotifyTrack", { url });
  const page = pageUrl(url, ["open.spotify.com"]);
  if (!/^\/(?:intl-[a-z]+\/)?track\/[a-zA-Z0-9]+\/?$/.test(page.pathname)) {
    throw new Error("Expected a Spotify track URL");
  }
  const meta = await metadata(page, ["open.spotify.com"]);
  const artist = meta("description")?.split(/ · | • /)[0];
  if (!meta("title") || !artist) throw new Error("Track metadata unavailable");
  return { title: meta("title"), artist, thumbnail: meta("image") };
}

module.exports = {
  fetchInitialSession, createAnnouncementFeed, geminiLive,
  listVoices, tts, aiTTS: tts, identifyMusic, webpToMp4, apiCall,
  instagram, instagramAudio, instagramStory, igStalk, facebook, tiktok,
  pinterestDl, pinterestSearch, spotifyTrack,
};
