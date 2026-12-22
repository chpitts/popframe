/**
 * PopFrame — Main Application Controller
 * Local Stop Motion Studio + Public Gallery, Unique Creator Names (no login), & 1-5 Star Ratings.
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
  blobToThumbnailDataUrl,
} from './storage.js?v=6';
import {
  unlockAudio,
  playShutter,
  playUndo,
  playTick,
  playStarChime,
  playCelebration,
  setSoundEnabled,
  isSoundEnabled,
} from './audio.js?v=6';
import { VoiceController } from './voice.js?v=6';
import { CameraController } from './camera.js?v=6';
import { exportVideo, exportGif, shareOrDownload, canExportVideo } from './export.js?v=6';
import { renderQRToCanvas } from './qr.js?v=6';
import {
  getCachedUsername,
  fetchMyProfile,
  claimUsername,
  suggestFunUsername,
  fetchGallery,
  publishToGallery,
  rateGalleryVideo,
  deleteGalleryVideo,
} from './gallery.js?v=6';
import { renderMusicBuffer } from './music.js?v=6';

/* ==========================================================================
   App State
   ========================================================================== */

const state = {
  view: 'projects', // 'projects' | 'capture'
  activeTab: 'my-movies', // 'my-movies' | 'public-gallery'
  username: getCachedUsername(),
  pendingPublishAfterUsername: false,

  // Local project capture state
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

  // Local Player modal & Sound Studio state
  playerOpen: false,
  playerSourceView: 'capture',
  playerProject: null,
  playerFrames: [],
  playerImages: [],
  playerPlaying: true,
  playerIndex: 0,
  playerTimerId: null,
  playerExporting: false,
  playerAudioCtx: null,
  playerAudioSources: [],
  musicPreviewSource: null,
  isRecordingVoiceover: false,
  voiceoverCountingDown: false,
  voiceoverCountdownToken: 0,
  voiceoverRecorder: null,
  voiceoverStream: null,
  voiceoverChunks: [],
  voiceoverRecTimerId: null,

  // Public Gallery state
  gallerySort: 'newest', // 'newest' | 'top'
  galleryVideos: [],
  galleryLoaded: false,
  galleryLoading: false,
  activeGalleryVideoId: null,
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
  btnOpenUsername: $('btn-open-username'),
  headerUsernameLabel: $('header-username-label'),
  btnOpenQr: $('btn-open-qr'),
  btnOpenInstall: $('btn-open-install'),

  // Studio tabs & Public Gallery
  tabMyMovies: $('tab-my-movies'),
  tabPublicGallery: $('tab-public-gallery'),
  myMoviesPanel: $('my-movies-panel'),
  publicGalleryPanel: $('public-gallery-panel'),
  sortNewestBtn: $('sort-newest-btn'),
  sortTopBtn: $('sort-top-btn'),
  btnRefreshGallery: $('btn-refresh-gallery'),
  galleryError: $('gallery-error'),
  galleryLoading: $('gallery-loading'),
  galleryGrid: $('gallery-grid'),
  emptyGallery: $('empty-gallery'),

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

  // Player modal (local movie) & Sound Studio
  playerModal: $('player-modal'),
  playerModalTitle: $('player-modal-title'),
  btnClosePlayer: $('btn-close-player'),
  playerCanvas: $('player-canvas'),
  voRecBadge: $('vo-rec-badge'),
  voRecTimer: $('vo-rec-timer'),
  voCountdownOverlay: $('vo-countdown-overlay'),
  voCountdownNum: $('vo-countdown-num'),
  voProgressTrack: $('vo-progress-track'),
  voProgressFill: $('vo-progress-fill'),
  btnPlayPause: $('btn-play-pause'),
  playerRange: $('player-range'),
  playerFrameLabel: $('player-frame-label'),
  playerFpsSelect: $('player-fps-select'),
  btnDupFrame: $('btn-dup-frame'),
  btnDelFrame: $('btn-del-frame'),
  soundStatusBadge: $('sound-status-badge'),
  btnRecordVoiceover: $('btn-record-voiceover'),
  voiceoverBtnLabel: $('voiceover-btn-label'),
  btnClearVoiceover: $('btn-clear-voiceover'),
  voiceoverStatusText: $('voiceover-status-text'),
  musicTrackSelect: $('music-track-select'),
  btnPreviewMusic: $('btn-preview-music'),
  musicVolumeRow: $('music-volume-row'),
  musicVolumeRange: $('music-volume-range'),
  musicVolumeLabel: $('music-volume-label'),
  btnPublishGallery: $('btn-publish-gallery'),
  publishSuccessBanner: $('publish-success-banner'),
  btnViewInGallery: $('btn-view-in-gallery'),
  btnExportVideo: $('btn-export-video'),
  btnExportGif: $('btn-export-gif'),
  exportStatusWrap: $('export-status-wrap'),
  exportStatusText: $('export-status-text'),
  exportProgressFill: $('export-progress-fill'),

  // Gallery Player modal
  galleryPlayerModal: $('gallery-player-modal'),
  btnCloseGp: $('btn-close-gp'),
  btnGpFullscreen: $('btn-gp-fullscreen'),
  gpStage: $('gp-stage'),
  gpTitle: $('gp-title'),
  gpAuthor: $('gp-author'),
  gpMediaImg: $('gp-media-img'),
  gpMediaVideo: $('gp-media-video'),
  gpMeta: $('gp-meta'),
  gpAvgBadge: $('gp-avg-badge'),
  gpCountText: $('gp-count-text'),
  gpStarRow: $('gp-star-row'),
  gpRatingHint: $('gp-rating-hint'),

  // Username modal
  usernameModal: $('username-modal'),
  btnCloseUsername: $('btn-close-username'),
  usernameInput: $('username-input'),
  btnSurpriseName: $('btn-surprise-name'),
  usernameError: $('username-error'),
  btnCancelUsername: $('btn-cancel-username'),
  btnSaveUsername: $('btn-save-username'),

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
  onTranscript: () => {},
});

