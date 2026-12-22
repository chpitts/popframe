/**
 * PopFrame Stop Motion Studio — Backend API & Static PWA Server
 * Runs on Node.js (Express) + Firestore Enterprise via Firebase Admin SDK.
 *
 * Features:
 *  - Globally unique device-bound usernames (no login required)
 *  - Public stop-motion movie gallery (anyone can publish, everyone can watch)
 *  - 1-5 star tap-to-rate (no zeroes, 1 rating per device, atomic average scores)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initializeApp, applicationDefault, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/* ==========================================================================
   Firestore Initialization
   ========================================================================== */

const configPath = path.join(__dirname, 'firebase-applet-config.json');
let firebaseConfig = {};
if (fs.existsSync(configPath)) {
  firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

const projectId =
  process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.GCLOUD_PROJECT ||
  firebaseConfig.projectId ||
  'hallowed-cathode-s4flp';

const databaseId = process.env.FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId || 'popframe-db';

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        credential: applicationDefault(),
        projectId,
      });

const db = getFirestore(adminApp, databaseId);

/* ==========================================================================
   Validation & Helpers
   ========================================================================== */

const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{12,64}$/;
const USERNAME_ALLOWED_RE = /^[a-zA-Z0-9 _-]{2,24}$/;
const ALLOWED_MIMES = new Set(['video/mp4', 'video/webm', 'image/gif']);
const CHUNK_CHAR_SIZE = 350_000; // ~262 KB decoded per chunk, safely below 1 MiB Firestore doc limit
const MAX_MEDIA_BYTES = 12 * 1024 * 1024; // 12 MB max published video with audio
const MAX_THUMB_LEN = 140_000;

function normalizeMimeType(raw) {
  return String(raw || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

function getDeviceId(req) {
  const raw = String(req.header('x-device-id') || '').trim();
  if (!DEVICE_ID_RE.test(raw)) return null;
  return raw;
}

function normalizeUsername(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function cleanDisplayName(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function validateUsername(raw) {
  const displayName = cleanDisplayName(raw);
  if (displayName.length < 2 || displayName.length > 24) {
    return { ok: false, error: 'Name must be between 2 and 24 characters.' };
  }
  if (!USERNAME_ALLOWED_RE.test(displayName)) {
    return { ok: false, error: 'Use letters, numbers, spaces, hyphens, or underscores.' };
  }
  const normalizedName = normalizeUsername(displayName);
  if (normalizedName.length < 2) {
    return { ok: false, error: 'Please include at least 2 letters or numbers.' };
  }
  return { ok: true, displayName, normalizedName };
}

function toIsoString(ts) {
  if (!ts) return new Date().toISOString();
  if (typeof ts.toDate === 'function') return ts.toDate().toISOString();
  if (typeof ts === 'string') return ts;
  return new Date(ts).toISOString();
}

function formatPublicVideo(docSnap, deviceId, myRating = null) {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    title: d.title,
    authorName: d.authorName,
    isMine: Boolean(deviceId && d.authorDeviceId === deviceId),
    fps: d.fps,
    frameCount: d.frameCount,
    durationSec: d.durationSec,
    mimeType: d.mimeType,
    hasAudio: Boolean(d.hasAudio),
    thumbnailDataUrl: d.thumbnailDataUrl,
    mediaUrl: `/api/gallery/${encodeURIComponent(docSnap.id)}/media`,
    ratingCount: d.ratingCount || 0,
    averageRating: typeof d.averageRating === 'number' ? d.averageRating : 0,
    myRating: myRating || null,
    createdAt: toIsoString(d.createdAt),
  };
}

/* ==========================================================================
   Express App & Middleware
   ========================================================================== */

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));

// Security headers & CORS for installed GitHub Pages PWA
const ALLOWED_CORS_ORIGINS = new Set(['https://chpitts.github.io']);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Device-Id, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

/* ==========================================================================
   API Routes
   ========================================================================== */

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

/**
 * GET /api/me
 * Returns the claimed unique username for this device (if any).
 */
app.get('/api/me', async (req, res) => {
  try {
    const deviceId = getDeviceId(req);
    if (!deviceId) {
      return res.json({ username: null });
    }
    const snap = await db.collection('devices').doc(deviceId).get();
    if (!snap.exists) {
      return res.json({ username: null });
    }
    const data = snap.data();
    return res.json({ username: data.username || null });
  } catch (err) {
    console.error('GET /api/me error:', err);
    return res.status(500).json({ error: 'Could not load profile right now.' });
  }
});

/**
 * POST /api/username
 * Claims or updates a globally unique username for this device (no login required).
 */
app.post('/api/username', async (req, res) => {
  try {
    const deviceId = getDeviceId(req);
    if (!deviceId) {
      return res.status(400).json({ error: 'Missing valid device identifier.' });
    }

    const check = validateUsername(req.body && req.body.username);
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }
    const { displayName, normalizedName } = check;

    const deviceRef = db.collection('devices').doc(deviceId);
    const targetNameRef = db.collection('usernames').doc(normalizedName);

    const result = await db.runTransaction(async (tx) => {
      const [deviceSnap, targetSnap] = await Promise.all([
        tx.get(deviceRef),
        tx.get(targetNameRef),
      ]);

      if (targetSnap.exists && targetSnap.data().deviceId !== deviceId) {
        return { conflict: true };
      }

      const oldNormalized = deviceSnap.exists ? deviceSnap.data().normalizedName : null;
      if (oldNormalized && oldNormalized !== normalizedName) {
        const oldNameRef = db.collection('usernames').doc(oldNormalized);
        const oldSnap = await tx.get(oldNameRef);
        if (oldSnap.exists && oldSnap.data().deviceId === deviceId) {
          tx.delete(oldNameRef);
        }
      }

      const now = FieldValue.serverTimestamp();
      tx.set(
        targetNameRef,
        {
          displayName,
          normalizedName,
          deviceId,
          createdAt: targetSnap.exists ? targetSnap.data().createdAt : now,
          updatedAt: now,
        },
        { merge: false }
      );

      tx.set(
        deviceRef,
        {
          deviceId,
          username: displayName,
          normalizedName,
          updatedAt: now,
        },
        { merge: false }
      );

      return { conflict: false, username: displayName };
    });

    if (result.conflict) {
      return res.status(409).json({
        error: `"${displayName}" is already taken! Try adding a fun number or word.`,
      });
    }

    return res.json({ username: result.username });
  } catch (err) {
    console.error('POST /api/username error:', err);
    return res.status(500).json({ error: 'Could not save username. Please try again.' });
  }
});

