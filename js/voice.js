/**
 * PopFrame Voice Trigger Engine (Web Speech API)
 * Listens for "Now", "Picture", "Capture" to snap a photo, and "Undo" to discard the last frame.
 * Tuned for both Android Chrome and iOS Safari with low-latency interim detection & auto-restart.
 */

const CAPTURE_WORDS = new Set(['now', 'picture', 'pictures', 'capture', 'captured']);
const UNDO_PATTERNS = [/\bundo\b/i, /\bun-do\b/i, /\bun\s+do\b/i];

function detectIOS() {
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isVoiceSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export class VoiceController {
  constructor({ onCommand, onStatus, onTranscript } = {}) {
    this.onCommand = onCommand || (() => {});
    this.onStatus = onStatus || (() => {});
    this.onTranscript = onTranscript || (() => {});

    this.recognition = null;
    this.desiredActive = false;
    this.isRunning = false;
    this.restartTimer = null;
    this.isIOS = detectIOS();

    // Per-result-slot tracking so interim + final transcripts don't double-fire
    this.processedCounts = new Map();
    this.lastCommandAt = 0;
    this.cooldownMs = 850;
  }

  start() {
    if (!isVoiceSupported()) {
      this.desiredActive = false;
      this.onStatus('unsupported', 'Voice commands are not supported in this browser. Use the red button or Interval mode!');
      return false;
    }

    this.desiredActive = true;
    clearTimeout(this.restartTimer);

    if (this.isRunning) {
      this.onStatus('listening', 'Listening! Say "Now", "Picture", "Capture", or "Undo"');
      return true;
    }

    this._spawnAndStart();
    return true;
  }

  stop() {
    this.desiredActive = false;
    clearTimeout(this.restartTimer);
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      try {
        rec.onend = null;
        rec.onerror = null;
        rec.onresult = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    this.isRunning = false;
    this.processedCounts.clear();
    this.onStatus('paused', 'Voice paused — tap mic to listen');
  }

  _spawnAndStart() {
    if (!this.desiredActive) return;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    // Clean up any prior instance
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.onerror = null;
        this.recognition.onresult = null;
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    // iOS Safari works much more reliably with continuous = false + auto-restart loop
    rec.continuous = !this.isIOS;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    this.processedCounts.clear();

    rec.onstart = () => {
      this.isRunning = true;
      this.onStatus('listening', 'Listening! Say "Now", "Picture", "Capture", or "Undo"');
    };

    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        // Gather primary transcript (and check alternatives for short words like "now"/"undo")
        const primary = (result[0] && result[0].transcript) || '';
        if (primary.trim()) {
          this.onTranscript(primary.trim());
        }

        const matchedAction = this._extractNewCommands(i, result);
        if (matchedAction) {
          this.onCommand(matchedAction.action, matchedAction.word);
        }
      }
    };

    rec.onerror = (event) => {
      const err = event.error || 'unknown';
      if (err === 'no-speech' || err === 'aborted') {
        // Normal silence timeout; onend will restart cleanly
        return;
      }
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        this.desiredActive = false;
        this.isRunning = false;
        const msg = this.isIOS
          ? 'Allow Mic + Dictation for voice, or tap SNAP'
          : 'Mic blocked — allow mic or tap SNAP';
        this.onStatus('error', msg);
        return;
      }
      if (err === 'audio-capture') {
        this.desiredActive = false;
        this.isRunning = false;
        this.onStatus('error', 'No mic found — tap SNAP or use Interval');
        return;
      }
      if (err === 'network') {
        this.onStatus('error', 'Voice recognition needs an internet connection on this device.');
        // Still allow gentle retry in case connection recovers
      }
    };

    rec.onend = () => {
      this.isRunning = false;
      this.processedCounts.clear();
      if (this.desiredActive) {
        const delay = this.isIOS ? 260 : 180;
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => {
          if (this.desiredActive && !this.isRunning) {
            this._spawnAndStart();
          }
        }, delay);
      }
    };

    this.recognition = rec;
    try {
      this.onStatus('starting', 'Starting microphone...');
      rec.start();
    } catch (err) {
      this.isRunning = false;
      this.onStatus('paused', 'Tap the mic pill to enable voice commands');
    }
  }

  _extractNewCommands(resultIndex, resultList) {
    const now = Date.now();
    // Inspect top alternatives to catch short commands reliably
    let bestMatches = [];
    for (let a = 0; a < Math.min(resultList.length, 3); a++) {
      const text = (resultList[a].transcript || '').toLowerCase();
      const commands = this._findCommandsInText(text);
      if (commands.length > bestMatches.length) {
        bestMatches = commands;
      }
    }

    const alreadyActed = this.processedCounts.get(resultIndex) || 0;
    if (bestMatches.length <= alreadyActed) {
      return null;
    }

    // Take the latest newly-spoken command in this utterance
    const nextCmd = bestMatches[bestMatches.length - 1];
    this.processedCounts.set(resultIndex, bestMatches.length);

    if (now - this.lastCommandAt < this.cooldownMs) {
      return null;
    }
    this.lastCommandAt = now;
    return nextCmd;
  }

  _findCommandsInText(text) {
    const matches = [];
    if (!text) return matches;

    // Check multi-word undo variants first
    for (const pattern of UNDO_PATTERNS) {
      const re = new RegExp(pattern.source, 'gi');
      let m;
      while ((m = re.exec(text)) !== null) {
        matches.push({ index: m.index, action: 'undo', word: 'Undo' });
      }
    }

    // Tokenize single words for Capture keywords
    const wordRe = /\b([a-z]+)\b/gi;
    let m;
    while ((m = wordRe.exec(text)) !== null) {
      const w = m[1].toLowerCase();
      if (CAPTURE_WORDS.has(w)) {
        const display =
          w.startsWith('pict') ? 'Picture' : w.startsWith('capt') ? 'Capture' : 'Now';
        matches.push({ index: m.index, action: 'capture', word: display });
      }
    }

    matches.sort((a, b) => a.index - b.index);
    return matches;
  }
}