/* ==========================================================================
   Shared Helpers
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

function updateUsernamePill() {
  els.headerUsernameLabel.textContent = state.username ? `@${state.username}` : 'Pick Name';
}

function buildStarButtonsHtml(videoId, myRating = 0) {
  const buttons = [];
  for (let s = 1; s <= 5; s++) {
    const filled = myRating && s <= myRating;
    buttons.push(
      `<button class="star-btn ${filled ? 'filled' : ''}" type="button" data-action="rate" data-video-id="${escapeHtml(
        videoId
      )}" data-stars="${s}" aria-label="Rate ${s} out of 5 stars" aria-pressed="${
        myRating === s ? 'true' : 'false'
      }">&#9733;</button>`
    );
  }
  return buttons.join('');
}

function formatAverageBadge(avg, count) {
  if (!count) return '&#9733; New';
  return `&#9733; ${Number(avg).toFixed(1)} / 5`;
}

function formatRatingCount(count) {
  if (!count) return 'No ratings yet';
  return `${count} ${count === 1 ? 'rating' : 'ratings'}`;
}

/* ==========================================================================
   Studio Tabs: My Movies <-> Public Gallery
   ========================================================================== */

async function switchStudioTab(tab) {
  state.activeTab = tab;
  const isMyMovies = tab === 'my-movies';

  els.tabMyMovies.classList.toggle('active', isMyMovies);
  els.tabMyMovies.setAttribute('aria-selected', String(isMyMovies));
  els.tabPublicGallery.classList.toggle('active', !isMyMovies);
  els.tabPublicGallery.setAttribute('aria-selected', String(!isMyMovies));

  els.myMoviesPanel.classList.toggle('hidden', !isMyMovies);
  els.publicGalleryPanel.classList.toggle('hidden', isMyMovies);

  if (!isMyMovies) {
    await loadPublicGallery();
  }
}

/* ==========================================================================
   Projects Page Rendering (My Movies)
   ========================================================================== */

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
   Public Gallery Rendering & 1-5 Star Rating
   ========================================================================== */

async function loadPublicGallery() {
  state.galleryLoading = true;
  els.galleryError.classList.add('hidden');
  if (!state.galleryVideos.length) {
    els.galleryLoading.classList.remove('hidden');
    els.emptyGallery.classList.add('hidden');
  }

  try {
    state.galleryVideos = await fetchGallery(state.gallerySort);
    state.galleryLoaded = true;
    renderPublicGallery();
  } catch (err) {
    els.galleryError.textContent =
      (err && err.message) || 'Could not load the Public Gallery right now.';
    els.galleryError.classList.remove('hidden');
  } finally {
    state.galleryLoading = false;
    els.galleryLoading.classList.add('hidden');
  }
}

function renderPublicGallery() {
  const videos = state.galleryVideos;
  if (!videos.length) {
    els.galleryGrid.innerHTML = '';
    els.emptyGallery.classList.remove('hidden');
    return;
  }

  els.emptyGallery.classList.add('hidden');
  els.galleryGrid.innerHTML = videos
    .map((v) => {
      const hint = v.myRating
        ? `You rated ${v.myRating} ${v.myRating === 1 ? 'star' : 'stars'} — tap to change`
        : 'Tap 1–5 stars to rate!';

      return `
        <article class="project-card" data-gallery-id="${escapeHtml(v.id)}">
          <div class="project-thumb-wrap" data-action="play-gallery" data-video-id="${escapeHtml(v.id)}" title="Watch ${escapeHtml(v.title)}">
            <img src="${v.thumbnailDataUrl}" alt="${escapeHtml(v.title)}" loading="lazy" />
            <div class="film-sprockets"></div>
            <div class="gallery-play-overlay">
              <div class="gallery-play-circle">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"></path></svg>
              </div>
            </div>
            ${v.hasAudio ? '<span class="audio-pill">&#128266; Sound</span>' : ''}
            <span class="thumb-badge">${v.frameCount} shots &middot; ${v.durationSec}s</span>
          </div>
          <div class="project-body">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <h4 class="project-name">${escapeHtml(v.title)}</h4>
              ${
                v.isMine
                  ? `<button class="btn btn-danger-soft btn-sm" style="padding:4px 9px; min-height:30px; font-size:0.76rem;" type="button" data-action="unpublish" data-video-id="${escapeHtml(
                      v.id
                    )}" title="Remove from Public Gallery">Remove</button>`
                  : ''
              }
            </div>
            <div class="project-meta">
              <span class="author-tag">@${escapeHtml(v.authorName)}</span>
              <span>${v.fps} FPS</span>
              <span>&bull;</span>
              <span>${formatDate(v.createdAt)}</span>
            </div>

            <div class="rating-box">
              <div class="rating-summary">
                <span class="avg-score-badge">${formatAverageBadge(v.averageRating, v.ratingCount)}</span>
                <span class="rating-count-text">${formatRatingCount(v.ratingCount)}</span>
              </div>
              <div class="star-row" role="group" aria-label="Rate ${escapeHtml(v.title)} 1 to 5 stars">
                ${buildStarButtonsHtml(v.id, v.myRating)}
              </div>
              <div class="rating-hint">${hint}</div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  // Keep open Gallery Player modal synced if open
  if (state.activeGalleryVideoId) {
    const active = state.galleryVideos.find((v) => v.id === state.activeGalleryVideoId);
    if (active) updateGalleryPlayerRatingUI(active);
  }
}

