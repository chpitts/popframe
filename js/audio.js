/**
 * PopFrame Synthesized Sound Engine (Web Audio API)
 * Zero external audio files — works offline with ultra-low latency on iOS & Android.
 */

let audioCtx = null;
let soundEnabled = true;

function getAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
}

export function isSoundEnabled() {
  return soundEnabled;
}

/**
 * Call inside any user tap/click handler so iOS Safari unlocks audio playback.
 */
export function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  // Play silent 1-sample buffer to fully unlock iOS WebAudio
  try {
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // ignore
  }
}

function createNoiseBuffer(ctx, durationSec) {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Crisp two-stage camera shutter sound (first curtain + second curtain click).
 */
export function playShutter() {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;

  // Stage 1: Crisp mechanical snap (bandpass filtered noise burst)
  const noise1 = ctx.createBufferSource();
  noise1.buffer = createNoiseBuffer(ctx, 0.045);

  const filter1 = ctx.createBiquadFilter();
  filter1.type = 'bandpass';
  filter1.frequency.setValueAtTime(2400, now);
  filter1.Q.setValueAtTime(1.2, now);

  const gain1 = ctx.createGain();
  gain1.gain.setValueAtTime(0.001, now);
  gain1.gain.exponentialRampToValueAtTime(0.75, now + 0.004);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

  noise1.connect(filter1);
  filter1.connect(gain1);
  gain1.connect(ctx.destination);
  noise1.start(now);
  noise1.stop(now + 0.045);

  // Subtle metallic click transient
  const osc1 = ctx.createOscillator();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(1100, now);
  osc1.frequency.exponentialRampToValueAtTime(240, now + 0.025);
  const oscGain1 = ctx.createGain();
  oscGain1.gain.setValueAtTime(0.32, now);
  oscGain1.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
  osc1.connect(oscGain1);
  oscGain1.connect(ctx.destination);
  osc1.start(now);
  osc1.stop(now + 0.03);

  // Stage 2: Second shutter curtain (48ms later, slightly softer & lower)
  const t2 = now + 0.048;
  const noise2 = ctx.createBufferSource();
  noise2.buffer = createNoiseBuffer(ctx, 0.038);

  const filter2 = ctx.createBiquadFilter();
  filter2.type = 'bandpass';
  filter2.frequency.setValueAtTime(1650, t2);
  filter2.Q.setValueAtTime(1.5, t2);

  const gain2 = ctx.createGain();
  gain2.gain.setValueAtTime(0.001, t2);
  gain2.gain.exponentialRampToValueAtTime(0.55, t2 + 0.004);
  gain2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.035);

  noise2.connect(filter2);
  filter2.connect(gain2);
  gain2.connect(ctx.destination);
  noise2.start(t2);
  noise2.stop(t2 + 0.038);
}

/**
 * Playful descending "boop-zip" sound when Undo discards the last frame.
 */
export function playUndo() {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(560, now);
  osc.frequency.exponentialRampToValueAtTime(220, now + 0.16);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.28, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.19);
}

/**
 * Soft countdown tick for Interval Mode (3... 2... 1...).
 */
export function playTick(isFinal = false) {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isFinal ? 880 : 620, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.16, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.1);
}

/**
 * Cheerful bell chime pitched cleanly across 1–5 stars when tapping a rating.
 */
export function playStarChime(stars = 5) {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const pitches = [440, 523.25, 587.33, 659.25, 783.99];
  const freq = pitches[Math.max(0, Math.min(4, Math.round(stars) - 1))];
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.02, now + 0.16);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.24);
}

/**
 * Short joyful 3-note celebration chime when publishing a movie to the gallery.
 */
export function playCelebration() {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const notes = [523.25, 659.25, 783.99];
  const base = ctx.currentTime;
  notes.forEach((freq, i) => {
    const start = base + i * 0.09;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.22, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.26);
  });
}

