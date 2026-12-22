/**
 * PopFrame — Main Application Controller
 */

import {
  listProjects,
  createProject,
  updateProject,
  deleteProject,
  getFrames,
  addFrame,
  deleteLastFrame,
  deleteFrame,
  duplicateFrame,
} from './storage.js';
import {
  unlockAudio,
  playShutter,
  playUndo,
  playTick,
  setSoundEnabled,
  isSoundEnabled,
} from './audio.js';
import { VoiceController } from './voice.js';
import { CameraController } from './camera.js';
import { exportVideo, exportGif, shareOrDownload, canExportVideo } from './export.js';
import { renderQRToCanvas } from './qr.js';

/* ==========================================================================
   App State
   ========================================================================== */

const state = {
  view: 'projects', // 'projects' | 'capture'
  currentProject: null,
  frames: [],
  frameUrls: new Map(), // frameId -> objectURL
  captureMode: 'voice', // 'voice' (default) | 'interval'
  intervalSec: 3,
  intervalRunning: false,
  intervalRemaining: 0,
  intervalTimerId: null,
  onionSkinOn: true,
  isCapturing: false,
  deferredInstallPrompt: null,

  // Player modal state
  playerOpen: false,
  playerSourceView: 'capture',
  playerProject: null,
  playerFrames: [],
  playerImages: [],
  playerPlaying: true,
  playerIndex: 0,
  playerTimerId: null,
  playerExporting: false,
};

/* ==========================================================================
   DOM Elements
   ========================================================================== */

const $ = (id) => document.getElementById(id);

const els = {
  projectsView: $('projects-view'),
  captureView: $('capture-view'),
  projectsGrid: $('projects-grid'),
  emptyProjects: $('empty-projects'),
  projectCountLabel: $('project-count-label'),
  btnNewProject: $('btn-new-project'),
  btnOpenQr: $('btn-open-qr'),
  btnOpenInstall: $('btn-open-install'),

  // Capture view
  btnBackProjects: $('btn-back-projects'),
  captureTitle: $('capture-project-title'),
  frameCounterPill: $('frame-counter-pill'),
  frameCountNum: $('frame-count-num'),
  cameraVideo: $('camera-video'),
  demoCanvas: $('demo-canvas'),
  onionSkinImg: $('onion-skin-img'),
  shutterFlash: $('shutter-flash'),
  voicePill: $('voice-pill'),
  voicePillText: $('voice-pill-text'),
  commandBanner: $('command-banner'),
  intervalCountdown: $('interval-countdown'),
  countdownBubble: $('countdown-bubble'),
  cameraFallback: $('camera-fallback'),
  cameraErrorMsg: $('camera-error-msg'),
  btnRetryCamera: $('btn-retry-camera'),
  btnDemoStage: $('btn-demo-stage'),

  cameraSelect: $('camera-select'),
  fpsSelect: $('fps-select'),
  modeVoiceBtn: $('mode-voice-btn'),
  modeIntervalBtn: $('mode-interval-btn'),
  intervalPickerGroup: $('interval-picker-group'),
  intervalSelect: $('interval-select'),
  btnOnionToggle: $('btn-onion-toggle'),
  btnSoundToggle: $('btn-sound-toggle'),

  btnUndoFrame: $('btn-undo-frame'),
  btnShutter: $('btn-shutter'),
  shutterInner: $('shutter-inner'),
  btnWatchMovie: $('btn-watch-movie'),
  filmstrip: $('filmstrip'),

  // Player modal
  playerModal: $('player-modal'),
  playerModalTitle: $('player-modal-title'),
  btnClosePlayer: $('btn-close-player'),
  playerCanvas: $('player-canvas'),
  btnPlayPause: $('btn-play-pause'),
  playerRange: $('player-range'),
  playerFrameLabel: $('player-frame-label'),
  playerFpsSelect: $('player-fps-select'),
  btnDupFrame: $('btn-dup-frame'),
  btnDelFrame: $('btn-del-frame'),
  btnExportVideo: $('btn-export-video'),
  btnExportGif: $('btn-export-gif'),
  exportStatusWrap: $('export-status-wrap'),
  exportStatusText: $('export-status-text'),
  exportProgressFill: $('export-progress-fill'),

  // QR modal
  qrModal: $('qr-modal'),
  btnCloseQr: $('btn-close-qr'),
  qrCanvas: $('qr-canvas'),
  qrUrlDisplay: $('qr-url-display'),
  btnCopyLink: $('btn-copy-link'),
  btnDownloadQr: $('btn-download-qr'),

  // Install modal
  installModal: $('install-modal'),
  btnCloseInstall: $('btn-close-install'),
  installNativeWrap: $('install-native-wrap'),
  btnTriggerInstall: $('btn-trigger-install'),
  installIosGuide: $('install-ios-guide'),
  installAndroidGuide: $('install-android-guide'),

  // Confirm modal
  confirmModal: $('confirm-modal'),
  confirmTitle: $('confirm-title'),
  confirmMessage: $('confirm-message'),
  btnCloseConfirm: $('btn-close-confirm'),
  btnConfirmCancel: $('btn-confirm-cancel'),
  btnConfirmOk: $('btn-confirm-ok'),
};