async function handleRateVideo(videoId, stars) {
  unlockAudio();
  playStarChime(stars);

  const video = state.galleryVideos.find((v) => v.id === videoId);
  if (!video) return;

  // Optimistic star highlight so tapping feels instant for kids
  const prevMyRating = video.myRating;
  video.myRating = stars;
  renderPublicGallery();

  try {
    const res = await rateGalleryVideo(videoId, stars);
    video.myRating = res.myRating;
    video.ratingCount = res.ratingCount;
    video.averageRating = res.averageRating;
    if (state.gallerySort === 'top') {
      state.galleryVideos.sort((a, b) => {
        if (b.averageRating !== a.averageRating) return b.averageRating - a.averageRating;
        return b.ratingCount - a.ratingCount;
      });
    }
    renderPublicGallery();
  } catch (err) {
    video.myRating = prevMyRating;
    renderPublicGallery();
    els.galleryError.textContent = (err && err.message) || 'Could not save rating.';
    els.galleryError.classList.remove('hidden');
  }
}

function openGalleryPlayerModal(videoId) {
  const video = state.galleryVideos.find((v) => v.id === videoId);
  if (!video) return;
  unlockAudio();

  state.activeGalleryVideoId = video.id;
  els.gpTitle.textContent = video.title;
  els.gpAuthor.textContent = `@${video.authorName}`;
  els.gpMeta.textContent = `${video.frameCount} shots • ${video.fps} FPS • ${video.durationSec}s${
    video.hasAudio ? ' • With Sound' : ''
  } • ${formatDate(video.createdAt)}`;

  const isVideo = String(video.mimeType || '').startsWith('video/');
  if (isVideo) {
    els.gpMediaImg.classList.add('hidden');
    els.gpMediaImg.removeAttribute('src');
    els.gpMediaVideo.muted = false;
    els.gpMediaVideo.src = video.mediaUrl;
    els.gpMediaVideo.classList.remove('hidden');
    els.gpMediaVideo.load();
    els.gpMediaVideo.play().catch(() => {
      // If browser autoplay policy blocks unmuted autoplay, fallback to muted so user can tap unmute
      els.gpMediaVideo.muted = true;
      els.gpMediaVideo.play().catch(() => {});
    });
  } else {
    els.gpMediaVideo.pause();
    els.gpMediaVideo.classList.add('hidden');
    els.gpMediaVideo.removeAttribute('src');
    els.gpMediaImg.src = video.mediaUrl;
    els.gpMediaImg.classList.remove('hidden');
  }

  updateGalleryPlayerRatingUI(video);
  els.galleryPlayerModal.classList.remove('hidden');
}

function toggleGalleryFullscreen() {
  const isVideoVisible = !els.gpMediaVideo.classList.contains('hidden');

  if (document.fullscreenElement || document.webkitFullscreenElement) {
    const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
    if (exitFn) exitFn.call(document).catch(() => {});
    return;
  }

  // Native iOS Safari fullscreen video player
  if (isVideoVisible && typeof els.gpMediaVideo.webkitEnterFullscreen === 'function') {
    try {
      els.gpMediaVideo.webkitEnterFullscreen();
      return;
    } catch {
      // fall through
    }
  }

  const target = isVideoVisible ? els.gpMediaVideo : els.gpStage;
  const reqFn = target.requestFullscreen || target.webkitRequestFullscreen;
  if (reqFn) {
    reqFn.call(target).catch(() => {});
  }
}

function updateGalleryPlayerRatingUI(video) {
  els.gpAvgBadge.innerHTML = formatAverageBadge(video.averageRating, video.ratingCount);
  els.gpCountText.textContent = formatRatingCount(video.ratingCount);
  els.gpStarRow.innerHTML = buildStarButtonsHtml(video.id, video.myRating);
  els.gpRatingHint.textContent = video.myRating
    ? `You rated ${video.myRating} ${video.myRating === 1 ? 'star' : 'stars'} — tap any star (1–5) to change!`
    : 'Tap a star (1–5) to rate this movie!';
}

function closeGalleryPlayerModal() {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
    if (exitFn) exitFn.call(document).catch(() => {});
  }
  state.activeGalleryVideoId = null;
  els.gpMediaVideo.pause();
  els.gpMediaVideo.removeAttribute('src');
  els.gpMediaVideo.load();
  els.gpMediaImg.removeAttribute('src');
  els.galleryPlayerModal.classList.add('hidden');
}

/* ==========================================================================
   Unique Creator Username Modal (No Login)
   ========================================================================== */

function openUsernameModal({ continuePublish = false } = {}) {
  state.pendingPublishAfterUsername = continuePublish;
  els.usernameError.classList.add('hidden');
  els.usernameInput.value = state.username || suggestFunUsername();
  els.btnSaveUsername.disabled = false;
  els.btnSaveUsername.textContent = continuePublish ? 'Save Name & Publish' : 'Save Name';
  els.usernameModal.classList.remove('hidden');
  setTimeout(() => els.usernameInput.focus(), 60);
}

function closeUsernameModal() {
  state.pendingPublishAfterUsername = false;
  els.usernameModal.classList.add('hidden');
}

