/**
 * PopFrame Video (with Voiceover + Music Audio) & Animated GIF Exporter
 * Supports MP4 (preferred on iOS Safari & Chrome) / WebM via MediaRecorder + Web Audio mixing.
 */

import { renderMusicBuffer } from './music.js?v=6';

function loadFrameImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function getBestVideoMimeType(withAudio = false) {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = withAudio
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm',
      ]
    : [
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export function canExportVideo() {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    getBestVideoMimeType(false) !== null
  );
}

/**
 * Exports frames + optional voiceover & background music to an MP4 (preferred) or WebM video blob.
 */
export async function exportVideo(frames, fps = 8, onProgress = () => {}, options = {}) {
  if (!frames.length) throw new Error('No frames to export');
  if (!canExportVideo()) {
    throw new Error('Video recording is not supported in this browser.');
  }

  const {
    voiceoverBlob = null,
    musicTrack = 'none',
    musicVolume = 0.45,
    maxWidth = 960,
  } = options || {};

  onProgress(0.05, 'Loading frames...');
  const images = [];
  for (let i = 0; i < frames.length; i++) {
    images.push(await loadFrameImage(frames[i].blob));
    onProgress(
      0.05 + 0.18 * ((i + 1) / frames.length),
      `Preparing frame ${i + 1}/${frames.length}...`
    );
  }

  const first = images[0];
  const scale = Math.min(1, maxWidth / (first.naturalWidth || 640));
  // Ensure even dimensions for H.264/MP4 compatibility
  const width = Math.max(2, Math.round((first.naturalWidth * scale) / 2) * 2);
  const height = Math.max(2, Math.round((first.naturalHeight * scale) / 2) * 2);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Draw frame 0 before starting recorder
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(images[0], 0, 0, width, height);

  const frameDelayMs = Math.max(30, Math.round(1000 / fps));
  const tailMs = Math.min(250, frameDelayMs);
  const totalDurationSec = (images.length * frameDelayMs + tailMs) / 1000;

  // Prepare mixed audio track (Voiceover + Music) if present
  const wantsMusic = Boolean(musicTrack && musicTrack !== 'none');
  const wantsVoice = Boolean(voiceoverBlob);
  let audioCtx = null;
  let audioStreamDest = null;
  let voiceBuffer = null;
  let musicBuffer = null;

  if (wantsMusic || wantsVoice) {
    onProgress(0.25, 'Mixing sound...');
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      if (wantsVoice) {
        try {
          const arr = await voiceoverBlob.arrayBuffer();
          voiceBuffer = await audioCtx.decodeAudioData(arr.slice(0));
        } catch (err) {
          console.warn('Could not decode voiceover audio:', err);
        }
      }
      if (wantsMusic) {
        try {
          musicBuffer = await renderMusicBuffer(musicTrack, totalDurationSec + 0.15);
        } catch (err) {
          console.warn('Could not render music track:', err);
        }
      }
      if (voiceBuffer || musicBuffer) {
        audioStreamDest = audioCtx.createMediaStreamDestination();
      }
    }
  }

  const hasAudio = Boolean(audioStreamDest);
  const mimeType = getBestVideoMimeType(hasAudio);
  const videoStream = canvas.captureStream(Math.max(24, fps));
  const tracks = [...videoStream.getVideoTracks()];
  if (audioStreamDest) {
    tracks.push(...audioStreamDest.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(tracks);

  const recorderOptions = mimeType
    ? { mimeType, videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 128_000 }
    : { videoBitsPerSecond: 2_200_000 };

  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopPromise = new Promise((resolve, reject) => {
    recorder.onstop = () => {
      const actualMime = recorder.mimeType || mimeType || 'video/mp4';
      const baseMime = actualMime.split(';')[0].trim().toLowerCase() || 'video/mp4';
      const blob = new Blob(chunks, { type: baseMime });
      const ext = baseMime.includes('mp4') ? 'mp4' : 'webm';
      resolve({ blob, ext, mimeType: baseMime, hasAudio });
    };
    recorder.onerror = (e) => reject(e.error || new Error('Recording failed'));
  });

  recorder.start(200);

  // Start mixed audio sources in sync with Frame 0
  const activeSources = [];
  if (audioCtx && audioStreamDest) {
    const startAt = audioCtx.currentTime + 0.02;
    if (musicBuffer) {
      const mSrc = audioCtx.createBufferSource();
      mSrc.buffer = musicBuffer;
      const mGain = audioCtx.createGain();
      mGain.gain.setValueAtTime(Math.max(0, Math.min(1, Number(musicVolume) || 0.45)), startAt);
      mSrc.connect(mGain);
      mGain.connect(audioStreamDest);
      mSrc.start(startAt);
      activeSources.push(mSrc);
    }
    if (voiceBuffer) {
      const vSrc = audioCtx.createBufferSource();
      vSrc.buffer = voiceBuffer;
      const vGain = audioCtx.createGain();
      vGain.gain.setValueAtTime(1.0, startAt);
      vSrc.connect(vGain);
      vGain.connect(audioStreamDest);
      vSrc.start(startAt);
      activeSources.push(vSrc);
    }
  }

  for (let i = 0; i < images.length; i++) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(images[i], 0, 0, width, height);
    onProgress(
      0.3 + 0.65 * ((i + 1) / images.length),
      `Recording video frame ${i + 1}/${images.length}...`
    );
    await new Promise((r) => setTimeout(r, frameDelayMs));
  }

  // Slight tail hold so final frame & audio tail are not clipped
  await new Promise((r) => setTimeout(r, tailMs));

  activeSources.forEach((s) => {
    try {
      s.stop();
    } catch {
      // ignore
    }
  });
  recorder.stop();
  combinedStream.getTracks().forEach((t) => t.stop());

  onProgress(0.98, 'Finishing video...');
  const result = await stopPromise;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
  }
  onProgress(1, 'Done!');
  return result;
}

