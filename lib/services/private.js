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
async function request(url, options = {}) {
  try {
    const response = await axios.request({
      url: String(url), timeout: 20000, signal: AbortSignal.timeout(30000),
      maxContentLength: 8 * 1024 * 1024, maxRedirects: 0,
      ...options,
    });
    return response.data;
  } catch (error) {
    const status = error.response?.status;
    throw new Error(status ? `Service returned HTTP ${status}` : "Service request failed");
  }
}

const bearer = (token) => token ? { Authorization: `Bearer ${token}` } : {};

// Safe for owner chat. Never include a provider URL, credential or session ID.
function serviceStatus() {
  const env = process.env;
  function configuredUrl(name, fallback) {
    if (!env[name]) return fallback;
    try { endpoint(env[name], name); return "configured"; }
    catch { return "invalid HTTPS endpoint"; }
  }
  return {
    "Session import": configuredUrl("SESSION_IMPORT_URL", "off"),
    Announcements: configuredUrl("ANNOUNCEMENT_URL", "off"),
    "Call media": features.callMedia ? "installed" : "not installed (call links only)",
    "WhatsApp media": features.mediaDownloads ? "enabled" : "off",
    "Sticker conversion": "local FFmpeg",
  };
}

// Called only on initial import, after the local database lookup. Never send
// a session identifier to a default host.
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

const implementations = {
  serviceStatus, fetchInitialSession, createAnnouncementFeed, webpToMp4,
};

const features = require("../utils/features");
// Preserve named imports and the synchronous feed interface while paused.
for (const [name, fn] of Object.entries(implementations)) {
  if (!features.privateServices && name === "createAnnouncementFeed") {
    exports[name] = () => ({ refresh() {}, close() {} });
  } else if (!features.privateServices) {
    exports[name] = async () => { throw features.paused("Private services are"); };
  } else {
    exports[name] = fn;
  }
}