async function handleSaveUsername() {
  const raw = els.usernameInput.value.trim();
  els.usernameError.classList.add('hidden');
  els.btnSaveUsername.disabled = true;
  els.btnSaveUsername.textContent = 'Checking...';

  try {
    const claimed = await claimUsername(raw);
    state.username = claimed;
    updateUsernamePill();
    const shouldPublish = state.pendingPublishAfterUsername;
    closeUsernameModal();
    if (shouldPublish && state.playerOpen) {
      await handlePublishCurrentMovie();
    }
  } catch (err) {
    els.usernameError.textContent =
      (err && err.message) || 'Could not claim that name. Try another!';
    els.usernameError.classList.remove('hidden');
  } finally {
    els.btnSaveUsername.disabled = false;
    els.btnSaveUsername.textContent = state.pendingPublishAfterUsername
      ? 'Save Name & Publish'
      : 'Save Name';
  }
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

async function returnToProjects(targetTab = 'my-movies') {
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
  await switchStudioTab(targetTab);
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
    playShutter();
    els.shutterFlash.classList.remove('flash-active');
    void els.shutterFlash.offsetWidth;
    els.shutterFlash.classList.add('flash-active');

    const { blob, width, height } = await camera.captureFrame();
    if (camera.demoMode) {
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

  if (state.onionSkinOn && count > 0) {
    const latest = state.frames[count - 1];
    els.onionSkinImg.src = getFrameUrl(latest);
    els.onionSkinImg.classList.remove('hidden');
  } else {
    els.onionSkinImg.classList.add('hidden');
  }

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
   Local Movie Player, Sound Studio (Voiceover + Music) & Video Publish Modal
   ========================================================================== */

function getPlayerAudioCtx() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!state.playerAudioCtx || state.playerAudioCtx.state === 'closed') {
    state.playerAudioCtx = new AudioCtx();
  }
  if (state.playerAudioCtx.state === 'suspended') {
    state.playerAudioCtx.resume().catch(() => {});
  }
  return state.playerAudioCtx;
}

function stopPlayerSound() {
  for (const src of state.playerAudioSources) {
    try {
      src.stop();
    } catch {
      // ignore
    }
  }
  state.playerAudioSources = [];
}

function stopMusicPreview() {
  if (state.musicPreviewSource) {
    try {
      state.musicPreviewSource.stop();
    } catch {
      // ignore
    }
    state.musicPreviewSource = null;
  }
  els.btnPreviewMusic.textContent = 'Preview';
}

function getCurrentProjectSoundOptions() {
  const proj = state.playerProject || {};
  return {
    voiceoverBlob: proj.voiceoverBlob || null,
    musicTrack: proj.musicTrack || 'none',
    musicVolume: typeof proj.musicVolume === 'number' ? proj.musicVolume : 0.45,
  };
}

function updateSoundStudioUI() {
  const { voiceoverBlob, musicTrack, musicVolume } = getCurrentProjectSoundOptions();
  const hasVoice = Boolean(voiceoverBlob);
  const hasMusic = Boolean(musicTrack && musicTrack !== 'none');

  els.musicTrackSelect.value = musicTrack;
  els.btnPreviewMusic.disabled = !hasMusic;
  els.musicVolumeRow.classList.toggle('hidden', !hasMusic);
  const pct = Math.round(musicVolume * 100);
  els.musicVolumeRange.value = String(pct);
  els.musicVolumeLabel.textContent = `${pct}%`;

  els.btnClearVoiceover.classList.toggle('hidden', !hasVoice || state.isRecordingVoiceover);

  if (state.isRecordingVoiceover) {
    els.soundStatusBadge.textContent = 'REC ●';
    els.soundStatusBadge.className = 'sound-badge recording';
    els.btnRecordVoiceover.classList.add('btn-recording');
    els.voiceoverBtnLabel.textContent = 'Stop Recording';
    els.voiceoverStatusText.textContent = 'Speak now while your movie plays!';
    return;
  }

  els.btnRecordVoiceover.classList.remove('btn-recording');
  els.voiceoverBtnLabel.textContent = hasVoice ? 'Re-Record Voice' : 'Record Voiceover';
  els.voiceoverStatusText.textContent = hasVoice
    ? 'Voiceover saved! Hit Play to hear it.'
    : 'Narrate while your movie plays!';

  if (hasVoice && hasMusic) {
    els.soundStatusBadge.textContent = 'Voice + Music';
    els.soundStatusBadge.className = 'sound-badge has-sound';
  } else if (hasVoice) {
    els.soundStatusBadge.textContent = 'Voiceover';
    els.soundStatusBadge.className = 'sound-badge has-sound';
  } else if (hasMusic) {
    els.soundStatusBadge.textContent = 'Music On';
    els.soundStatusBadge.className = 'sound-badge has-sound';
  } else {
    els.soundStatusBadge.textContent = 'Silent';
    els.soundStatusBadge.className = 'sound-badge';
  }
}

async function startPlayerSound(offsetSec = 0) {
  stopPlayerSound();
  stopMusicPreview();
  if (!state.playerOpen || !state.playerPlaying || state.isRecordingVoiceover) return;

  const { voiceoverBlob, musicTrack, musicVolume } = getCurrentProjectSoundOptions();
  const hasVoice = Boolean(voiceoverBlob);
  const hasMusic = Boolean(musicTrack && musicTrack !== 'none');
  if (!hasVoice && !hasMusic) return;

  const ctx = getPlayerAudioCtx();
  if (!ctx) return;

  const fps = Number(els.playerFpsSelect.value) || 8;
  const movieDurSec = Math.max(0.4, state.playerFrames.length / fps);
  const safeOffset = Math.max(0, Math.min(movieDurSec, offsetSec));

  try {
    const [voiceBuf, musicBuf] = await Promise.all([
      hasVoice
        ? voiceoverBlob
            .arrayBuffer()
            .then((ab) => ctx.decodeAudioData(ab.slice(0)))
            .catch(() => null)
        : Promise.resolve(null),
      hasMusic ? renderMusicBuffer(musicTrack, movieDurSec).catch(() => null) : Promise.resolve(null),
    ]);

    // Bail if user paused/closed while decoding
    if (!state.playerOpen || !state.playerPlaying || state.isRecordingVoiceover) return;

    const now = ctx.currentTime + 0.01;
    if (musicBuf && safeOffset < musicBuf.duration) {
      const mSrc = ctx.createBufferSource();
      mSrc.buffer = musicBuf;
      const mGain = ctx.createGain();
      mGain.gain.setValueAtTime(musicVolume, now);
      mSrc.connect(mGain);
      mGain.connect(ctx.destination);
      mSrc.start(now, safeOffset);
      state.playerAudioSources.push(mSrc);
    }
    if (voiceBuf && safeOffset < voiceBuf.duration) {
      const vSrc = ctx.createBufferSource();
      vSrc.buffer = voiceBuf;
      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(1.0, now);
      vSrc.connect(vGain);
      vGain.connect(ctx.destination);
      vSrc.start(now, safeOffset);
      state.playerAudioSources.push(vSrc);
    }
  } catch (err) {
    console.warn('Preview sound playback skipped:', err);
  }
}

async function toggleMusicPreview() {
  unlockAudio();
  if (state.musicPreviewSource) {
    stopMusicPreview();
    return;
  }

  const trackId = els.musicTrackSelect.value;
  if (!trackId || trackId === 'none') return;

  // Pause main movie audio so preview is crystal clear
  state.playerPlaying = false;
  clearInterval(state.playerTimerId);
  stopPlayerSound();
  updatePlayerControls();

  const ctx = getPlayerAudioCtx();
  if (!ctx) return;

  els.btnPreviewMusic.textContent = 'Loading...';
  try {
    const buf = await renderMusicBuffer(trackId, 4.5);
    if (!buf) {
      els.btnPreviewMusic.textContent = 'Preview';
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    const vol = (Number(els.musicVolumeRange.value) || 45) / 100;
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      if (state.musicPreviewSource === src) {
        state.musicPreviewSource = null;
        els.btnPreviewMusic.textContent = 'Preview';
      }
    };
    state.musicPreviewSource = src;
    els.btnPreviewMusic.textContent = 'Stop';
    src.start();
  } catch {
    els.btnPreviewMusic.textContent = 'Preview';
  }
}

function getBestAudioMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  for (const t of candidates) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t;
  }
  return '';
}