/* ============================================================================
 * Lightweight Pure-JS Animated GIF89a Encoder (6x6x6 Web Palette + 40 Grays)
 * Fast, 100% offline, works on every iOS & Android browser.
 * ============================================================================ */

function buildFixedPalette() {
  // 216 RGB cube colors (6x6x6) + 40 grayscale shades = 256 colors
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = Math.round((r * 255) / 5);
        palette[idx++] = Math.round((g * 255) / 5);
        palette[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round(((i + 1) * 255) / 41);
    palette[idx++] = v;
    palette[idx++] = v;
    palette[idx++] = v;
  }
  return palette;
}

function quantizeFrameToIndices(rgba, width, height) {
  const n = width * height;
  const out = new Uint8Array(n);
  // Ordered Bayer 2x2 subtle dithering for smooth kids' photos
  const bayer = [
    [-12, 12],
    [18, -6],
  ];
  for (let y = 0; y < height; y++) {
    const row = bayer[y & 1];
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const d = row[x & 1];
      const r = Math.max(0, Math.min(255, rgba[p] + d));
      const g = Math.max(0, Math.min(255, rgba[p + 1] + d));
      const b = Math.max(0, Math.min(255, rgba[p + 2] + d));

      // Check near-gray for better neutral tones
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (maxC - minC < 10 && maxC > 12 && minC < 243) {
        const grayIdx = Math.min(39, Math.max(0, Math.round((r * 41) / 255) - 1));
        out[y * width + x] = 216 + grayIdx;
      } else {
        const ri = Math.round((r * 5) / 255);
        const gi = Math.round((g * 5) / 255);
        const bi = Math.round((b * 5) / 255);
        out[y * width + x] = ri * 36 + gi * 6 + bi;
      }
    }
  }
  return out;
}

