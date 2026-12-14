/**
 * GestureController — MediaPipe HandLandmarker wrapper + gesture state machine.
 *
 *  Events (via `on(type, cb)`):
 *   'rotate' { velocity }            continuous, BROWSE mode — palm horizontal speed (screen-widths/s)
 *   'pinch'  { x, y }                discrete,  BROWSE mode — thumb/index pinch (edge-triggered)
 *   'fist'   {}                      discrete,  ANY mode    — fist held still for ~0.5 s (spread / gather, or close a card)
 *   'status' { hands, posture, gesture, fps, cooldown }   UI feedback, every frame (throttled)
 *
 *  Robustness:
 *   - COOLDOWN (default 900 ms) after a pinch → no double triggers
 *   - pinch uses hysteresis (enter < 0.32, release > 0.5) + N-frame confirmation
 *   - two hands visible → nothing fires (ambiguous)
 *   - mode gating: gestures only act while browsing; with a card open they are ignored
 *     (the card is closed / switched with mouse, touch or keyboard)
 */
import {
  LM,
  mirrorLandmarks,
  palmCenter,
  pinchRatio,
  isFist,
  isOpenPalm,
} from './geometry.js';

const WASM_BASE = '/mediapipe/wasm'; // self-hosted by scripts/copy-mediapipe-wasm.mjs
const WASM_CDN_FALLBACK = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const DEFAULTS = {
  cooldownMs: 900,
  pinchEnter: 0.32,
  pinchExit: 0.5,
  pinchConfirmFrames: 2,
  rotateDeadzone: 0.12,          // screen-widths / second
  zoneInner: 0.36,               // palm x < zoneInner (or > 1 − zoneInner) → "joystick" rotation
  zoneMaxSpeed: 0.9,             // equivalent hand speed at the frame edge
  zoneMinSpeed: 0.3,             // equivalent hand speed just inside the zone
  zoneConfirmFrames: 3,
  fistHoldMs: 500,
  historyMs: 450,
};

export class GestureController {
  /**
   * @param {{ video: HTMLVideoElement, canvas: HTMLCanvasElement, options?: Partial<typeof DEFAULTS> }} cfg
   */
  constructor({ video, canvas, options = {}, lowSpec = false }) {
    this.video = video;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = { ...DEFAULTS, ...options };
    this.lowSpec = lowSpec;
    this.lastDetectAt = 0;

    this.listeners = new Map();
    this.mode = 'browse';
    this.running = false;
    this.landmarker = null;
    this.drawingUtils = null;
    this.HandLandmarker = null;
    this.stream = null;
    this.rafId = 0;
    this.lastVideoTime = -1;

    this._resetTracking();
    this.lastDiscreteAt = -Infinity;
    this._fps = { frames: 0, last: performance.now(), value: 0 };
    this._lastStatusAt = 0;
  }