function hideVoiceoverOverlays() {
  clearInterval(state.voiceoverRecTimerId);
  state.voiceoverRecTimerId = null;
  els.voCountdownOverlay.classList.add('hidden');
  els.voRecBadge.classList.add('hidden');
  els.voProgressTrack.classList.add('hidden');
  els.voProgressFill.style.width = '0%';
}

async function startVoiceoverRecording() {
  if (
    state.isRecordingVoiceover ||
    state.voiceoverCountingDown ||
    state.playerExporting ||
    !state.playerProject
  ) {
    return;
  }
  unlockAudio();
  clearInterval(state.playerTimerId);
  stopPlayerSound();
  stopMusicPreview();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    els.voiceoverStatusText.textContent = 'Microphone is unavailable on this browser.';
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    });

    // Show Frame 0 right on the pinned video canvas and run a 3-2-1 countdown
    const token = ++state.voiceoverCountdownToken;
    state.voiceoverCountingDown = true;
    state.voiceoverStream = stream;
    state.playerPlaying = false;
    state.playerIndex = 0;
    drawPlayerFrame(0);
    updatePlayerControls();

    els.btnRecordVoiceover.classList.add('btn-recording');
    els.voiceoverBtnLabel.textContent = 'Cancel';
    els.voiceoverStatusText.textContent = 'Watch the video — get ready to talk!';
    els.soundStatusBadge.textContent = 'Get Ready...';
    els.soundStatusBadge.className = 'sound-badge recording';
    els.voCountdownOverlay.classList.remove('hidden');

    for (let n = 3; n >= 1; n--) {
      if (!state.playerOpen || !state.voiceoverCountingDown || state.voiceoverCountdownToken !== token) {
        return;
      }
      els.voCountdownNum.textContent = String(n);
      playTick(n === 1);
      await new Promise((r) => setTimeout(r, 700));
    }

    if (!state.playerOpen || !state.voiceoverCountingDown || state.voiceoverCountdownToken !== token) {
      return;
    }

    state.voiceoverCountingDown = false;
    els.voCountdownOverlay.classList.add('hidden');

    const audioMime = getBestAudioMimeType();
    const recorder = audioMime
      ? new MediaRecorder(stream, { mimeType: audioMime })
      : new MediaRecorder(stream);

    state.voiceoverRecorder = recorder;
    state.voiceoverChunks = [];
    state.isRecordingVoiceover = true;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) state.voiceoverChunks.push(e.data);
    };

    recorder.onstop = async () => {
      hideVoiceoverOverlays();
      const chunks = state.voiceoverChunks;
      const mime = recorder.mimeType || audioMime || 'audio/webm';
      if (state.voiceoverStream) {
        state.voiceoverStream.getTracks().forEach((t) => t.stop());
      }
      state.voiceoverStream = null;
      state.voiceoverRecorder = null;
      state.voiceoverChunks = [];
      state.isRecordingVoiceover = false;

      if (chunks.length && state.playerProject) {
        const blob = new Blob(chunks, { type: mime });
        state.playerProject.voiceoverBlob = blob;
        await updateProject(state.playerProject.id, { voiceoverBlob: blob });
        if (state.currentProject && state.currentProject.id === state.playerProject.id) {
          state.currentProject.voiceoverBlob = blob;
        }
      }

      updateSoundStudioUI();
      if (state.playerOpen) {
        // Auto-play back from Frame 1 so kids immediately see & hear their voiceover!
        state.playerIndex = 0;
        state.playerPlaying = true;
        drawPlayerFrame(0);
        updatePlayerControls();
        startPlayerLoop();
      }
    };

    // Rewind movie to Frame 1 and play live on the pinned canvas while recording
    const fps = Number(els.playerFpsSelect.value) || 8;
    const totalDurSec = Math.max(0.2, state.playerFrames.length / fps);
    const startedAt = performance.now();

    state.playerIndex = 0;
    state.playerPlaying = true;
    drawPlayerFrame(0);
    updatePlayerControls();
    updateSoundStudioUI();

    els.voRecBadge.classList.remove('hidden');
    els.voProgressTrack.classList.remove('hidden');
    els.voRecTimer.textContent = `REC 0.0s / ${totalDurSec.toFixed(1)}s`;
    els.voProgressFill.style.width = '0%';

    clearInterval(state.voiceoverRecTimerId);
    state.voiceoverRecTimerId = setInterval(() => {
      const elapsedSec = Math.min(totalDurSec, (performance.now() - startedAt) / 1000);
      const pct = Math.min(100, (elapsedSec / totalDurSec) * 100);
      els.voRecTimer.textContent = `REC ${elapsedSec.toFixed(1)}s / ${totalDurSec.toFixed(1)}s`;
      els.voProgressFill.style.width = `${pct.toFixed(1)}%`;
    }, 80);

    recorder.start(150);
    startPlayerLoop({ stopAtEndForVoiceover: true });
  } catch (err) {
    console.warn('Voiceover mic error:', err);
    state.voiceoverCountingDown = false;
    state.isRecordingVoiceover = false;
    hideVoiceoverOverlays();
    updateSoundStudioUI();
    els.voiceoverStatusText.textContent = 'Allow microphone access to record a voiceover!';
  }
}