/**
 * GET /api/gallery?sort=newest|top
 * Lists published public gallery stop-motion videos with average scores & caller's rating.
 */
app.get('/api/gallery', async (req, res) => {
  try {
    const deviceId = getDeviceId(req);
    const sort = req.query.sort === 'top' ? 'top' : 'newest';

    // Query latest 60 published movies and sort cleanly in memory when sort=top
    // (avoids needing composite indexes on freshly provisioned databases)
    const snap = await db
      .collection('gallery_videos')
      .orderBy('createdAt', 'desc')
      .limit(60)
      .get();

    const docs = snap.docs;
    const myRatings = new Map();

    if (deviceId && docs.length > 0) {
      const ratingRefs = docs.map((d) =>
        db.collection('gallery_videos').doc(d.id).collection('ratings').doc(deviceId)
      );
      const ratingSnaps = await db.getAll(...ratingRefs);
      for (let i = 0; i < docs.length; i++) {
        if (ratingSnaps[i].exists) {
          myRatings.set(docs[i].id, ratingSnaps[i].data().stars);
        }
      }
    }

    const videos = docs.map((d) => formatPublicVideo(d, deviceId, myRatings.get(d.id)));

    if (sort === 'top') {
      videos.sort((a, b) => {
        if (b.averageRating !== a.averageRating) return b.averageRating - a.averageRating;
        if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    return res.json({ videos });
  } catch (err) {
    console.error('GET /api/gallery error:', err);
    return res.status(500).json({ error: 'Could not load the public gallery.' });
  }
});

/**
 * POST /api/gallery
 * Publishes a stop-motion movie to the public gallery (anyone with a unique username can publish).
 */
app.post('/api/gallery', async (req, res) => {
  try {
    const deviceId = getDeviceId(req);
    if (!deviceId) {
      return res.status(400).json({ error: 'Missing valid device identifier.' });
    }

    const deviceSnap = await db.collection('devices').doc(deviceId).get();
    if (!deviceSnap.exists || !deviceSnap.data().username) {
      return res.status(400).json({
        error: 'Pick your unique creator name before publishing!',
        code: 'USERNAME_REQUIRED',
      });
    }
    const authorName = deviceSnap.data().username;

    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 50) || 'My Stop Motion Movie';
    const fps = Math.max(1, Math.min(30, Math.round(Number(body.fps) || 8)));
    const frameCount = Math.max(1, Math.min(300, Math.round(Number(body.frameCount) || 1)));
    const durationSec = Math.round((frameCount / fps) * 10) / 10;
    const mimeType = normalizeMimeType(body.mimeType);
    const hasAudio = Boolean(body.hasAudio);

    if (!ALLOWED_MIMES.has(mimeType)) {
      return res.status(400).json({ error: 'Unsupported movie format.' });
    }

    const thumbnailDataUrl = String(body.thumbnailDataUrl || '');
    if (
      !thumbnailDataUrl.startsWith('data:image/jpeg;base64,') &&
      !thumbnailDataUrl.startsWith('data:image/png;base64,')
    ) {
      return res.status(400).json({ error: 'Missing valid movie thumbnail.' });
    }
    if (thumbnailDataUrl.length > MAX_THUMB_LEN) {
      return res.status(400).json({ error: 'Thumbnail image is too large.' });
    }

    const mediaBase64 = String(body.mediaBase64 || '').replace(/\s+/g, '');
    if (!mediaBase64 || !/^[A-Za-z0-9+/=]+$/.test(mediaBase64)) {
      return res.status(400).json({ error: 'Invalid movie data.' });
    }

    const decodedBytes = Math.floor((mediaBase64.length * 3) / 4);
    if (decodedBytes <= 0 || decodedBytes > MAX_MEDIA_BYTES) {
      return res.status(413).json({
        error: 'This movie is a bit too big to publish (max 12 MB). Try fewer frames!',
      });
    }

    const chunks = [];
    for (let offset = 0; offset < mediaBase64.length; offset += CHUNK_CHAR_SIZE) {
      chunks.push(mediaBase64.slice(offset, offset + CHUNK_CHAR_SIZE));
    }

    const videoId = `vid_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const videoRef = db.collection('gallery_videos').doc(videoId);
    const now = FieldValue.serverTimestamp();

    // Commit video doc + chunks (split batches cleanly if many chunks)
    const firstBatch = db.batch();
    firstBatch.set(videoRef, {
      id: videoId,
      title,
      authorName,
      authorDeviceId: deviceId,
      fps,
      frameCount,
      durationSec,
      mimeType,
      hasAudio,
      thumbnailDataUrl,
      chunkCount: chunks.length,
      byteSize: decodedBytes,
      ratingSum: 0,
      ratingCount: 0,
      averageRating: 0,
      createdAt: now,
    });
    const FIRST_BATCH_CHUNKS = 20;
    chunks.slice(0, FIRST_BATCH_CHUNKS).forEach((data, index) => {
      const chunkRef = videoRef.collection('chunks').doc(String(index).padStart(4, '0'));
      firstBatch.set(chunkRef, { index, data });
    });
    await firstBatch.commit();

    for (let start = FIRST_BATCH_CHUNKS; start < chunks.length; start += 20) {
      const nextBatch = db.batch();
      chunks.slice(start, start + 20).forEach((data, offset) => {
        const index = start + offset;
        const chunkRef = videoRef.collection('chunks').doc(String(index).padStart(4, '0'));
        nextBatch.set(chunkRef, { index, data });
      });
      await nextBatch.commit();
    }

    const createdSnap = await videoRef.get();
    return res.status(201).json({
      video: formatPublicVideo(createdSnap, deviceId, null),
    });
  } catch (err) {
    console.error('POST /api/gallery error:', err);
    return res.status(500).json({ error: 'Could not publish movie right now. Please try again.' });
  }
});

/**
 * GET /api/gallery/:videoId/media
 * Streams the published movie binary (MP4/WebM/GIF) with HTTP 206 Range support for iOS & Android <video>.
 */
app.get('/api/gallery/:videoId/media', async (req, res) => {
  try {
    const videoId = String(req.params.videoId || '').trim();
    if (!/^vid_[a-zA-Z0-9_-]{8,40}$/.test(videoId)) {
      return res.status(400).send('Invalid video ID');
    }

    const videoRef = db.collection('gallery_videos').doc(videoId);
    const videoSnap = await videoRef.get();
    if (!videoSnap.exists) {
      return res.status(404).send('Movie not found');
    }

    const { mimeType } = videoSnap.data();
    const chunksSnap = await videoRef.collection('chunks').orderBy('index', 'asc').get();
    const base64 = chunksSnap.docs.map((d) => d.data().data).join('');
    const buf = Buffer.from(base64, 'base64');
    const total = buf.length;

    res.setHeader('Content-Type', mimeType || 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    const range = req.headers.range;
    if (range && range.startsWith('bytes=')) {
      const [startStr, endStr] = range.replace(/^bytes=/, '').split('-');
      let start = startStr ? parseInt(startStr, 10) : 0;
      let end = endStr ? parseInt(endStr, 10) : total - 1;
      if (Number.isNaN(start) || start < 0) start = 0;
      if (Number.isNaN(end) || end >= total) end = total - 1;
      if (start > end || start >= total) {
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.status(416).end();
      }
      const slice = buf.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(slice.length));
      return res.send(slice);
    }

    res.setHeader('Content-Length', String(total));
    return res.send(buf);
  } catch (err) {
    console.error('GET /api/gallery/:id/media error:', err);
    return res.status(500).send('Failed to load movie');
  }
});

/**
 * POST /api/gallery/:videoId/rate
 * Submits or updates a 1-5 star rating (no zeroes, strictly 1 rating per device).
 * Atomically recalculates averageRating and ratingCount in Firestore.
 */
app.post('/api/gallery/:videoId/rate', async (req, res) => {
  try {
    const deviceId = getDeviceId(req);
    if (!deviceId) {
      return res.status(400).json({ error: 'Missing valid device identifier.' });
    }

    const videoId = String(req.params.videoId || '').trim();
    if (!/^vid_[a-zA-Z0-9_-]{8,40}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid video ID.' });
    }

    const rawStars = req.body && req.body.stars;
    const stars = Number(rawStars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return res.status(400).json({ error: 'Ratings must be a whole number from 1 to 5 stars.' });
    }

    const videoRef = db.collection('gallery_videos').doc(videoId);
    const ratingRef = videoRef.collection('ratings').doc(deviceId);

    const updated = await db.runTransaction(async (tx) => {
      const [videoSnap, ratingSnap] = await Promise.all([
        tx.get(videoRef),
        tx.get(ratingRef),
      ]);

      if (!videoSnap.exists) {
        return { notFound: true };
      }

      const vData = videoSnap.data();
      let ratingSum = Number(vData.ratingSum) || 0;
      let ratingCount = Number(vData.ratingCount) || 0;

      if (ratingSnap.exists) {
        const prevStars = Number(ratingSnap.data().stars) || 0;
        ratingSum = Math.max(0, ratingSum - prevStars) + stars;
      } else {
        ratingSum += stars;
        ratingCount += 1;
      }

      const averageRating =
        ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 100) / 100 : 0;

      tx.set(ratingRef, {
        deviceId,
        stars,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(videoRef, {
        ratingSum,
        ratingCount,
        averageRating,
      });

      return {
        notFound: false,
        videoId,
        myRating: stars,
        ratingCount,
        averageRating,
      };
    });

    if (updated.notFound) {
      return res.status(404).json({ error: 'Movie not found.' });
    }

    return res.json(updated);
  } catch (err) {
    console.error('POST /api/gallery/:id/rate error:', err);
    return res.status(500).json({ error: 'Could not save your rating right now.' });
  }
});

/**
 * DELETE /api/gallery/:videoId
 * Lets the publishing device remove its own movie from the public gallery.
 */
app.delete('/api/gallery/:videoId', async (req, res) => {
  try {
    const deviceId = getDeviceId(req);
    if (!deviceId) {
      return res.status(400).json({ error: 'Missing valid device identifier.' });
    }

    const videoId = String(req.params.videoId || '').trim();
    if (!/^vid_[a-zA-Z0-9_-]{8,40}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid video ID.' });
    }

    const videoRef = db.collection('gallery_videos').doc(videoId);
    const videoSnap = await videoRef.get();
    if (!videoSnap.exists) {
      return res.status(404).json({ error: 'Movie not found.' });
    }

    if (videoSnap.data().authorDeviceId !== deviceId) {
      return res.status(403).json({ error: 'Only the creator can remove this movie.' });
    }

    const [chunksSnap, ratingsSnap] = await Promise.all([
      videoRef.collection('chunks').get(),
      videoRef.collection('ratings').get(),
    ]);

    const batch = db.batch();
    chunksSnap.docs.forEach((d) => batch.delete(d.ref));
    ratingsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(videoRef);
    await batch.commit();

    return res.json({ deleted: true, videoId });
  } catch (err) {
    console.error('DELETE /api/gallery/:id error:', err);
    return res.status(500).json({ error: 'Could not delete movie.' });
  }
});

/* ==========================================================================
   Static PWA Assets
   ========================================================================== */

// Never expose server/config files as static downloads
const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/bun.lockb',
  '/firebase-applet-config.json',
  '/firebase-blueprint.json',
  '/firestore.rules',
  '/.firebaserc',
  '/.gitignore',
  '/.gcloudignore',
  '/README.md',
]);

app.use((req, res, next) => {
  if (BLOCKED_FILES.has(req.path) || req.path.startsWith('/.')) {
    return res.status(404).send('Not found');
  }
  return next();
});

app.use(
  express.static(__dirname, {
    index: 'index.html',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

/* ==========================================================================
   Start Server
   ========================================================================== */

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`PopFrame Studio listening at http://localhost:${PORT}`);
});
