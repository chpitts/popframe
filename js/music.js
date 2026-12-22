/**
 * PopFrame Built-in Royalty-Free Kids Music Library (Web Audio Synthesizer)
 * 6 original, cheerful, looping multi-instrument tracks rendered cleanly into AudioBuffers.
 * 100% offline, instant preview, zero external copyrights or CORS issues!
 */

export const MUSIC_TRACKS = [
  { id: 'none', name: 'No Music', vibe: 'Quiet / Voice only', bpm: 120 },
  { id: 'sunny', name: 'Sunny Adventure', vibe: 'Bouncy & Happy', bpm: 128 },
  { id: 'space', name: 'Space Rocket', vibe: 'Sparkly Sci-Fi', bpm: 120 },
  { id: 'dino', name: 'Dino Stomp', vibe: 'Playful Funk', bpm: 112 },
  { id: 'circus', name: 'Silly Bounce', vibe: 'Goofy Cartoon', bpm: 140 },
  { id: 'spooky', name: 'Sneaky Mystery', vibe: 'Playful Spooky', bpm: 116 },
  { id: 'hero', name: 'Super Hero', vibe: 'Epic & Brave', bpm: 126 },
];

// MIDI note -> frequency Hz
function midiFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 16-step (1-bar or 2-bar) catchy musical patterns per track
const PATTERNS = {
  sunny: {
    bpm: 128,
    leadType: 'triangle',
    bassType: 'sine',
    // C major bouncy melody (32 eighth-note steps = 4 bars)
    lead: [
      72, 0, 76, 79, 84, 0, 79, 76,
      77, 0, 81, 79, 76, 0, 72, 0,
      74, 0, 77, 81, 79, 0, 76, 74,
      72, 76, 79, 84, 84, 0, 79, 0,
    ],
    bass: [
      48, 0, 55, 0, 48, 0, 55, 0,
      53, 0, 60, 0, 48, 0, 55, 0,
      50, 0, 57, 0, 55, 0, 59, 0,
      48, 0, 55, 0, 48, 0, 0, 0,
    ],
    hatEvery: 2,
    kickSteps: [0, 4, 8, 12, 16, 20, 24, 28],
  },
  space: {
    bpm: 120,
    leadType: 'sine',
    bassType: 'triangle',
    // Dreamy sci-fi Lydian arpeggio
    lead: [
      72, 76, 79, 83, 84, 83, 79, 76,
      74, 78, 81, 86, 81, 78, 74, 0,
      72, 76, 79, 84, 88, 84, 79, 76,
      79, 83, 86, 91, 86, 83, 79, 0,
    ],
    bass: [
      48, 0, 0, 48, 55, 0, 0, 0,
      50, 0, 0, 50, 57, 0, 0, 0,
      45, 0, 0, 45, 52, 0, 0, 0,
      43, 0, 0, 43, 50, 0, 55, 0,
    ],
    hatEvery: 4,
    kickSteps: [0, 6, 8, 14, 16, 22, 24, 30],
  },
  dino: {
    bpm: 112,
    leadType: 'square',
    bassType: 'triangle',
    // Playful stompy pentatonic groove
    lead: [
      67, 0, 70, 0, 72, 74, 72, 0,
      67, 0, 65, 0, 67, 0, 0, 0,
      72, 0, 74, 0, 77, 74, 72, 70,
      67, 0, 70, 72, 67, 0, 0, 0,
    ],
    bass: [
      43, 43, 0, 46, 48, 0, 43, 0,
      43, 43, 0, 41, 43, 0, 38, 0,
      48, 48, 0, 50, 53, 0, 48, 0,
      43, 0, 46, 48, 43, 0, 0, 0,
    ],
    hatEvery: 2,
    kickSteps: [0, 1, 8, 9, 16, 17, 24, 28],
  },
  circus: {
    bpm: 140,
    leadType: 'triangle',
    bassType: 'triangle',
    // Goofy cartoon oom-pah bounce
    lead: [
      72, 76, 79, 76, 81, 79, 76, 74,
      72, 74, 76, 79, 84, 0, 79, 0,
      77, 81, 84, 81, 79, 76, 72, 76,
      74, 77, 79, 83, 84, 0, 0, 0,
    ],
    bass: [
      48, 0, 55, 0, 53, 0, 55, 0,
      48, 0, 55, 0, 48, 0, 55, 0,
      53, 0, 60, 0, 48, 0, 55, 0,
      50, 0, 55, 0, 48, 0, 55, 0,
    ],
    hatEvery: 2,
    kickSteps: [0, 4, 8, 12, 16, 20, 24, 28],
  },
  spooky: {
    bpm: 116,
    leadType: 'sine',
    bassType: 'triangle',
    // Playful tiptoe minor mystery
    lead: [
      69, 0, 72, 0, 76, 75, 76, 0,
      72, 0, 69, 0, 68, 0, 0, 0,
      69, 0, 72, 74, 76, 0, 79, 76,
      74, 72, 71, 68, 69, 0, 0, 0,
    ],
    bass: [
      45, 0, 48, 0, 52, 0, 48, 0,
      45, 0, 48, 0, 44, 0, 40, 0,
      45, 0, 48, 0, 52, 0, 55, 0,
      50, 0, 44, 0, 45, 0, 0, 0,
    ],
    hatEvery: 4,
    kickSteps: [0, 8, 16, 24],
  },
  hero: {
    bpm: 126,
    leadType: 'sawtooth',
    bassType: 'triangle',
    // Brave heroic fanfare
    lead: [
      72, 0, 72, 74, 76, 0, 79, 0,
      81, 0, 79, 76, 74, 0, 0, 0,
      76, 0, 79, 81, 84, 0, 83, 79,
      81, 83, 84, 84, 84, 0, 0, 0,
    ],
    bass: [
      48, 48, 0, 48, 52, 0, 55, 0,
      53, 53, 0, 53, 55, 0, 50, 0,
      48, 48, 0, 52, 53, 0, 55, 0,
      53, 55, 48, 48, 48, 0, 0, 0,
    ],
    hatEvery: 2,
    kickSteps: [0, 4, 8, 12, 16, 20, 24, 26, 28],
  },
};