function stopVoiceoverRecording() {
  state.voiceoverCountdownToken++;
  state.voiceoverCountingDown = false;
  clearInterval(state.playerTimerId);
  hideVoiceoverOverlays();

  if (state.voiceoverRecorder && state.voiceoverRecorder.state !== 'inactive') {
    try {
      state.voiceoverRecorder.stop();
    } catch {
      // ignore
    }
  } else {
    if (state.voiceoverStream) {
      state.voiceoverStream.getTracks().forEach((t) => t.stop());
      state.voiceoverStream = null;
    }
    state.isRecordingVoiceover = false;
    updateSoundStudioUI();
  }
}

async function clearVoiceover() {
  if (!state.playerProject || state.isRecordingVoiceover || state.voiceoverCountingDown) return;
  stopPlayerSound();
  state.playerProject.voiceoverBlob = null;
  await updateProject(state.playerProject.id, { voiceoverBlob: null });
  if (state.currentProject && state.currentProject.id === state.playerProject.id) {
    state.currentProject.voiceoverBlob = null;
  }
  updateSoundStudioUI();
}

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
  state.playerProject = {
    musicTrack: 'none',
    musicVolume: 0.45,
    voiceoverBlob: null,
    ...project,
  };
  state.playerFrames = frames;
  state.playerIndex = Math.min(startIndex, frames.length - 1);
  state.playerPlaying = true;
  state.playerExporting = false;

  els.playerModalTitle.textContent = project.name;
  els.playerFpsSelect.value = String(project.fps || 8);
  els.exportStatusWrap.classList.add('hidden');
  els.publishSuccessBanner.classList.add('hidden');
  els.btnPublishGallery.disabled = !canExportVideo();
  els.btnExportVideo.disabled = !canExportVideo();
  els.btnExportGif.disabled = false;
  hideVoiceoverOverlays();
  updateSoundStudioUI();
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

function startPlayerLoop({ stopAtEndForVoiceover = false } = {}) {
  clearInterval(state.playerTimerId);
  if (!state.playerPlaying || !state.playerFrames.length) return;
  const fps = Number(els.playerFpsSelect.value) || 8;
  const frameDelayMs = Math.max(30, Math.round(1000 / fps));

  if (!stopAtEndForVoiceover) {
    startPlayerSound(state.playerIndex / fps);
  }

  let shownTicks = 1; // Frame 0 is already drawn on screen

  state.playerTimerId = setInterval(() => {
    if (!state.playerOpen || !state.playerPlaying || !state.playerFrames.length) return;

    if (stopAtEndForVoiceover) {
      if (shownTicks >= state.playerFrames.length) {
        stopVoiceoverRecording();
        return;
      }
      state.playerIndex = shownTicks;
      shownTicks += 1;
      drawPlayerFrame(state.playerIndex);
      updatePlayerControls();
      return;
    }

    const nextIndex = (state.playerIndex + 1) % state.playerFrames.length;
    state.playerIndex = nextIndex;
    drawPlayerFrame(state.playerIndex);
    updatePlayerControls();

    // Restart synced audio cleanly when movie loops back to frame 0
    if (nextIndex === 0) {
      startPlayerSound(0);
    }
  }, frameDelayMs);
}

