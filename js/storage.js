/**
 * PopFrame IndexedDB Storage Module
 * Stores stop-motion projects and their JPEG frame blobs locally on-device.
 */

const DB_NAME = 'popframe_studio_db';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('projects')) {
        const projStore = db.createObjectStore('projects', { keyPath: 'id' });
        projStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('frames')) {
        const frameStore = db.createObjectStore('frames', { keyPath: 'id' });
        frameStore.createIndex('projectId', 'projectId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

const FUN_TITLES = [
  'Lego Adventure',
  'Dino Dance Party',
  'Space Mission',
  'Super Toy Movie',
  'Magic Clay Show',
  'Robot Quest',
  'Jungle Safari',
  'Rocket Launch',
  'Monster Parade',
  'Ocean Explorer',
];

export function suggestProjectName(existingCount = 0) {
  const base = FUN_TITLES[existingCount % FUN_TITLES.length];
  const round = Math.floor(existingCount / FUN_TITLES.length);
  return round > 0 ? `${base} ${round + 1}` : base;
}

export async function listProjects() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const store = tx.objectStore('projects');
    const req = store.getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getProject(projectId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const req = tx.objectStore('projects').get(projectId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function createProject({ name, fps = 8 } = {}) {
  const existing = await listProjects();
  const now = Date.now();
  const project = {
    id: generateId('proj'),
    name: (name && name.trim()) || suggestProjectName(existing.length),
    fps,
    frameCount: 0,
    thumbnail: null,
    musicTrack: 'none',
    musicVolume: 0.45,
    voiceoverBlob: null,
    createdAt: now,
    updatedAt: now,
  };
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    tx.objectStore('projects').put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return project;
}

export async function updateProject(projectId, patch) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    const store = tx.objectStore('projects');
    const getReq = store.get(projectId);
    getReq.onsuccess = () => {
      const proj = getReq.result;
      if (!proj) {
        resolve(null);
        return;
      }
      const updated = { ...proj, ...patch, updatedAt: Date.now() };
      store.put(updated);
      tx.oncomplete = () => resolve(updated);
    };
    getReq.onerror = () => reject(getReq.error);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteProject(projectId) {
  const db = await openDB();
  const frames = await getFrames(projectId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['projects', 'frames'], 'readwrite');
    tx.objectStore('projects').delete(projectId);
    const frameStore = tx.objectStore('frames');
    for (const f of frames) {
      frameStore.delete(f.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getFrames(projectId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('frames', 'readonly');
    const idx = tx.objectStore('frames').index('projectId');
    const req = idx.getAll(projectId);
    req.onsuccess = () => {
      const frames = req.result || [];
      frames.sort((a, b) => (a.order - b.order) || (a.createdAt - b.createdAt));
      resolve(frames);
    };
    req.onerror = () => reject(req.error);
  });
}

export function blobToThumbnailDataUrl(blob, maxWidth = 320) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxWidth / (img.width || maxWidth));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export async function addFrame(projectId, blob, width, height) {
  const frames = await getFrames(projectId);
  const nextOrder = frames.length ? frames[frames.length - 1].order + 1 : 0;
  const frame = {
    id: generateId('frm'),
    projectId,
    order: nextOrder,
    blob,
    width,
    height,
    createdAt: Date.now(),
  };

  const thumbnail = await blobToThumbnailDataUrl(blob, 360);
  const db = await openDB();

  await new Promise((resolve, reject) => {
    const tx = db.transaction(['frames', 'projects'], 'readwrite');
    tx.objectStore('frames').put(frame);
    const projStore = tx.objectStore('projects');
    const getReq = projStore.get(projectId);
    getReq.onsuccess = () => {
      const proj = getReq.result;
      if (proj) {
        proj.frameCount = frames.length + 1;
        proj.thumbnail = thumbnail || proj.thumbnail;
        proj.updatedAt = Date.now();
        projStore.put(proj);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return frame;
}

export async function deleteFrame(projectId, frameId) {
  const frames = await getFrames(projectId);
  const remaining = frames.filter((f) => f.id !== frameId);
  if (remaining.length === frames.length) return null;

  const newThumb = remaining.length
    ? await blobToThumbnailDataUrl(remaining[remaining.length - 1].blob, 360)
    : null;

  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['frames', 'projects'], 'readwrite');
    tx.objectStore('frames').delete(frameId);
    const projStore = tx.objectStore('projects');
    const getReq = projStore.get(projectId);
    getReq.onsuccess = () => {
      const proj = getReq.result;
      if (proj) {
        proj.frameCount = remaining.length;
        proj.thumbnail = newThumb;
        proj.updatedAt = Date.now();
        projStore.put(proj);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return remaining;
}

export async function deleteLastFrame(projectId) {
  const frames = await getFrames(projectId);
  if (!frames.length) return { removed: null, remaining: [] };
  const last = frames[frames.length - 1];
  const remaining = await deleteFrame(projectId, last.id);
  return { removed: last, remaining: remaining || [] };
}

export async function duplicateFrame(projectId, frameId) {
  const frames = await getFrames(projectId);
  const idx = frames.findIndex((f) => f.id === frameId);
  if (idx === -1) return null;
  const src = frames[idx];
  const copy = {
    id: generateId('frm'),
    projectId,
    order: src.order + 0.5,
    blob: src.blob,
    width: src.width,
    height: src.height,
    createdAt: Date.now(),
  };

  // Re-normalize orders cleanly
  const nextList = [...frames.slice(0, idx + 1), copy, ...frames.slice(idx + 1)];
  nextList.forEach((f, i) => { f.order = i; });

  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['frames', 'projects'], 'readwrite');
    const fStore = tx.objectStore('frames');
    for (const f of nextList) {
      fStore.put(f);
    }
    const projStore = tx.objectStore('projects');
    const getReq = projStore.get(projectId);
    getReq.onsuccess = () => {
      const proj = getReq.result;
      if (proj) {
        proj.frameCount = nextList.length;
        proj.updatedAt = Date.now();
        projStore.put(proj);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return copy;
}
