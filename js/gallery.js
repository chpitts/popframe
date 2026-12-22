/**
 * PopFrame Public Gallery, Unique Username, & 1-5 Star Rating API Client
 * Uses a persistent per-device ID (no login required).
 */

const DEVICE_ID_KEY = 'popframe_device_id';
const CACHED_NAME_KEY = 'popframe_username';

export function getDeviceId() {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id || !/^[a-zA-Z0-9_-]{12,64}$/.test(id)) {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      id = `dev_${crypto.randomUUID().replace(/-/g, '')}`;
    } else {
      id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function getCachedUsername() {
  return localStorage.getItem(CACHED_NAME_KEY) || null;
}

export function setCachedUsername(name) {
  if (name) {
    localStorage.setItem(CACHED_NAME_KEY, name);
  } else {
    localStorage.removeItem(CACHED_NAME_KEY);
  }
}

const ADJECTIVES = [
  'Sunny',
  'Turbo',
  'Cosmic',
  'Bouncy',
  'Magic',
  'Happy',
  'Super',
  'Pixel',
  'Sparkly',
  'Zippy',
  'Clever',
  'Mighty',
];

const NOUNS = [
  'Dino',
  'Rocket',
  'Panda',
  'Robot',
  'Dragon',
  'Otter',
  'Wizard',
  'Gecko',
  'Tiger',
  'Comet',
  'Fox',
  'Knight',
];

export function suggestFunUsername() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${adj}${noun}${num}`;
}

const API_BASE =
  typeof window !== 'undefined' && window.location.hostname === 'chpitts.github.io'
    ? 'https://popframe-179976911302.us-east1.run.app'
    : '';

function resolveMediaUrl(mediaUrl) {
  if (!mediaUrl) return '';
  if (/^https?:\/\//i.test(mediaUrl)) return mediaUrl;
  return `${API_BASE}${mediaUrl}`;
}

function hydrateVideo(v) {
  if (!v) return v;
  return { ...v, mediaUrl: resolveMediaUrl(v.mediaUrl) };
}

async function apiFetch(path, options = {}) {
  const headers = {
    'X-Device-Id': getDeviceId(),
    ...(options.headers || {}),
  };
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    body:
      options.body && typeof options.body === 'object' && !(options.body instanceof FormData)
        ? JSON.stringify(options.body)
        : options.body,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data && data.code;
    throw err;
  }
  return data;
}

export async function fetchMyProfile() {
  try {
    const data = await apiFetch('/api/me');
    if (data && data.username) {
      setCachedUsername(data.username);
      return data.username;
    }
    return getCachedUsername();
  } catch {
    return getCachedUsername();
  }
}

export async function claimUsername(username) {
  const data = await apiFetch('/api/username', {
    method: 'POST',
    body: { username },
  });
  setCachedUsername(data.username);
  return data.username;
}

export async function fetchGallery(sort = 'newest') {
  const q = sort === 'top' ? 'top' : 'newest';
  const data = await apiFetch(`/api/gallery?sort=${q}`);
  return (data.videos || []).map(hydrateVideo);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = String(reader.result || '');
      const comma = str.indexOf(',');
      resolve(comma >= 0 ? str.slice(comma + 1) : str);
    };
    reader.onerror = () => reject(reader.error || new Error('Could not read movie data'));
    reader.readAsDataURL(blob);
  });
}

export async function publishToGallery({
  title,
  fps,
  frameCount,
  mimeType,
  hasAudio = false,
  thumbnailDataUrl,
  mediaBlob,
}) {
  const mediaBase64 = await blobToBase64(mediaBlob);
  const data = await apiFetch('/api/gallery', {
    method: 'POST',
    body: {
      title,
      fps,
      frameCount,
      mimeType,
      hasAudio: Boolean(hasAudio),
      thumbnailDataUrl,
      mediaBase64,
    },
  });
  return hydrateVideo(data.video);
}

export async function rateGalleryVideo(videoId, stars) {
  const val = Math.round(Number(stars));
  if (val < 1 || val > 5) {
    throw new Error('Pick 1 to 5 stars!');
  }
  return apiFetch(`/api/gallery/${encodeURIComponent(videoId)}/rate`, {
    method: 'POST',
    body: { stars: val },
  });
}

export async function deleteGalleryVideo(videoId) {
  return apiFetch(`/api/gallery/${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
  });
}