function closePlayerModal() {
  if (state.playerExporting) return;
  if (state.isRecordingVoiceover || state.voiceoverCountingDown) stopVoiceoverRecording();
  clearInterval(state.playerTimerId);
  hideVoiceoverOverlays();
  stopPlayerSound();
  stopMusicPreview();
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

async function handlePublishCurrentMovie() {
  if (state.playerExporting || !state.playerFrames.length || !state.playerProject) return;
  if (state.isRecordingVoiceover) stopVoiceoverRecording();

  // Require a unique creator name before publishing (no login needed!)
  if (!state.username) {
    openUsernameModal({ continuePublish: true });
    return;
  }

  state.playerExporting = true;
  state.playerPlaying = false;
  clearInterval(state.playerTimerId);
  stopPlayerSound();
  stopMusicPreview();
  updatePlayerControls();

  els.btnPublishGallery.disabled = true;
  els.btnExportVideo.disabled = true;
  els.btnExportGif.disabled = true;
  els.btnRecordVoiceover.disabled = true;
  els.publishSuccessBanner.classList.add('hidden');
  els.exportStatusWrap.classList.remove('hidden');

  const fps = Number(els.playerFpsSelect.value) || 8;
  const soundOpts = getCurrentProjectSoundOptions();
  const onProgress = (pct, text) => {
    els.exportStatusText.textContent = text;
    els.exportProgressFill.style.width = `${Math.round(pct * 100)}%`;
  };

  try {
    // Export real MP4/WebM video (with voiceover + background music mixed in!)
    const videoRes = await exportVideo(
      state.playerFrames,
      fps,
      (p, msg) => onProgress(p * 0.78, msg),
      {
        ...soundOpts,
        maxWidth: 854,
      }
    );

    onProgress(0.84, 'Creating cover thumbnail...');
    const thumb =
      (await blobToThumbnailDataUrl(state.playerFrames[0].blob, 400)) ||
      state.playerProject.thumbnail;

    onProgress(0.9, 'Publishing video to Public Gallery...');
    const created = await publishToGallery({
      title: state.playerProject.name,
      fps,
      frameCount: state.playerFrames.length,
      mimeType: videoRes.mimeType,
      hasAudio: Boolean(videoRes.hasAudio),
      thumbnailDataUrl: thumb,
      mediaBlob: videoRes.blob,
    });

    onProgress(1, 'Published!');
    playCelebration();
    state.galleryVideos.unshift(created);
    els.publishSuccessBanner.classList.remove('hidden');
  } catch (err) {
    console.error('Publish failed:', err);
    if (err && err.code === 'USERNAME_REQUIRED') {
      state.username = null;
      updateUsernamePill();
      els.exportStatusWrap.classList.add('hidden');
      openUsernameModal({ continuePublish: true });
    } else {
      els.exportStatusText.textContent =
        (err && err.message) || 'Could not publish right now. Please try again!';
    }
  } finally {
    state.playerExporting = false;
    els.btnPublishGallery.disabled = !canExportVideo();
    els.btnExportVideo.disabled = !canExportVideo();
    els.btnExportGif.disabled = false;
    els.btnRecordVoiceover.disabled = false;
  }
}

async function runExport(format) {
  if (state.playerExporting || !state.playerFrames.length) return;
  if (state.isRecordingVoiceover) stopVoiceoverRecording();

  state.playerExporting = true;
  state.playerPlaying = false;
  clearInterval(state.playerTimerId);
  stopPlayerSound();
  stopMusicPreview();
  updatePlayerControls();

  els.btnPublishGallery.disabled = true;
  els.btnExportVideo.disabled = true;
  els.btnExportGif.disabled = true;
  els.btnRecordVoiceover.disabled = true;
  els.exportStatusWrap.classList.remove('hidden');

  const fps = Number(els.playerFpsSelect.value) || 8;
  const soundOpts = getCurrentProjectSoundOptions();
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
        : await exportVideo(state.playerFrames, fps, onProgress, {
            ...soundOpts,
            maxWidth: 960,
          });

    const filename = `${safeName || 'popframe-movie'}.${res.ext}`;
    const outcome = await shareOrDownload(res.blob, filename, state.playerProject.name);
    els.exportStatusText.textContent =
      outcome === 'shared'
        ? 'Shared! Ready to save to Photos or send to friends.'
        : `Saved ${filename}!`;
  } catch (err) {
    console.error('Export failed:', err);
    els.exportStatusText.textContent =
      (err && err.message) || 'Export hit a snag. Try again!';
  } finally {
    state.playerExporting = false;
    els.btnPublishGallery.disabled = !canExportVideo();
    els.btnExportVideo.disabled = !canExportVideo();
    els.btnExportGif.disabled = false;
    els.btnRecordVoiceover.disabled = false;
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

  const qrTmp = document.createElement('canvas');
  renderQRToCanvas(qrTmp, url, 460);
  const qrX = Math.round((card.width - qrTmp.width) / 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX - 18, 170 - 18, qrTmp.width + 36, qrTmp.height + 36);
  ctx.drawImage(qrTmp, qrX, 170);

  ctx.fillStyle = '#5A6A80';
  ctx.font = 'bold 19px sans-serif';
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
  // Studio tabs
  els.tabMyMovies.addEventListener('click', () => switchStudioTab('my-movies'));
  els.tabPublicGallery.addEventListener('click', () => switchStudioTab('public-gallery'));

  // Gallery sort & refresh
  els.sortNewestBtn.addEventListener('click', () => {
    state.gallerySort = 'newest';
    els.sortNewestBtn.classList.add('active');
    els.sortTopBtn.classList.remove('active');
    loadPublicGallery();
  });
  els.sortTopBtn.addEventListener('click', () => {
    state.gallerySort = 'top';
    els.sortTopBtn.classList.add('active');
    els.sortNewestBtn.classList.remove('active');
    loadPublicGallery();
  });
  els.btnRefreshGallery.addEventListener('click', () => loadPublicGallery());

  // Public Gallery grid clicks (play, 1-5 star rate, unpublish)
  els.galleryGrid.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const videoId = target.dataset.videoId;
    if (!videoId) return;

    if (action === 'play-gallery') {
      openGalleryPlayerModal(videoId);
    } else if (action === 'rate') {
      const stars = Number(target.dataset.stars);
      if (stars >= 1 && stars <= 5) {
        await handleRateVideo(videoId, stars);
      }
    } else if (action === 'unpublish') {
      const v = state.galleryVideos.find((x) => x.id === videoId);
      const ok = await showConfirm(
        `Remove "${v ? v.title : 'Movie'}"?`,
        'This removes your published movie from the Public Gallery. Your local copy in My Movies stays safe.'
      );
      if (ok) {
        try {
          await deleteGalleryVideo(videoId);
          state.galleryVideos = state.galleryVideos.filter((x) => x.id !== videoId);
          renderPublicGallery();
        } catch (err) {
          els.galleryError.textContent = (err && err.message) || 'Could not remove movie.';
          els.galleryError.classList.remove('hidden');
        }
      }
    }
  });

  // Gallery Player modal events
  els.btnCloseGp.addEventListener('click', () => closeGalleryPlayerModal());
  els.btnGpFullscreen.addEventListener('click', () => toggleGalleryFullscreen());
  els.galleryPlayerModal.addEventListener('click', (e) => {
    if (e.target === els.galleryPlayerModal) closeGalleryPlayerModal();
  });
  els.gpStarRow.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action="rate"]');
    if (!btn) return;
    const videoId = btn.dataset.videoId;
    const stars = Number(btn.dataset.stars);
    if (videoId && stars >= 1 && stars <= 5) {
      await handleRateVideo(videoId, stars);
    }
  });

  // Creator Username modal
  els.btnOpenUsername.addEventListener('click', () => openUsernameModal({ continuePublish: false }));
  els.btnCloseUsername.addEventListener('click', () => closeUsernameModal());
  els.btnCancelUsername.addEventListener('click', () => closeUsernameModal());
  els.usernameModal.addEventListener('click', (e) => {
    if (e.target === els.usernameModal) closeUsernameModal();
  });
  els.btnSurpriseName.addEventListener('click', () => {
    els.usernameInput.value = suggestFunUsername();
    els.usernameError.classList.add('hidden');
  });
  els.btnSaveUsername.addEventListener('click', () => handleSaveUsername());
  els.usernameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveUsername();
    }
  });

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
  els.btnBackProjects.addEventListener('click', () => returnToProjects('my-movies'));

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
    if (state.isRecordingVoiceover) {
      stopVoiceoverRecording();
      return;
    }
    state.playerPlaying = !state.playerPlaying;
    updatePlayerControls();
    if (state.playerPlaying) {
      startPlayerLoop();
    } else {
      clearInterval(state.playerTimerId);
      stopPlayerSound();
    }
  });

  els.playerRange.addEventListener('input', () => {
    if (state.isRecordingVoiceover) return;
    state.playerPlaying = false;
    clearInterval(state.playerTimerId);
    stopPlayerSound();
    state.playerIndex = Number(els.playerRange.value) || 0;
    drawPlayerFrame(state.playerIndex);
    updatePlayerControls();
  });

  // Sound Studio controls (Voiceover + Free Music Library)
  els.btnRecordVoiceover.addEventListener('click', () => {
    if (state.isRecordingVoiceover || state.voiceoverCountingDown) {
      stopVoiceoverRecording();
    } else {
      startVoiceoverRecording();
    }
  });

  els.btnClearVoiceover.addEventListener('click', () => clearVoiceover());

  els.musicTrackSelect.addEventListener('change', async () => {
    stopMusicPreview();
    const trackId = els.musicTrackSelect.value || 'none';
    if (state.playerProject) {
      state.playerProject.musicTrack = trackId;
      await updateProject(state.playerProject.id, { musicTrack: trackId });
      if (state.currentProject && state.currentProject.id === state.playerProject.id) {
        state.currentProject.musicTrack = trackId;
      }
    }
    updateSoundStudioUI();
    if (state.playerPlaying && !state.isRecordingVoiceover) {
      const fps = Number(els.playerFpsSelect.value) || 8;
      startPlayerSound(state.playerIndex / fps);
    }
  });

  els.btnPreviewMusic.addEventListener('click', () => toggleMusicPreview());

  els.musicVolumeRange.addEventListener('input', async () => {
    const pct = Number(els.musicVolumeRange.value) || 45;
    els.musicVolumeLabel.textContent = `${pct}%`;
    const vol = pct / 100;
    if (state.playerProject) {
      state.playerProject.musicVolume = vol;
      await updateProject(state.playerProject.id, { musicVolume: vol });
      if (state.currentProject && state.currentProject.id === state.playerProject.id) {
        state.currentProject.musicVolume = vol;
      }
    }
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

  els.btnPublishGallery.addEventListener('click', () => handlePublishCurrentMovie());
  els.btnViewInGallery.addEventListener('click', async () => {
    closePlayerModal();
    if (state.view === 'capture') {
      await returnToProjects('public-gallery');
    } else {
      await switchStudioTab('public-gallery');
    }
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
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshed = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !refreshed) {
        refreshed = true;
        window.location.reload();
      }
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch((err) => {
          console.warn('Service worker registration skipped:', err);
        });
    });
  }
}

async function init() {
  wireEvents();
  registerServiceWorker();
  updateUsernamePill();
  await renderProjectsList();
  // Hydrate claimed creator name from server in background
  state.username = await fetchMyProfile();
  updateUsernamePill();
}

init();