function lzwEncode(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const maxTableSize = 4096;

  const bytes = [];
  let bitBuffer = 0;
  let bitCount = 0;

  const writeCode = (code, size) => {
    bitBuffer |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      bytes.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  // Use open-addressed hash table for speed and low memory
  const HASH_SIZE = 8192;
  const hashKeys = new Int32Array(HASH_SIZE);
  const hashVals = new Int32Array(HASH_SIZE);

  const resetDict = () => {
    hashKeys.fill(-1);
    nextCode = eoiCode + 1;
    codeSize = minCodeSize + 1;
  };

  resetDict();
  writeCode(clearCode, codeSize);

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let slot = ((prefix << 5) ^ k) & (HASH_SIZE - 1);
    let found = -1;

    while (hashKeys[slot] !== -1) {
      if (hashKeys[slot] === key) {
        found = hashVals[slot];
        break;
      }
      slot = (slot + 1) & (HASH_SIZE - 1);
    }

    if (found !== -1) {
      prefix = found;
    } else {
      writeCode(prefix, codeSize);
      if (nextCode < maxTableSize) {
        hashKeys[slot] = key;
        hashVals[slot] = nextCode;
        if (nextCode === (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
        nextCode++;
      } else {
        writeCode(clearCode, codeSize);
        resetDict();
      }
      prefix = k;
    }
  }

  writeCode(prefix, codeSize);
  writeCode(eoiCode, codeSize);
  if (bitCount > 0) {
    bytes.push(bitBuffer & 0xff);
  }
  return bytes;
}

export async function exportGif(frames, fps = 8, onProgress = () => {}, maxWidth = 480) {
  if (!frames.length) throw new Error('No frames to export');

  onProgress(0.05, 'Loading frames...');
  const images = [];
  for (let i = 0; i < frames.length; i++) {
    images.push(await loadFrameImage(frames[i].blob));
  }

  // Keep GIF compact & fast on mobile
  const first = images[0];
  const maxW = maxWidth;
  const scale = Math.min(1, maxW / (first.naturalWidth || maxW));
  const width = Math.max(16, Math.round(first.naturalWidth * scale));
  const height = Math.max(16, Math.round(first.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const palette = buildFixedPalette();
  const out = [];
  const pushBytes = (...arr) => {
    for (let i = 0; i < arr.length; i++) out.push(arr[i]);
  };
  const pushStr = (s) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  };
  const pushU16 = (v) => {
    out.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header
  pushStr('GIF89a');
  // Logical Screen Descriptor
  pushU16(width);
  pushU16(height);
  pushBytes(0xf7, 0x00, 0x00); // Global Color Table Flag (256 colors)
  // Global Color Table
  for (let i = 0; i < palette.length; i++) out.push(palette[i]);

  // Netscape 2.0 Looping Application Extension (loop forever)
  pushBytes(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  pushBytes(0x03, 0x01, 0x00, 0x00, 0x00);

  const delayCs = Math.max(2, Math.round(100 / fps)); // centiseconds

  for (let i = 0; i < images.length; i++) {
    ctx.drawImage(images[i], 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height).data;
    const indices = quantizeFrameToIndices(imgData, width, height);
    const lzw = lzwEncode(indices, 8);

    // Graphic Control Extension
    pushBytes(0x21, 0xf9, 0x04, 0x04);
    pushU16(delayCs);
    pushBytes(0x00, 0x00);

    // Image Descriptor
    pushBytes(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    pushBytes(0x00);

    // Image Data
    pushBytes(0x08); // LZW min code size
    for (let pos = 0; pos < lzw.length; pos += 255) {
      const chunkLen = Math.min(255, lzw.length - pos);
      out.push(chunkLen);
      for (let j = 0; j < chunkLen; j++) {
        out.push(lzw[pos + j]);
      }
    }
    out.push(0x00); // Block terminator

    onProgress(0.15 + 0.8 * ((i + 1) / images.length), `Encoding GIF frame ${i + 1}/${images.length}...`);
    // Yield to UI thread so progress updates smoothly on mobile
    await new Promise((r) => setTimeout(r, 0));
  }

  // GIF Trailer
  pushBytes(0x3b);

  onProgress(1, 'Done!');
  return {
    blob: new Blob([new Uint8Array(out)], { type: 'image/gif' }),
    ext: 'gif',
    mimeType: 'image/gif',
  };
}

/**
 * Uses mobile native Share Sheet when available (great for saving to iOS Photos / Android Gallery),
 * otherwise downloads the file directly.
 */
export async function shareOrDownload(blob, filename, title = 'My PopFrame Movie') {
  const file = new File([blob], filename, { type: blob.type });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title,
        text: 'Made with PopFrame Stop Motion!',
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
      // Fall through to direct download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
