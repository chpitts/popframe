/**
 * PopFrame Camera Controller
 * Manages camera enumeration, back/front/lens switching, and crisp still-frame capture.
 * IMPORTANT: Requests video-only (audio: false) so iOS Safari keeps the mic free for voice commands.
 */

export class CameraController {
  constructor(videoEl) {
    this.videoEl = videoEl;
    this.stream = null;
    this.devices = [];
    this.currentDeviceId = null;
    this.isFrontCamera = false;
    this.demoMode = false;
    this.demoFrameNum = 0;
  }

  async start(deviceId = null) {
    this.stop();
    this.demoMode = false;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera API is unavailable. Make sure you opened PopFrame over HTTPS.');
    }

    const videoConstraints = deviceId
      ? {
          deviceId: { exact: deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }
      : {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        };

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
    } catch (err) {
      // Fallback to basic video: true if exact/ideal constraints failed
      if (deviceId) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { ideal: deviceId } },
          audio: false,
        });
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
    }

    this.stream = stream;
    this.videoEl.srcObject = stream;
    this.videoEl.setAttribute('playsinline', 'true');
    this.videoEl.muted = true;

    await new Promise((resolve) => {
      const done = () => resolve();
      if (this.videoEl.readyState >= 2) {
        done();
      } else {
        this.videoEl.onloadedmetadata = done;
      }
    });
    await this.videoEl.play().catch(() => {});

    const track = stream.getVideoTracks()[0];
    const settings = track && track.getSettings ? track.getSettings() : {};
    this.currentDeviceId = settings.deviceId || deviceId || null;

    const label = (track && track.label) || '';
    this.isFrontCamera =
      settings.facingMode === 'user' || /front|user|facetime/i.test(label);

    await this.refreshDevices();
    return {
      devices: this.devices,
      currentDeviceId: this.currentDeviceId,
      isFrontCamera: this.isFrontCamera,
    };
  }

  async refreshDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      this.devices = [];
      return this.devices;
    }
    const all = await navigator.mediaDevices.enumerateDevices();
    const vids = all.filter((d) => d.kind === 'videoinput');
    this.devices = vids.map((d, idx) => ({
      deviceId: d.deviceId,
      label: this._formatCameraLabel(d.label, idx, vids.length),
      rawLabel: d.label || '',
    }));

    if (!this.currentDeviceId && this.devices.length) {
      this.currentDeviceId = this.devices[0].deviceId;
    }
    return this.devices;
  }

  _formatCameraLabel(rawLabel, idx, total) {
    if (!rawLabel) {
      if (total === 2) return idx === 0 ? 'Camera 1 (Front/Main)' : 'Camera 2 (Back)';
      return `Camera ${idx + 1}`;
    }
    // Strip ugly USB hardware IDs like "(046d:0825)"
    const cleaned = rawLabel.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*/gi, '').trim();
    if (/back|rear|environment/i.test(cleaned)) {
      if (/ultra\s*wide/i.test(cleaned)) return 'Back Ultra-Wide';
      if (/telephoto/i.test(cleaned)) return 'Back Zoom';
      return cleaned.length > 26 ? 'Back Camera' : cleaned;
    }
    if (/front|user|facetime/i.test(cleaned)) {
      return cleaned.length > 26 ? 'Front Camera' : cleaned;
    }
    return cleaned.length > 28 ? `${cleaned.slice(0, 26)}…` : cleaned;
  }

  async switchToNextCamera() {
    if (this.devices.length < 2) return null;
    const idx = this.devices.findIndex((d) => d.deviceId === this.currentDeviceId);
    const next = this.devices[(idx + 1) % this.devices.length];
    return this.start(next.deviceId);
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
  }

  enableDemoMode() {
    this.stop();
    this.demoMode = true;
    this.demoFrameNum = 0;
  }

  /**
   * Captures the current live video frame (or animated demo toy scene if in demo mode) as a JPEG Blob.
   */
  async captureFrame() {
    const canvas = document.createElement('canvas');

    if (this.demoMode) {
      const width = 960;
      const height = 540;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      this._drawDemoScene(ctx, width, height, this.demoFrameNum++);
      const blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
      );
      return { blob, width, height };
    }

    if (!this.videoEl || !this.videoEl.videoWidth) {
      throw new Error('Camera is not ready yet');
    }

    const vw = this.videoEl.videoWidth;
    const vh = this.videoEl.videoHeight;
    // Keep frames crisp while staying fast & compact in IndexedDB (max 1280px)
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const width = Math.max(2, Math.round((vw * scale) / 2) * 2);
    const height = Math.max(2, Math.round((vh * scale) / 2) * 2);

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (this.isFrontCamera) {
      // Mirror front camera capture so it matches preview
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(this.videoEl, 0, 0, width, height);

    const blob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86)
    );
    return { blob, width, height };
  }

  _drawDemoScene(ctx, w, h, step) {
    // Sunny stop-motion tabletop demo scene (used only when no webcam/camera is available)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#8BE9FD');
    grad.addColorStop(0.65, '#FFF5CC');
    grad.addColorStop(0.65, '#E9C46A');
    grad.addColorStop(1, '#F4A261');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Clouds
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const cx = ((step * 35) % (w + 200)) - 100;
    ctx.beginPath();
    ctx.arc(cx, 95, 36, 0, Math.PI * 2);
    ctx.arc(cx + 35, 85, 44, 0, Math.PI * 2);
    ctx.arc(cx + 75, 95, 32, 0, Math.PI * 2);
    ctx.fill();

    // Bouncing toy rocket / dino block moving across stage
    const rx = 110 + ((step * 62) % (w - 220));
    const ry = h * 0.62 - Math.abs(Math.sin(step * 0.7)) * 120;

    // Shadow
    ctx.fillStyle = 'rgba(35,48,68,0.18)';
    ctx.beginPath();
    ctx.ellipse(rx, h * 0.68, 48, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute colorful clay robot/block character
    ctx.fillStyle = '#F25C54';
    ctx.beginPath();
    ctx.roundRect(rx - 44, ry - 86, 88, 86, 22);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(rx - 16, ry - 52, 12, 0, Math.PI * 2);
    ctx.arc(rx + 16, ry - 52, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#233044';
    ctx.beginPath();
    ctx.arc(rx - 13, ry - 52, 6, 0, Math.PI * 2);
    ctx.arc(rx + 19, ry - 52, 6, 0, Math.PI * 2);
    ctx.fill();

    // Smile
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(rx, ry - 32, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Frame stamp (bottom-left so it never overlaps top voice pill)
    ctx.fillStyle = 'rgba(35,48,68,0.68)';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`DEMO STAGE · SHOT ${step + 1}`, 24, h - 22);
  }
}