/* ==========================================================================
   Controllers
   ========================================================================== */

const camera = new CameraController(els.cameraVideo);

let commandBannerTimer = null;
function showCommandBanner(text, type = 'capture') {
  els.commandBanner.textContent = text;
  els.commandBanner.className = `command-banner show ${type === 'undo' ? 'undo' : ''}`;
  clearTimeout(commandBannerTimer);
  commandBannerTimer = setTimeout(() => {
    els.commandBanner.classList.remove('show');
  }, 1350);
}

const voice = new VoiceController({
  onCommand: (action, word) => {
    if (state.view !== 'capture' || state.playerOpen || state.captureMode !== 'voice') {
      return;
    }
    if (action === 'capture') {
      handleCaptureFrame(`"${word}!"`);
    } else if (action === 'undo') {
      handleUndoFrame('"Undo!"');
    }
  },
  onStatus: (status, message) => {
    els.voicePill.className = `voice-pill ${status}`;
    if (state.captureMode === 'interval') {
      els.voicePill.classList.add('hidden');
      return;
    }
    els.voicePill.classList.remove('hidden');
    if (status === 'listening') {
      els.voicePillText.textContent = 'Listening: "Now", "Picture", "Capture" or "Undo"';
    } else {
      els.voicePillText.textContent = message;
    }
  },
  onTranscript: () => {
    // Keep pill calm and readable; command banner announces recognized triggers
  },
});

/* ==========================================================================
   Projects Page Rendering
   ========================================================================== */

