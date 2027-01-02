// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const fs = require("fs");
const ffmpeg = require("fluent-ffmpeg");
const { uniqueTempPath } = require("../../utils/helpers");

const SAMPLE_RATE = 16000;

async function toCallPcm(buffer) {
  const input = uniqueTempPath("call-in");
  await fs.promises.writeFile(input, buffer);
  try {
    return await new Promise((resolve, reject) => {
      const chunks = [];
      const out = ffmpeg(input)
        .noVideo()
        .audioChannels(1)
        .audioFrequency(SAMPLE_RATE)
        .format("s16le")
        .on("error", reject)
        .pipe();
      out.on("data", (c) => chunks.push(c));
      out.on("end", () => resolve(Buffer.concat(chunks)));
      out.on("error", reject);
    });
  } finally {
    fs.promises.unlink(input).catch(() => {});
  }
}

function pcmToWav(pcm, sampleRate = SAMPLE_RATE) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function pcmToOgg(pcm, { filters = [], rate, bitrate }) {
  const input = uniqueTempPath("call-rec.wav");
  await fs.promises.writeFile(input, pcmToWav(pcm));
  try {
    return await new Promise((resolve, reject) => {
      const chunks = [];
      const out = ffmpeg(input)
        .audioFilters(filters)
        .audioCodec("libopus")
        .audioChannels(1)
        .audioFrequency(rate)
        .audioBitrate(bitrate)
        .outputOptions(["-application", "voip", "-map_metadata", "-1"])
        .format("ogg")
        .on("error", reject)
        .pipe();
      out.on("data", (c) => chunks.push(c));
      out.on("end", () => resolve(Buffer.concat(chunks)));
      out.on("error", reject);
    });
  } finally {
    fs.promises.unlink(input).catch(() => {});
  }
}

const pcmToVoiceNote = (pcm) =>
  pcmToOgg(pcm, {
    filters: ["highpass=f=80", "loudnorm=I=-16:TP=-1.5:LRA=11"],
    rate: 48000,
    bitrate: "48k",
  });

const pcmToCompactOgg = (pcm) => pcmToOgg(pcm, { filters: ["loudnorm=I=-16:TP=-1.5"], rate: 16000, bitrate: "24k" });

function beep(ms = 400, hz = 880) {
  const n = Math.round((SAMPLE_RATE * ms) / 1000);
  const out = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, i / 160, (n - i) / 160);
    out.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE) * 9000 * fade), i * 2);
  }
  return out;
}

const pcmSeconds = (pcm) => pcm.length / 2 / SAMPLE_RATE;

module.exports = { SAMPLE_RATE, toCallPcm, pcmToWav, pcmToVoiceNote, pcmToCompactOgg, beep, pcmSeconds };