function scheduleNote(ctx, dest, { freq, start, duration, type, volume, cutoff = 2800 }) {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.05, duration));

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(start);
  osc.stop(start + Math.max(0.06, duration + 0.02));
}

function scheduleKick(ctx, dest, start) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, start);
  osc.frequency.exponentialRampToValueAtTime(42, start + 0.11);

  gain.gain.setValueAtTime(0.28, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + 0.14);
}

function scheduleHat(ctx, dest, noiseBuf, start) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(6500, start);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.06, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

  src.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  src.start(start);
  src.stop(start + 0.05);
}

/**
 * Renders a looping AudioBuffer of the selected royalty-free track for `durationSec`.
 */
export async function renderMusicBuffer(trackId, durationSec) {
  const pat = PATTERNS[trackId];
  if (!pat || durationSec <= 0) return null;

  const sampleRate = 44100;
  const safeDur = Math.max(0.4, Math.min(180, durationSec));
  const totalSamples = Math.ceil(safeDur * sampleRate);

  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const ctx = new OfflineCtx(1, totalSamples, sampleRate);
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.85, 0);
  // Gentle fade-out at end of movie so music ends cleanly
  if (safeDur > 0.6) {
    master.gain.setValueAtTime(0.85, Math.max(0, safeDur - 0.3));
    master.gain.linearRampToValueAtTime(0.001, safeDur);
  }
  master.connect(ctx.destination);

  // Reusable short white noise buffer for hi-hats
  const noiseLen = Math.floor(sampleRate * 0.06);
  const noiseBuf = ctx.createBuffer(1, noiseLen, sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1;

  const stepSec = 60 / pat.bpm / 2; // eighth-note steps
  const totalSteps = Math.ceil(safeDur / stepSec);
  const kickSet = new Set(pat.kickSteps);

  for (let s = 0; s < totalSteps; s++) {
    const t = s * stepSec;
    if (t >= safeDur) break;
    const idx = s % pat.lead.length;

    const leadMidi = pat.lead[idx];
    if (leadMidi > 0) {
      scheduleNote(ctx, master, {
        freq: midiFreq(leadMidi),
        start: t,
        duration: stepSec * 0.92,
        type: pat.leadType,
        volume: pat.leadType === 'sawtooth' || pat.leadType === 'square' ? 0.14 : 0.24,
        cutoff: pat.leadType === 'sawtooth' ? 1900 : 3200,
      });
    }

    const bassMidi = pat.bass[idx];
    if (bassMidi > 0) {
      scheduleNote(ctx, master, {
        freq: midiFreq(bassMidi),
        start: t,
        duration: stepSec * 1.15,
        type: pat.bassType,
        volume: 0.24,
        cutoff: 900,
      });
    }

    if (kickSet.has(idx)) {
      scheduleKick(ctx, master, t);
    }
    if (pat.hatEvery && idx % pat.hatEvery === 1) {
      scheduleHat(ctx, master, noiseBuf, t);
    }
  }

  return ctx.startRendering();
}