function formatDate(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function renderProjectsList() {
  const projects = await listProjects();
  const count = projects.length;
  els.projectCountLabel.textContent = `${count} ${count === 1 ? 'movie' : 'movies'}`;

  if (!count) {
    els.projectsGrid.innerHTML = '';
    els.emptyProjects.classList.remove('hidden');
    return;
  }

  els.emptyProjects.classList.add('hidden');
  els.projectsGrid.innerHTML = projects
    .map((proj) => {
      const frames = proj.frameCount || 0;
      const fps = proj.fps || 8;
      const duration = frames ? (frames / fps).toFixed(1) : '0.0';
      const thumbHtml = proj.thumbnail
        ? `<img src="${proj.thumbnail}" alt="${escapeHtml(proj.name)} preview" loading="lazy" />`
        : `<div class="project-thumb-empty">
             <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
             <span>No shots yet</span>
           </div>`;

      return `
        <article class="project-card" data-project-id="${escapeHtml(proj.id)}">
          <div class="project-thumb-wrap" data-action="shoot" title="Continue shooting ${escapeHtml(proj.name)}">
            ${thumbHtml}
            <div class="film-sprockets"></div>
            <span class="thumb-badge">${frames} ${frames === 1 ? 'shot' : 'shots'} &middot; ${duration}s</span>
          </div>
          <div class="project-body">
            <h4 class="project-name">${escapeHtml(proj.name)}</h4>
            <div class="project-meta">
              <span>${fps} FPS</span>
              <span>&bull;</span>
              <span>${formatDate(proj.updatedAt)}</span>
            </div>
            <div class="project-actions">
              <button class="btn btn-teal btn-sm btn-shoot" type="button" data-action="shoot">Shoot</button>
              <button class="btn btn-sun btn-sm" type="button" data-action="watch" ${frames === 0 ? 'disabled' : ''}>Watch</button>
              <button class="btn btn-danger-soft btn-sm" type="button" data-action="delete" aria-label="Delete ${escapeHtml(proj.name)}">
                <svg class="icon-svg" style="width:16px;height:16px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

/* ==========================================================================
   Navigation: Projects <-> Capture Studio
   ========================================================================== */

function clearFrameUrls() {
  for (const url of state.frameUrls.values()) {
    URL.revokeObjectURL(url);
  }
  state.frameUrls.clear();
}

function getFrameUrl(frame) {
  if (!state.frameUrls.has(frame.id)) {
    state.frameUrls.set(frame.id, URL.createObjectURL(frame.blob));
  }
  return state.frameUrls.get(frame.id);
}

async function openCaptureSession(project) {
  unlockAudio();
  state.view = 'capture';
  state.currentProject = project;
  clearFrameUrls();
  state.frames = await getFrames(project.id);

  els.projectsView.classList.add('hidden');
  els.captureView.classList.remove('hidden');

  els.captureTitle.value = project.name;
  els.fpsSelect.value = String(project.fps || 8);

  // Default to Voice mode when entering capture session
  setCaptureMode('voice', { autoStartVoice: true });
  renderFilmstripAndCounters();

  await startStudioCamera();
}

async function returnToProjects() {
  stopIntervalTimer();
  voice.stop();
  camera.stop();
  clearFrameUrls();

  state.view = 'projects';
  state.currentProject = null;
  state.frames = [];

  els.captureView.classList.add('hidden');
  els.projectsView.classList.remove('hidden');
  await renderProjectsList();
}

/* ==========================================================================
   Camera & Demo Stage Setup
   ========================================================================== */

async function startStudioCamera(deviceId = null) {
  els.cameraFallback.classList.add('hidden');
  els.demoCanvas.classList.add('hidden');
  els.cameraVideo.classList.remove('hidden');

  try {
    const info = await camera.start(deviceId);
    els.cameraVideo.classList.toggle('mirrored', Boolean(info.isFrontCamera));
    populateCameraSelect(info.devices, info.currentDeviceId);
  } catch (err) {
    els.cameraErrorMsg.textContent =
      (err && err.message) ||
      'Allow camera access to shoot real stop-motion photos, or test the studio on our playful demo stage.';
    els.cameraFallback.classList.remove('hidden');
  }
}

function populateCameraSelect(devices, activeId) {
  if (!devices || !devices.length) {
    els.cameraSelect.innerHTML = '<option value="">Default Camera</option>';
    return;
  }
  els.cameraSelect.innerHTML = devices
    .map(
      (d) =>
        `<option value="${escapeHtml(d.deviceId)}" ${
          d.deviceId === activeId ? 'selected' : ''
        }>${escapeHtml(d.label)}</option>`
    )
    .join('');
}

function activateDemoStage() {
  camera.enableDemoMode();
  els.cameraFallback.classList.add('hidden');
  els.cameraVideo.classList.add('hidden');
  els.demoCanvas.classList.remove('hidden');
  els.demoCanvas.width = 960;
  els.demoCanvas.height = 540;
  const ctx = els.demoCanvas.getContext('2d');
  camera._drawDemoScene(ctx, 960, 540, camera.demoFrameNum);
  els.cameraSelect.innerHTML = '<option value="demo">Demo Toy Stage</option>';
  showCommandBanner('Demo Toy Stage Ready!');
}

/* ==========================================================================
   Capture Mode: Voice (Default) & Interval Option
   ========================================================================== */

function setCaptureMode(mode, { autoStartVoice = true } = {}) {
  state.captureMode = mode;
  stopIntervalTimer();

  const isVoice = mode === 'voice';
  els.modeVoiceBtn.classList.toggle('active', isVoice);
  els.modeIntervalBtn.classList.toggle('active', !isVoice);
  els.intervalPickerGroup.classList.toggle('hidden', isVoice);
  els.voicePill.classList.toggle('hidden', !isVoice);
  els.shutterInner.textContent = isVoice ? 'SNAP' : 'START';

  if (isVoice) {
    if (autoStartVoice) {
      voice.start();
    }
  } else {
    voice.stop();
  }
}

function startIntervalTimer() {
  if (state.intervalRunning) return;
  unlockAudio();
  state.intervalRunning = true;
  state.intervalRemaining = state.intervalSec;
  els.btnShutter.classList.add('interval-running');
  els.shutterInner.textContent = 'STOP';
  els.intervalCountdown.classList.remove('hidden');
  els.countdownBubble.textContent = String(state.intervalRemaining);
  playTick(false);

  state.intervalTimerId = setInterval(() => {
    if (!state.intervalRunning || state.view !== 'capture') {
      stopIntervalTimer();
      return;
    }
    state.intervalRemaining -= 1;
    if (state.intervalRemaining <= 0) {
      handleCaptureFrame('Auto Shot!');
      state.intervalRemaining = state.intervalSec;
      els.countdownBubble.textContent = String(state.intervalRemaining);
    } else {
      els.countdownBubble.textContent = String(state.intervalRemaining);
      playTick(state.intervalRemaining === 1);
    }
  }, 1000);
}

function stopIntervalTimer() {
  state.intervalRunning = false;
  clearInterval(state.intervalTimerId);
  state.intervalTimerId = null;
  els.btnShutter.classList.remove('interval-running');
  els.intervalCountdown.classList.add('hidden');
  if (state.captureMode === 'interval') {
    els.shutterInner.textContent = 'START';
  } else {
    els.shutterInner.textContent = 'SNAP';
  }
}

/* ==========================================================================
   Frame Capture & Undo Logic
   ========================================================================== */

async function handleCaptureFrame(bannerText = null) {
  if (state.isCapturing || !state.currentProject) return;
  if (!camera.stream && !camera.demoMode) {
    showCommandBanner('Start Camera or Demo Stage first!', 'undo');
    return;
  }

  state.isCapturing = true;
  try {
    // Play crisp shutter sound & visual flash immediately for snappy kid feel
    playShutter();
    els.shutterFlash.classList.remove('flash-active');
    void els.shutterFlash.offsetWidth; // restart CSS animation
    els.shutterFlash.classList.add('flash-active');

    const { blob, width, height } = await camera.captureFrame();
    if (camera.demoMode) {
      // Advance demo preview canvas to show next toy position
      const ctx = els.demoCanvas.getContext('2d');
      camera._drawDemoScene(ctx, els.demoCanvas.width, els.demoCanvas.height, camera.demoFrameNum);
    }

    const savedFrame = await addFrame(state.currentProject.id, blob, width, height);
    state.frames.push(savedFrame);
    state.currentProject.frameCount = state.frames.length;

    renderFilmstripAndCounters(true);

    if (bannerText) {
      showCommandBanner(`${bannerText} (#${state.frames.length})`, 'capture');
    }
  } catch (err) {
    console.error('Capture failed:', err);
    showCommandBanner('Oops! Could not snap photo', 'undo');
  } finally {
    state.isCapturing = false;
  }
}

async function handleUndoFrame(bannerText = 'Undo!') {
  if (!state.currentProject) return;
  if (!state.frames.length) {
    showCommandBanner('No shots to undo yet!', 'undo');
    return;
  }

  playUndo();
  const { removed } = await deleteLastFrame(state.currentProject.id);
  if (removed) {
    const oldUrl = state.frameUrls.get(removed.id);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      state.frameUrls.delete(removed.id);
    }
    state.frames = state.frames.filter((f) => f.id !== removed.id);
    state.currentProject.frameCount = state.frames.length;
    renderFilmstripAndCounters(false);
    showCommandBanner(`${bannerText} Last shot tossed`, 'undo');
  }
}

function renderFilmstripAndCounters(animateCounter = false) {
  const count = state.frames.length;
  els.frameCountNum.textContent = String(count);

  if (animateCounter) {
    els.frameCounterPill.classList.remove('pop');
    void els.frameCounterPill.offsetWidth;
    els.frameCounterPill.classList.add('pop');
    setTimeout(() => els.frameCounterPill.classList.remove('pop'), 220);
  }

  els.btnUndoFrame.disabled = count === 0;
  els.btnWatchMovie.disabled = count === 0;
  els.btnWatchMovie.classList.toggle('watch-ready', count > 0);

  // Update onion skin overlay with latest frame
  if (state.onionSkinOn && count > 0) {
    const latest = state.frames[count - 1];
    els.onionSkinImg.src = getFrameUrl(latest);
    els.onionSkinImg.classList.remove('hidden');
  } else {
    els.onionSkinImg.classList.add('hidden');
  }

  // Render filmstrip
  if (!count) {
    els.filmstrip.innerHTML =
      '<div class="filmstrip-empty">Say "Now", "Picture", or "Capture" — or tap the red button!</div>';
    return;
  }

  els.filmstrip.innerHTML = state.frames
    .map((frame, i) => {
      const url = getFrameUrl(frame);
      const isLatest = i === count - 1;
      return `
        <button class="frame-thumb ${isLatest ? 'latest' : ''}" type="button" data-frame-index="${i}" title="Tap to preview shot #${i + 1}">
          <img src="${url}" alt="Shot ${i + 1}" />
          <span class="frame-num">${i + 1}</span>
        </button>
      `;
    })
    .join('');

  els.filmstrip.scrollLeft = els.filmstrip.scrollWidth;
}

/* ==========================================================================
   Player & Video/GIF Export Modal
   ========================================================================== */

async function openPlayerModal(project, startIndex = 0, sourceView = 'capture') {
  unlockAudio();
  stopIntervalTimer();
  voice.stop();

  const frames =
    sourceView === 'capture' && state.currentProject && state.currentProject.id === project.id
      ? [...state.frames]
      : await getFrames(project.id);

  if (!frames.length) return;

  state.playerOpen = true;
  state.playerSourceView = sourceView;
  state.playerProject = { ...project };
  state.playerFrames = frames;
  state.playerIndex = Math.min(startIndex, frames.length - 1);
  state.playerPlaying = true;
  state.playerExporting = false;

  els.playerModalTitle.textContent = project.name;
  els.playerFpsSelect.value = String(project.fps || 8);
  els.exportStatusWrap.classList.add('hidden');
  els.btnExportVideo.disabled = !canExportVideo();
  els.btnExportGif.disabled = false;
  els.playerModal.classList.remove('hidden');

  await loadPlayerImages();
  updatePlayerControls();
  drawPlayerFrame(state.playerIndex);
  startPlayerLoop();
}

async function loadPlayerImages() {
  state.playerImages = [];
  for (const frame of state.playerFrames) {
    const img = await new Promise((resolve) => {
      const url = URL.createObjectURL(frame.blob);
      const el = new Image();
      el.onload = () => {
        URL.revokeObjectURL(url);
        resolve(el);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      el.src = url;
    });
    if (img) state.playerImages.push(img);
  }
}

function drawPlayerFrame(idx) {
  const img = state.playerImages[idx];
  if (!img) return;
  const canvas = els.playerCanvas;
  if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
    canvas.width = img.naturalWidth || 640;
    canvas.height = img.naturalHeight || 360;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
}

function updatePlayerControls() {
  const total = state.playerFrames.length;
  els.playerRange.max = String(Math.max(0, total - 1));
  els.playerRange.value = String(state.playerIndex);
  els.playerFrameLabel.textContent = `${total ? state.playerIndex + 1 : 0} / ${total}`;
  els.btnPlayPause.textContent = state.playerPlaying ? 'Pause' : 'Play';
}

function startPlayerLoop() {
  clearInterval(state.playerTimerId);
  if (!state.playerPlaying || !state.playerFrames.length) return;
  const fps = Number(els.playerFpsSelect.value) || 8;
  state.playerTimerId = setInterval(() => {
    if (!state.playerOpen || !state.playerPlaying || !state.playerFrames.length) return;
    state.playerIndex = (state.playerIndex + 1) % state.playerFrames.length;
    drawPlayerFrame(state.playerIndex);
    updatePlayerControls();
  }, Math.max(30, Math.round(1000 / fps)));
}

function closePlayerModal() {
  if (state.playerExporting) return;
  clearInterval(state.playerTimerId);
  state.playerOpen = false;
  state.playerImages = [];
  els.playerModal.classList.add('hidden');

  if (state.playerSourceView === 'capture' && state.view === 'capture') {
    if (state.captureMode === 'voice') {
      voice.start();
    }
  } else {
    renderProjectsList();
  }
}

async function runExport(format) {
  if (state.playerExporting || !state.playerFrames.length) return;
  state.playerExporting = true;
  state.playerPlaying = false;
  clearInterval(state.playerTimerId);
  updatePlayerControls();

  els.btnExportVideo.disabled = true;
  els.btnExportGif.disabled = true;
  els.exportStatusWrap.classList.remove('hidden');

  const fps = Number(els.playerFpsSelect.value) || 8;
  const safeName = (state.playerProject.name || 'popframe-movie')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const onProgress = (pct, text) => {
    els.exportStatusText.textContent = text;
    els.exportProgressFill.style.width = `${Math.round(pct * 100)}%`;
  };

  try {
    const res =
      format === 'gif'
        ? await exportGif(state.playerFrames, fps, onProgress)
        : await exportVideo(state.playerFrames, fps, onProgress);

    const filename = `${safeName || 'popframe-movie'}.${res.ext}`;
    const outcome = await shareOrDownload(res.blob, filename, state.playerProject.name);
    els.exportStatusText.textContent =
      outcome === 'shared'
        ? 'Shared! Ready to save to Photos or send to friends.'
        : `Saved ${filename}!`;
  } catch (err) {
    console.error('Export failed:', err);
    els.exportStatusText.textContent =
      (err && err.message) || 'Export hit a snag. Try Save Animated GIF!';
  } finally {
    state.playerExporting = false;
    els.btnExportVideo.disabled = !canExportVideo();
    els.btnExportGif.disabled = false;
  }
}

/* ==========================================================================
   QR Code Share & Install Modals
   ========================================================================== */

function getShareUrl() {
  return window.location.href.split('#')[0].split('?')[0];
}

function openQrModal() {
  const url = getShareUrl();
  els.qrUrlDisplay.textContent = url;
  try {
    renderQRToCanvas(els.qrCanvas, url, 240);
  } catch (err) {
    console.error('QR error:', err);
  }
  els.qrModal.classList.remove('hidden');
}

function downloadBrandedQrPng() {
  const url = getShareUrl();
  const card = document.createElement('canvas');
  card.width = 640;
  card.height = 800;
  const ctx = card.getContext('2d');

  // Sunny poster background
  ctx.fillStyle = '#FFFBF2';
  ctx.fillRect(0, 0, card.width, card.height);

  ctx.fillStyle = '#FFCB47';
  ctx.fillRect(0, 0, card.width, 130);

  ctx.fillStyle = '#233044';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PopFrame Stop Motion', 320, 72);
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('Scan with any Phone Camera to Install!', 320, 108);

  // Render crisp high-res QR code in center
  const qrTmp = document.createElement('canvas');
  renderQRToCanvas(qrTmp, url, 460);
  const qrX = Math.round((card.width - qrTmp.width) / 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX - 18, 170 - 18, qrTmp.width + 36, qrTmp.height + 36);
  ctx.drawImage(qrTmp, qrX, 170);

  ctx.fillStyle = '#5A6A80';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Android: Tap Install  •  iPhone: Safari Share → Add to Home Screen', 320, 695);
  ctx.font = '18px monospace';
  ctx.fillText(url.length > 52 ? `${url.slice(0, 50)}…` : url, 320, 745);

  card.toBlob((blob) => {
    if (blob) shareOrDownload(blob, 'popframe-install-qr.png', 'PopFrame Install QR Code');
  }, 'image/png');
}

function openInstallModal() {
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  els.installNativeWrap.classList.toggle('hidden', !state.deferredInstallPrompt);
  els.installIosGuide.classList.toggle('hidden', !isIOS && Boolean(state.deferredInstallPrompt));
  els.installAndroidGuide.classList.toggle(
    'hidden',
    isIOS || Boolean(state.deferredInstallPrompt)
  );

  // If on desktop without native prompt, show both iOS & Android hints clearly
  if (!isIOS && !state.deferredInstallPrompt) {
    els.installAndroidGuide.classList.remove('hidden');
    els.installIosGuide.classList.remove('hidden');
  }

  els.installModal.classList.remove('hidden');
}

/* ==========================================================================
   Confirm Dialog Helper
   ========================================================================== */

let confirmResolve = null;
function showConfirm(title, message) {
  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  els.confirmModal.classList.remove('hidden');
  return new Promise((resolve) => {
    confirmResolve = resolve;
  });
}

function closeConfirm(answer) {
  els.confirmModal.classList.add('hidden');
  if (confirmResolve) {
    const fn = confirmResolve;
    confirmResolve = null;
    fn(answer);
  }
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */

function wireEvents() {
  // Projects page actions
  els.btnNewProject.addEventListener('click', async () => {
    unlockAudio();
    const project = await createProject({ fps: 8 });
    await openCaptureSession(project);
  });

  els.projectsGrid.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const card = target.closest('[data-project-id]');
    if (!card) return;
    const projId = card.dataset.projectId;
    const action = target.dataset.action;

    const all = await listProjects();
    const project = all.find((p) => p.id === projId);
    if (!project) return;

    if (action === 'shoot') {
      await openCaptureSession(project);
    } else if (action === 'watch') {
      await openPlayerModal(project, 0, 'projects');
    } else if (action === 'delete') {
      const ok = await showConfirm(
        `Delete "${project.name}"?`,
        `This removes all ${project.frameCount || 0} shots from this device.`
      );
      if (ok) {
        await deleteProject(project.id);
        await renderProjectsList();
      }
    }
  });

  // Capture page top bar
  els.btnBackProjects.addEventListener('click', () => returnToProjects());

  els.captureTitle.addEventListener('change', async () => {
    if (!state.currentProject) return;
    const nextName = els.captureTitle.value.trim() || 'My Movie';
    els.captureTitle.value = nextName;
    state.currentProject.name = nextName;
    await updateProject(state.currentProject.id, { name: nextName });
  });

  // Camera & FPS selectors
  els.cameraSelect.addEventListener('change', async () => {
    const val = els.cameraSelect.value;
    if (val === 'demo') return;
    await startStudioCamera(val || null);
  });

  els.fpsSelect.addEventListener('change', async () => {
    const fps = Number(els.fpsSelect.value) || 8;
    if (state.currentProject) {
      state.currentProject.fps = fps;
      await updateProject(state.currentProject.id, { fps });
    }
  });

  // Voice vs Interval capture mode
  els.modeVoiceBtn.addEventListener('click', () => {
    unlockAudio();
    setCaptureMode('voice', { autoStartVoice: true });
  });

  els.modeIntervalBtn.addEventListener('click', () => {
    unlockAudio();
    setCaptureMode('interval');
  });

  els.intervalSelect.addEventListener('change', () => {
    state.intervalSec = Number(els.intervalSelect.value) || 3;
    if (state.intervalRunning) {
      stopIntervalTimer();
      startIntervalTimer();
    }
  });

  // Voice status pill tap toggles listening (also serves as user gesture on iOS)
  els.voicePill.addEventListener('click', () => {
    unlockAudio();
    if (voice.desiredActive) {
      voice.stop();
    } else {
      voice.start();
    }
  });

  // Onion skin & Sound toggles
  els.btnOnionToggle.addEventListener('click', () => {
    state.onionSkinOn = !state.onionSkinOn;
    els.btnOnionToggle.classList.toggle('active', state.onionSkinOn);
    els.btnOnionToggle.setAttribute('aria-pressed', String(state.onionSkinOn));
    els.btnOnionToggle.querySelector('span').textContent = state.onionSkinOn
      ? 'Ghost: ON'
      : 'Ghost: OFF';
    renderFilmstripAndCounters(false);
  });

  els.btnSoundToggle.addEventListener('click', () => {
    unlockAudio();
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    els.btnSoundToggle.classList.toggle('active', next);
    els.btnSoundToggle.setAttribute('aria-pressed', String(next));
    els.btnSoundToggle.querySelector('span').textContent = next ? 'Sound: ON' : 'Sound: OFF';
  });

  // Camera fallback buttons
  els.btnRetryCamera.addEventListener('click', () => startStudioCamera());
  els.btnDemoStage.addEventListener('click', () => {
    unlockAudio();
    activateDemoStage();
  });

  // Main Action Dock: Shutter, Undo, Watch
  els.btnShutter.addEventListener('click', () => {
    unlockAudio();
    if (state.captureMode === 'interval') {
      if (state.intervalRunning) {
        stopIntervalTimer();
      } else {
        startIntervalTimer();
      }
    } else {
      handleCaptureFrame();
    }
  });

  els.btnUndoFrame.addEventListener('click', () => {
    unlockAudio();
    handleUndoFrame('Undo!');
  });

  els.btnWatchMovie.addEventListener('click', () => {
    if (state.currentProject && state.frames.length) {
      openPlayerModal(state.currentProject, 0, 'capture');
    }
  });

  // Filmstrip tap opens player at that frame
  els.filmstrip.addEventListener('click', (e) => {
    const thumb = e.target.closest('[data-frame-index]');
    if (!thumb || !state.currentProject) return;
    const idx = Number(thumb.dataset.frameIndex) || 0;
    openPlayerModal(state.currentProject, idx, 'capture');
  });

  // Player modal controls
  els.btnClosePlayer.addEventListener('click', () => closePlayerModal());
  els.playerModal.addEventListener('click', (e) => {
    if (e.target === els.playerModal) closePlayerModal();
  });

  els.btnPlayPause.addEventListener('click', () => {
    state.playerPlaying = !state.playerPlaying;
    updatePlayerControls();
    if (state.playerPlaying) {
      startPlayerLoop();
    } else {
      clearInterval(state.playerTimerId);
    }
  });

  els.playerRange.addEventListener('input', () => {
    state.playerPlaying = false;
    clearInterval(state.playerTimerId);
    state.playerIndex = Number(els.playerRange.value) || 0;
    drawPlayerFrame(state.playerIndex);
    updatePlayerControls();
  });

  els.playerFpsSelect.addEventListener('change', async () => {
    const fps = Number(els.playerFpsSelect.value) || 8;
    if (state.playerProject) {
      state.playerProject.fps = fps;
      await updateProject(state.playerProject.id, { fps });
      if (state.currentProject && state.currentProject.id === state.playerProject.id) {
        state.currentProject.fps = fps;
        els.fpsSelect.value = String(fps);
      }
    }
    if (state.playerPlaying) startPlayerLoop();
  });

  els.btnDupFrame.addEventListener('click', async () => {
    if (!state.playerFrames.length || !state.playerProject) return;
    const frame = state.playerFrames[state.playerIndex];
    await duplicateFrame(state.playerProject.id, frame.id);
    const updated = await getFrames(state.playerProject.id);
    state.playerFrames = updated;
    if (state.currentProject && state.currentProject.id === state.playerProject.id) {
      state.frames = [...updated];
      renderFilmstripAndCounters(false);
    }
    await loadPlayerImages();
    state.playerIndex = Math.min(state.playerIndex + 1, state.playerFrames.length - 1);
    drawPlayerFrame(state.playerIndex);
    updatePlayerControls();
  });

  els.btnDelFrame.addEventListener('click', async () => {
    if (!state.playerFrames.length || !state.playerProject) return;
    playUndo();
    const frame = state.playerFrames[state.playerIndex];
    const remaining = await deleteFrame(state.playerProject.id, frame.id);
    state.playerFrames = remaining || [];
    if (state.currentProject && state.currentProject.id === state.playerProject.id) {
      const oldUrl = state.frameUrls.get(frame.id);
      if (oldUrl) {
        URL.revokeObjectURL(oldUrl);
        state.frameUrls.delete(frame.id);
      }
      state.frames = [...state.playerFrames];
      renderFilmstripAndCounters(false);
    }
    if (!state.playerFrames.length) {
      closePlayerModal();
      return;
    }
    await loadPlayerImages();
    state.playerIndex = Math.min(state.playerIndex, state.playerFrames.length - 1);
    drawPlayerFrame(state.playerIndex);
    updatePlayerControls();
  });

  els.btnExportVideo.addEventListener('click', () => runExport('video'));
  els.btnExportGif.addEventListener('click', () => runExport('gif'));

  // QR modal
  els.btnOpenQr.addEventListener('click', () => openQrModal());
  els.btnCloseQr.addEventListener('click', () => els.qrModal.classList.add('hidden'));
  els.qrModal.addEventListener('click', (e) => {
    if (e.target === els.qrModal) els.qrModal.classList.add('hidden');
  });

  els.btnCopyLink.addEventListener('click', async () => {
    const url = getShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      els.btnCopyLink.textContent = 'Copied!';
      setTimeout(() => (els.btnCopyLink.textContent = 'Copy Link'), 1800);
    } catch {
      els.btnCopyLink.textContent = 'Select URL above';
    }
  });

  els.btnDownloadQr.addEventListener('click', () => downloadBrandedQrPng());

  // Install modal
  els.btnOpenInstall.addEventListener('click', () => openInstallModal());
  els.btnCloseInstall.addEventListener('click', () => els.installModal.classList.add('hidden'));
  els.installModal.addEventListener('click', (e) => {
    if (e.target === els.installModal) els.installModal.classList.add('hidden');
  });

  els.btnTriggerInstall.addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    els.installModal.classList.add('hidden');
  });

  // Confirm modal
  els.btnCloseConfirm.addEventListener('click', () => closeConfirm(false));
  els.btnConfirmCancel.addEventListener('click', () => closeConfirm(false));
  els.btnConfirmOk.addEventListener('click', () => closeConfirm(true));

  // PWA install prompt event (Android Chrome / Edge)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });

  // Hide Install button if already running as installed standalone app
  if (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  ) {
    els.btnOpenInstall.classList.add('hidden');
  }

  // Keyboard shortcuts for desktop testing (Space = Snap, Z = Undo)
  window.addEventListener('keydown', (e) => {
    if (state.view !== 'capture' || state.playerOpen) return;
    if (document.activeElement === els.captureTitle) return;
    if (e.code === 'Space') {
      e.preventDefault();
      unlockAudio();
      handleCaptureFrame();
    } else if ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey) {
      unlockAudio();
      handleUndoFrame('Undo!');
    }
  });
}

/* ==========================================================================
   Service Worker Registration & Bootstrap
   ========================================================================== */

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service worker registration skipped:', err);
      });
    });
  }
}

async function init() {
  wireEvents();
  registerServiceWorker();
  await renderProjectsList();
}

init();