  /* ------------------------------------------------------------ events */
  on(type, cb) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(cb);
    return () => this.listeners.get(type)?.delete(cb);
  }
  emit(type, payload) {
    this.listeners.get(type)?.forEach((cb) => cb(payload));
  }

  /**
   * Low-spec: 320×240 camera, hand detection throttled to ~15 Hz.
   * The velocity window widens automatically (see _velocityX).
   */
  setLowSpec(on) {
    this.lowSpec = !!on;
    const track = this.stream?.getVideoTracks()[0];
    track?.applyConstraints(this._videoConstraints()).catch(() => {});
  }

  _videoConstraints() {
    return this.lowSpec
      ? { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user', frameRate: { ideal: 15, max: 20 } }
      : { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 30 } };
  }

  /** 'browse' (tree navigation) | 'modal' (wish card open) */
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.history = [];             // never let motion leak across modes
    this.pinch.active = false;
    this.pinch.frames = 0;
  }

  _resetTracking() {
    this.history = [];             // [{x, y, t}] palm centre samples
    this.vxSmoothed = 0;
    this.pinch = { active: false, frames: 0, released: true };
    this.zone = null;              // 'left' | 'right' | null (joystick rotation zone)
    this.zoneFrames = 0;
    this.fist = { since: 0, misses: 0, armed: true };
  }

  /**
   * Fist held for fistHoldMs fires once; the hand must open again before the next one.
   * Works with a card open too (it closes the card).
   * @returns {boolean} true while a fist is being held
   */
  _trackFist(lm, now) {
    const f = this.fist;
    if (isFist(lm)) {
      f.misses = 0;
      if (!f.since) f.since = now;
      if (f.armed && now - f.since >= this.opts.fistHoldMs && this._cooldownReady(now)) {
        f.armed = false;
        this._fireDiscrete('fist', {}, now);
      }
      return true;
    }
    if (++f.misses >= 3) { // a few frames of tolerance for flickering detection
      f.since = 0;
      f.armed = true;
    }
    return false;
  }

  _cooldownReady(now) {
    return now - this.lastDiscreteAt >= this.opts.cooldownMs;
  }
  _fireDiscrete(type, payload, now) {
    this.lastDiscreteAt = now;
    this.emit(type, payload);
  }

  /* ------------------------------------------------------------ lifecycle */
  async init() {
    if (this.landmarker) return;
    const vision = await import('@mediapipe/tasks-vision');
    const { FilesetResolver, HandLandmarker, DrawingUtils } = vision;
    this.HandLandmarker = HandLandmarker;

    let fileset;
    try {
      fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
    } catch {
      fileset = await FilesetResolver.forVisionTasks(WASM_CDN_FALLBACK);
    }

    const make = (delegate) =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5,
      });
    try {
      this.landmarker = await make('GPU');
    } catch (e) {
      console.warn('[gesture] GPU delegate unavailable, falling back to CPU', e);
      this.landmarker = await make('CPU');
    }
    this.drawingUtils = new DrawingUtils(this.ctx);
  }

  async start() {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      const err = new Error('getUserMedia not supported');
      err.code = 'unsupported';
      throw err;
    }
    // Ask for the camera first so the permission prompt appears immediately.
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: this._videoConstraints(),
        audio: false,
      });
    } catch (e) {
      const err = new Error(e.message);
      err.code = e.name === 'NotAllowedError' ? 'denied' : 'camera';
      throw err;
    }
    try {
      await this.init();
    } catch (e) {
      this._stopStream();
      const err = new Error(e.message);
      err.code = 'model';
      throw err;
    }

    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play();
    await new Promise((r) => (this.video.readyState >= 2 ? r() : this.video.addEventListener('loadeddata', r, { once: true })));

    this.canvas.width = this.video.videoWidth || 640;
    this.canvas.height = this.video.videoHeight || 480;
    this._resetTracking();
    this.running = true;
    this.lastVideoTime = -1;
    this._loop();
  }

  _stopStream() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this._stopStream();
    if (this.video) this.video.srcObject = null;
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this._resetTracking();
    this.emit('rotate', { velocity: 0 });
    this.emit('status', { hands: 0, posture: 'none', gesture: 'idle', fps: 0, cooldown: 0 });
  }

  destroy() {
    this.stop();
    this.landmarker?.close();
    this.landmarker = null;
    this.listeners.clear();
  }

  /* ------------------------------------------------------------ main loop */
  _loop = () => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this._loop);
    const v = this.video;
    if (v.readyState < 2 || v.currentTime === this.lastVideoTime) return;
    const now = performance.now();
    if (this.lowSpec && now - this.lastDetectAt < 66) return; // ~15 Hz inference
    this.lastVideoTime = v.currentTime;
    this.lastDetectAt = now;

    let result;
    try {
      result = this.landmarker.detectForVideo(v, now);
    } catch (e) {
      console.warn('[gesture] detect failed', e);
      return;
    }
    this._tickFps(now);
    this._draw(result);
    this._process(result.landmarks || [], now);
  };

  _tickFps(now) {
    const f = this._fps;
    f.frames++;
    if (now - f.last >= 1000) {
      f.value = Math.round((f.frames * 1000) / (now - f.last));
      f.frames = 0;
      f.last = now;
    }
  }

  /* ------------------------------------------------------------ drawing */
  _draw(result) {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // rotation zones (canvas is CSS-mirrored, so the user's LEFT is the raw RIGHT side)
    if (this.mode === 'browse') {
      const w = canvas.width, h = canvas.height, edge = this.opts.zoneInner * w;
      const activeRaw = this.zoneFrames >= 2 ? (this.zone === 'left' ? 'right' : this.zone === 'right' ? 'left' : null) : null;
      ctx.fillStyle = 'rgba(234,201,130,0.16)';
      if (activeRaw === 'left') ctx.fillRect(0, 0, edge, h);
      if (activeRaw === 'right') ctx.fillRect(w - edge, 0, edge, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(edge, 0); ctx.lineTo(edge, h);
      ctx.moveTo(w - edge, 0); ctx.lineTo(w - edge, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!result.landmarks?.length) return;
    const color = this.pinch.active ? '#eac982' : this.fist?.since ? '#f5c798' : '#a9d8b8';
    for (const lm of result.landmarks) {
      this.drawingUtils.drawConnectors(lm, this.HandLandmarker.HAND_CONNECTIONS, { color, lineWidth: 3 });
      this.drawingUtils.drawLandmarks(lm, { color: '#ffffff', fillColor: color, lineWidth: 1, radius: 3 });
    }
    // highlight thumb & index tips (the pinch pair)
    for (const lm of result.landmarks) {
      for (const id of [LM.THUMB_TIP, LM.INDEX_TIP]) {
        ctx.beginPath();
        ctx.arc(lm[id].x * canvas.width, lm[id].y * canvas.height, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#eac982';
        ctx.fill();
      }
    }
  }

  /* ------------------------------------------------------------ gesture logic */
  _process(rawHands, now) {
    const hands = rawHands.map(mirrorLandmarks); // user-perspective coordinates
    let gesture = 'idle';
    let posture = 'none';

    // ---------- no hands: decay everything
    if (hands.length === 0) {
      this._resetTracking();
      this.emit('rotate', { velocity: 0 });
      this._status(now, 0, posture, gesture);
      return;
    }

    // ---------- TWO hands: ambiguous → do nothing until only one hand is visible
    if (hands.length >= 2) {
      this.history = [];
      this.pinch.active = false;
      this.pinch.frames = 0;
      this.zone = null;
      this.zoneFrames = 0;
      this.emit('rotate', { velocity: 0 });
      this._status(now, hands.length, 'two_hands', 'two_hands');
      return;
    }

    // ---------- card open: gestures are paused (use mouse / touch / keyboard on the card)
    if (this.mode !== 'browse') {
      const fist = this._trackFist(hands[0], now);
      this.history = [];
      this.vxSmoothed = 0;
      this.pinch = { active: false, frames: 0, released: false }; // fingers must open again before the next pinch counts
      this.emit('rotate', { velocity: 0 });
      this._status(now, 1, fist ? 'fist' : 'none', fist ? 'fist' : 'paused');
      return;
    }

    // ---------- ONE hand
    const lm = hands[0];
    const palm = palmCenter(lm);
    posture = isFist(lm) ? 'fist' : isOpenPalm(lm) ? 'open' : 'other';
    const holdingFist = this._trackFist(lm, now);

    // palm-centre history for velocity estimation
    this.history.push({ x: palm.x, y: palm.y, t: now });
    while (this.history.length && now - this.history[0].t > this.opts.historyMs) this.history.shift();
    const vx = this._velocityX(now);
    this.vxSmoothed += (vx - this.vxSmoothed) * 0.35; // EMA smoothing

    // ---- pinch state machine with hysteresis + confirmation frames
    const ratio = pinchRatio(lm);
    if (!this.pinch.active) {
      if (ratio > this.opts.pinchExit) this.pinch.released = true;
      this.pinch.frames = ratio < this.opts.pinchEnter && posture !== 'fist' ? this.pinch.frames + 1 : 0;
      if (this.pinch.frames >= this.opts.pinchConfirmFrames) {
        this.pinch.active = true;
        const handStill = Math.abs(this.vxSmoothed) < 0.6;
        if (this.pinch.released && handStill && this._cooldownReady(now)) {
          const mid = { x: (lm[LM.THUMB_TIP].x + lm[LM.INDEX_TIP].x) / 2, y: (lm[LM.THUMB_TIP].y + lm[LM.INDEX_TIP].y) / 2 };
          this._fireDiscrete('pinch', mid, now);
        }
        this.pinch.released = false;
      }
    } else if (ratio > this.opts.pinchExit) {
      this.pinch.active = false;
      this.pinch.frames = 0;
      this.pinch.released = true;
    }
    if (this.pinch.active) posture = 'pinch';

    // ---- continuous rotation (not while pinching)
    if (!this.pinch.active) {
      // (a) hand MOVING left/right → speed follows the hand
      const moving = Math.abs(this.vxSmoothed) > this.opts.rotateDeadzone ? this.vxSmoothed : 0;
      // (b) open palm HELD on the left/right side of the frame → steady spin ("joystick")
      const zoneV = this._zoneVelocity(palm.x, posture);
      const v = Math.abs(moving) >= Math.abs(zoneV) ? moving : zoneV;
      this.emit('rotate', { velocity: v });
      if (v !== 0) gesture = v > 0 ? 'rotate_right' : 'rotate_left';
    } else {
      this.emit('rotate', { velocity: 0 });
      gesture = 'pinch';
    }
    if (holdingFist && gesture === 'idle') gesture = 'fist';

    this._status(now, 1, posture, gesture);
  }

  /**
   * Joystick-style rotation: an open palm held in the left / right part of the frame spins the
   * tree that way; the further out, the faster. Needs a few consecutive frames so a hand merely
   * passing through the zone doesn't trigger it.
   */
  _zoneVelocity(x, posture) {
    const { zoneInner, zoneMaxSpeed, zoneMinSpeed, zoneConfirmFrames } = this.opts;
    let side = null;
    if (posture === 'open' || posture === 'other') {
      if (x < zoneInner) side = 'left';
      else if (x > 1 - zoneInner) side = 'right';
    }
    this.zoneFrames = side && side === this.zone ? this.zoneFrames + 1 : side ? 1 : 0;
    this.zone = side;
    if (!side || this.zoneFrames < (this.lowSpec ? 2 : zoneConfirmFrames)) return 0;
    const depth = Math.min(1, (side === 'left' ? zoneInner - x : x - (1 - zoneInner)) / (zoneInner - 0.05));
    const speed = zoneMinSpeed + (zoneMaxSpeed - zoneMinSpeed) * depth;
    return side === 'left' ? -speed : speed;
  }

  /** Least-squares slope of x(t) over the last ~150 ms → screen-widths per second. */
  _velocityX(now) {
    const pts = this.history.filter((p) => now - p.t <= (this.lowSpec ? 260 : 150));
    if (pts.length < 3) return 0;
    const n = pts.length;
    let st = 0, sx = 0, stt = 0, stx = 0;
    for (const p of pts) {
      const t = (p.t - pts[0].t) / 1000;
      st += t; sx += p.x; stt += t * t; stx += t * p.x;
    }
    const den = n * stt - st * st;
    return den > 1e-9 ? (n * stx - st * sx) / den : 0;
  }

  _status(now, hands, posture, gesture) {
    if (now - this._lastStatusAt < 100 && gesture === this._lastGesture) return; // ~10 Hz to keep Vue cheap
    this._lastStatusAt = now;
    this._lastGesture = gesture;
    const remaining = Math.max(0, this.opts.cooldownMs - (now - this.lastDiscreteAt));
    this.emit('status', { hands, posture, gesture, fps: this._fps.value, cooldown: remaining / this.opts.cooldownMs });
  }
}
