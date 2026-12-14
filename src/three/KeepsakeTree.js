/**
 * KeepsakeTree — the "Winter Keepsakes" particle Christmas tree with wishes hung on it.
 *
 *  - Every wish is an item on the tree: a polaroid (wish with a photo) or a 3D prop ornament.
 *  - Two states: gathered into the tree (0) and scattered into rings around it (1).
 *    Click empty space / setScattered() switches; everything swirls between the two.
 *  - Focusing an item flies it in front of the camera (the UI shows the wish text beside it)
 *    while the rest of the tree dims.
 *  - Input: drag to rotate (with inertia), wheel / two-finger pinch to zoom, click / tap to pick,
 *    plus gesture velocity and "nearest item to a screen point" for hand control.
 *
 * Vue only talks to it through the public methods (see the bottom of the class).
 */
import { focusLayout } from './focusLayout.js';
import * as THREE from 'three';
import { OBB } from 'three/examples/jsm/math/OBB.js';
import { OrnamentFactory } from './ornaments.js';
import { ORNAMENT_COLORS, POLAROID } from '../constants.js';
import {
  TAU, BASE_Y, HEIGHT, LOOK_Y, BLOOM_LAYER, BACKGROUND, easeIO, crownRadius,
  createPineMaterial, createPineGeometry, createBeadMaterial, createBeadGeometry, createGarland,
  createGroundRing, createDust, createSnowfall, addLights, createEnvironment, createStar, createGifts,
  createBaubles, supportsHalfFloatBloom, createBloom,
} from './treeParts.js';

const { clamp, lerp, damp, degToRad } = THREE.MathUtils;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const BASE_FOV = 14.44;
const CARD_SWIRL_DELAY = 0.55;
const PAPER = '#a78452';
const INK = '#25190e';
const SIDE_COLORS = [0x947143, 0xa78452, 0xb08a56];
const CAPTION_FONT = '"Winter Serif", "Noto Serif SC", "Noto Serif Thai", "Songti SC", Georgia, serif';
const FOCUS_RES = { w: 512, h: 672 };

/** Wash colour for the background while an item is focused (a dark tint of its main colour). */
function washFrom(color, amount = 0.34) {
  return new THREE.Color(0x281e12).lerp(color, amount).multiplyScalar(0.55);
}

/**
 * Bucketed list of blockers (OBBs) by height, so particle carving and bauble placement only test
 * the few items near a point instead of every item on the tree.
 */
function blockerIndex(list) {
  const buckets = new Map();
  for (const b of list) {
    const r = b.halfSize.length();
    for (let y = Math.floor(b.center.y - r); y <= Math.floor(b.center.y + r); y++) {
      if (!buckets.has(y)) buckets.set(y, []);
      buckets.get(y).push(b);
    }
  }
  const near = (y) => buckets.get(Math.floor(y)) || [];
  return {
    containsPoint: (p) => near(p.y).some((b) => b.containsPoint(p)),
    intersectsSphere: (s) => near(s.center.y).some((b) => b.intersectsSphere(s)) || near(s.center.y + s.radius).some((b) => b.intersectsSphere(s)),
  };
}

export class KeepsakeTree {
  /**
   * @param {HTMLElement} container
   * @param {{ onItemClick?: (i:number)=>void, onBackgroundClick?: ()=>void, onHover?: (info:{index:number,x:number,y:number}|null)=>void, onFps?: (fps:number)=>void }} callbacks
   * @param {{ lowSpec?: boolean }} options
   */
  constructor(container, callbacks = {}, options = {}) {
    this.container = container;
    this.cb = callbacks;
    this.lowSpec = !!options.lowSpec;
    this.isMobile = window.matchMedia('(max-width: 850px)').matches || /Mobi|Android/i.test(navigator.userAgent);
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.items = [];
    this.wishes = [];
    this._fps = { frames: 0, since: performance.now() };
    this._lastRenderAt = 0;
    this._loadQueue = [];
    this._loading = 0;
    this._disposed = false;

    this._initRenderer();
    this._initScene();
    this._initState();
    this._bindEvents();
    this._resize();
    this.renderer.setAnimationLoop(this._tick);
  }

  /* ================================================================ setup */
  _initRenderer() {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.03;
    r.domElement.style.display = 'block';
    r.domElement.style.width = '100%';
    r.domElement.style.height = '100%';
    r.domElement.style.touchAction = 'none';
    this.container.appendChild(r.domElement);
    this.renderer = r;
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 1.6, 0.1, 320);
    this.camera.position.set(0, 3.5, 95);
    this.camera.lookAt(0, LOOK_Y, 0);
    this.instancing = r.capabilities.isWebGL2 || r.extensions.has('ANGLE_instanced_arrays');
    this.canBloom = supportsHalfFloatBloom(r);
  }

  _initScene() {
    const scene = new THREE.Scene();
    this.scene = scene;
    this.envTarget = createEnvironment(this.renderer);
    scene.environment = this.envTarget.texture;

    // focused items are drawn last, on top, without bloom, with their own soft light
    this.focusScene = new THREE.Scene();
    this.focusScene.environment = this.envTarget.texture;
    this.focusScene.add(new THREE.AmbientLight(0xffffff, 1.45));
    const fl = new THREE.DirectionalLight(0xfff1dc, 0.9);
    fl.position.set(3, 6, 8);
    this.focusScene.add(fl);

    this.tree = new THREE.Group(); // spins
    this.itemGroup = new THREE.Group();
    this.decor = new THREE.Group();
    this.tree.add(this.decor, this.itemGroup);

    this.pineMaterial = createPineMaterial();
    this.beadMaterial = createBeadMaterial();
    this.garlandMaterial = createBeadMaterial({ garland: true });
    this.pine = new THREE.Points(new THREE.BufferGeometry(), this.pineMaterial);
    this.beads = new THREE.Points(new THREE.BufferGeometry(), this.beadMaterial);
    this.pine.frustumCulled = this.beads.frustumCulled = false;
    this.beads.layers.enable(BLOOM_LAYER);
    this.garland = createGarland(this.garlandMaterial);

    const { gifts, update: updateGifts } = createGifts();
    this.gifts = gifts;
    this.updateGifts = updateGifts;
    this.giftMeshes = gifts.flatMap((g) => g.children);
    for (const m of this.giftMeshes) m.layers.enable(BLOOM_LAYER);
    this.giftBlockers = gifts.map((g) => {
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g);
      const o = new OBB();
      box.getCenter(o.center);
      box.getSize(o.halfSize).multiplyScalar(0.5);
      return o;
    });

    this.baubles = createBaubles(this.decor, this.instancing);
    const star = createStar(BASE_Y + HEIGHT);
    this.star = star;
    this.decor.add(star.star, star.extras, ...gifts);
    this.tree.add(this.pine, this.beads, this.garland);

    this.spot = new THREE.SpotLight(0xffca80, 5.5, HEIGHT + 3, 0.68, 0.96, 2);
    this.spot.position.copy(star.star.position);
    this.spot.target.position.y = BASE_Y;
    this.spot.layers.enable(BLOOM_LAYER);
    this.tree.add(this.spot, this.spot.target);

    this.ring = createGroundRing();
    this.dust = createDust(this.lowSpec);
    this.snowfall = createSnowfall(this.lowSpec);
    this.snowfall.material.uniforms.uPixelRatio.value = this._pixelRatio();
    scene.add(this.tree, this.ring, this.dust);
    addLights(scene);

    this.factory = new OrnamentFactory();
    this.bloom = this.canBloom
      ? createBloom(this.renderer, scene, this.camera, () => this._occluders)
      : null;
    this._occluders = [];
    this._rebuildFoliage([]);
    this.baubles.relayout(this.giftBlockers);
  }

  _initState() {
    this.mix = 0;            // scatter amount actually shown (0 tree … 1 rings)
    this.mixTarget = 0;
    this.mixDuration = 2.4;  // seconds for a full switch
    this.focusIndex = -1;
    this.hoverIndex = -1;
    this.focusQuick = 0;     // fast focus blend (camera framing)
    this.focusDim = 0;       // slow focus blend (dimming, wash)
    this.orbitAng = 0;
    this.time = 0;
    this.startedAt = null;   // intro camera move starts when the opening plays
    this.autoRot = 0;
    this.dragRot = 0;
    this.dragVel = 0;
    this.gestureVel = 0;
    this.gestureVelSmoothed = 0;
    this.tiltTarget = 0;
    this.zoomTarget = 0;
    this.zoom = 0;
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    this.pulse = 0;          // bloom / star pulse when the state flips
    this.fov = BASE_FOV;
    this.lastTreeRotY = 0;
    this.lastFrame = performance.now();
    this.wash = BACKGROUND.clone();
    this.pointers = new Map();
    this.drag = null;
  }

  /* ================================================================ foliage */
  _counts() {
    if (this.lowSpec) return { pine: 8200, beads: 1100 };
    return this.isMobile ? { pine: 11800, beads: 1520 } : { pine: 19100, beads: 2660 };
  }

  /** (Re)generate needles and bead lights around the current items. */
  _rebuildFoliage(itemBlockers) {
    const idx = blockerIndex([...itemBlockers]);
    const { pine, beads } = this._counts();
    const oldPine = this.pine.geometry, oldBeads = this.beads.geometry;
    this.pine.geometry = createPineGeometry(pine, [idx]);
    this.beads.geometry = createBeadGeometry(beads, [idx]);
    oldPine.dispose();
    oldBeads.dispose();
    const size = this.lowSpec ? 1.25 : 1;
    this.pineMaterial.uniforms.uSize.value = size;
    this.beadMaterial.uniforms.uSize.value = size;
  }

  /* ================================================================ items */
  /**
   * Hang the wishes on the tree. Newest first = highest on the tree.
   * @param {Array<{_id:string, nickname:string, ornamentType:string, photo?:{src:string}, createdAt:string}>} wishes
   */
  setWishes(wishes) {
    const keep = this.focusIndex >= 0 ? this.items[this.focusIndex]?.id : null;
    this._clearItems();
    this.wishes = wishes;
    const n = wishes.length;
    if (!n) {
      this._rebuildFoliage([]);
      this.baubles.relayout(this.giftBlockers);
      return;
    }

    // size adapts to the count so the tree never gets crowded
    const width = clamp(Math.sqrt(190 / n), 0.55, 1.65);
    const texScale = n <= 40 ? 1 : n <= 150 ? 0.5 : 0.375;
    const rand = (i) => ((Math.sin(i * 12.9898 + 4.1414) * 43758.5453) % 1 + 1) % 1;
    const placed = [];       // OBBs of placed items
    const blockers = [...this.giftBlockers];
    const probe = new OBB();
    const m4 = new THREE.Matrix4();
    const tmp = new THREE.Object3D();
    tmp.rotation.order = 'YXZ';

    // ring layout for the scattered state; consecutive wishes get far-apart slots (golden-ratio shuffle)
    const orbitW = clamp(Math.sqrt(300 / n), 0.9, 2.4);
    const slotOf = Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => ((a * 0.6180339887) % 1) - ((b * 0.6180339887) % 1))
      .reduce((acc, item, rank) => ((acc[item] = rank), acc), []);
    const ringSlots = [];
    for (let k = 0, left = n; left > 0; k++) {
      const r = 11.2 + k * 5;
      const cap = Math.max(6, Math.floor((TAU * r) / (orbitW * 1.45)));
      const take = Math.min(cap, left);
      for (let j = 0; j < take; j++) ringSlots.push({ r, a: (j / take) * TAU + k * 0.5 + (k % 2 ? Math.PI / take : 0.3), k });
      left -= take;
    }

    const U0 = 0.16, U1 = 0.92; // distance from the apex (fraction of height): top … bottom
    wishes.forEach((wish, i) => {
      const isCard = wish.ornamentType === POLAROID && wish.photo?.src;
      const f = (i + 0.5) / n;
      const u = Math.sqrt(U0 * U0 + (U1 * U1 - U0 * U0) * f); // uniform area density on the cone
      const t = 1 - u;
      const y = BASE_Y + t * HEIGHT;
      const angle0 = i * GOLDEN + 0.6 + (rand(i) - 0.5) * 0.3;
      const size = width * (0.9 + rand(i + 7) * 0.25) * (0.85 + 0.3 * u);

      let item;
      if (isCard) {
        const E = size, F = (E * 0.72) / 0.55, B = (E * 0.015) / 0.55;
        const tilt = 0.25 + (i % 4) * 0.045;
        const bottom = clamp((y - Math.cos(tilt) * F * 0.5 - BASE_Y) / HEIGHT, 0, 1);
        const yawJitter = (rand(i + 3) - 0.5) * 0.4, roll = (rand(i + 5) - 0.5) * 0.36;
        probe.halfSize.set(E / 2 + 0.032, F / 2 + 0.028, B / 2 + 0.075);
        for (let z = 0; z < 66; z++) {
          const s = z % 11, ce = angle0 + Math.ceil(s / 2) * (s % 2 ? 0.12 : -0.12);
          const r = crownRadius(bottom, Math.PI / 2 - ce) * 0.9 + Math.sin(tilt) * F * 0.46 + Math.floor(z / 11) * 0.21;
          tmp.position.set(Math.sin(ce) * r, y, Math.cos(ce) * r);
          tmp.rotation.set(tilt, ce + Math.sin(yawJitter) * 0.23, roll * 1.22, 'YXZ');
          tmp.updateMatrix();
          probe.center.copy(tmp.position);
          probe.rotation.setFromMatrix4(m4.extractRotation(tmp.matrix));
          if (!placed.some((o) => o.intersectsOBB(probe)) && !this.giftBlockers.some((b) => b.intersectsOBB(probe))) break;
        }
        item = this._createCard(wish, i, E, F, B, texScale);
        item.homeHeight = F;
      } else {
        const s = size * 1.05; // ornament model is ~0.8 units tall
        probe.halfSize.set(0.42 * s, 0.5 * s, 0.42 * s);
        for (let z = 0; z < 66; z++) {
          const k = z % 11, ce = angle0 + Math.ceil(k / 2) * (k % 2 ? 0.12 : -0.12);
          const r = crownRadius(t, Math.PI / 2 - ce) * 0.93 + 0.2 * s + Math.floor(z / 11) * 0.2;
          tmp.position.set(Math.sin(ce) * r, y, Math.cos(ce) * r);
          tmp.rotation.set(0, ce, 0, 'YXZ');
          tmp.updateMatrix();
          probe.center.copy(tmp.position);
          probe.rotation.setFromMatrix4(m4.extractRotation(tmp.matrix));
          if (!placed.some((o) => o.intersectsOBB(probe)) && !this.giftBlockers.some((b) => b.intersectsOBB(probe))) break;
        }
        item = this._createProp(wish, i, s);
        item.homeHeight = 0.9 * s;
      }
      item.obb = probe.clone();
      placed.push(item.obb);
      blockers.push(item.obb);

      const slot = ringSlots[slotOf[i]];
      const obj = item.obj;
      obj.position.copy(tmp.position);
      obj.quaternion.copy(tmp.quaternion);
      Object.assign(item, {
        index: i,
        homePos: tmp.position.clone(),
        homeQuat: tmp.quaternion.clone(),
        heightNorm: clamp((tmp.position.y - BASE_Y) / HEIGHT, 0, 1),
        burstPos: new THREE.Vector3(Math.cos(slot.a) * slot.r, LOOK_Y + Math.sin(slot.a * 3 + slot.k) * 0.72, Math.sin(slot.a) * slot.r),
        orbitScale: orbitW / (isCard ? item.width : item.homeHeight * 1.15),
        tilt: ((((i * 7919) % 100) / 100) - 0.5) * 0.14,
        fw: 0, s: 1, sw: 0, swV: 0, f: 1, vis: 1, inFocus: false,
      });
      this.itemGroup.add(obj);
      this.items.push(item);
    });

    this._occluders = this.items.filter((it) => it.kind === 'card').map((it) => it.obj).concat(this.giftMeshes);
    this.hitTargets = this.items.map((it) => it.hit);
    this._rebuildFoliage(placed);
    this.baubles.relayout([blockerIndex(blockers)]);
    this._pumpLoads();

    const again = keep ? this.items.findIndex((it) => it.id === keep) : -1;
    this.focusIndex = again;
  }

  _createCard(wish, i, E, F, B, texScale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(512 * texScale);
    canvas.height = Math.round(672 * texScale);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const sideHex = SIDE_COLORS[i % SIDE_COLORS.length];
    const sideMat = new THREE.MeshStandardMaterial({ color: sideHex, roughness: 0.88, metalness: 0, envMapIntensity: 0.13, transparent: true });
    const faceMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    const geometry = new THREE.BoxGeometry(E, F, B);
    geometry.clearGroups();
    geometry.addGroup(0, 24, 0); // edges
    geometry.addGroup(24, 12, 1); // front + back
    const mesh = new THREE.Mesh(geometry, [sideMat, faceMat]);
    mesh.layers.enable(BLOOM_LAYER); // drawn black in the glow pass: hides lights behind it
    const item = {
      id: wish._id, wish, index: i, kind: 'card', obj: mesh, hit: mesh, width: E, canvas, texture, faceMat, sideMat,
      sideBase: new THREE.Color(sideHex), washColor: BACKGROUND.clone(), photo: null, hiTexture: null,
    };
    mesh.userData.itemIndex = i;
    this._drawCard(item, null);
    this._loadQueue.push(item);
    return item;
  }

  _createProp(wish, i, s) {
    const group = this.factory.build(wish.ornamentType);
    group.userData.halo.visible = false;
    group.userData.hit.userData.itemIndex = i;
    group.traverse((o) => o.layers.enable(BLOOM_LAYER));
    group.scale.setScalar(s);
    return {
      id: wish._id, wish, index: i, kind: 'prop', obj: group, hit: group.userData.hit, baseScale: s, visual: group.userData.visual,
      string: group.children.find((c) => c.isLine), phase: i * 1.37,
      washColor: washFrom(new THREE.Color(ORNAMENT_COLORS[wish.ornamentType] || '#eac982'), 0.16),
    };
  }

  /** Paint the polaroid: kraft paper, photo window, handwritten-style caption and number. */
  _drawCard(item, img, canvas = item.canvas) {
    const ctx = canvas.getContext('2d');
    const k = canvas.width / 512;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, 512, 672);
    ctx.fillStyle = 'rgba(37, 25, 14, 0.035)';
    for (let h = 0; h < 420; h++) ctx.fillRect((h * 7919) % 512, (h * 6271) % 672, 3, 3);
    ctx.fillStyle = '#596158';
    ctx.fillRect(36, 36, 440, 412);
    if (img) {
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      const cw = Math.min(w, (h * 440) / 412), ch = (cw * 412) / 440;
      ctx.drawImage(img, (w - cw) / 2, (h - ch) / 2, cw, ch, 36, 36, 440, 412);
      const v = ctx.createRadialGradient(256, 242, 120, 256, 242, 310);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(20,16,10,0.18)');
      ctx.fillStyle = v;
      ctx.fillRect(36, 36, 440, 412);
    }
    const { wish } = item;
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `46px ${CAPTION_FONT}`;
    ctx.fillText(wish.nickname || '', 40, 540, 420);
    ctx.fillStyle = 'rgba(37, 25, 14, 0.56)';
    ctx.font = '600 22px system-ui, sans-serif';
    const d = wish.createdAt ? new Date(wish.createdAt) : null;
    const date = d && !isNaN(d) ? ` · ${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` : '';
    ctx.fillText(`NO. ${String(item.index + 1).padStart(2, '0')}${date}`, 40, 608);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    (canvas === item.canvas ? item.texture : item.hiTexture).needsUpdate = true;
  }

  _loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  /** Load photos a few at a time, top of the tree first. */
  _pumpLoads() {
    while (this._loading < 4 && this._loadQueue.length) {
      const item = this._loadQueue.shift();
      if (item.disposed) continue;
      this._loading++;
      const fonts = document.fonts?.load(`46px ${CAPTION_FONT}`).catch(() => {}) ?? Promise.resolve();
      Promise.all([this._loadImage(item.wish.photo.src), fonts])
        .then(([img]) => {
          if (item.disposed) return;
          this._drawCard(item, img);
          item.washColor = this._averageColor(img);
          if (item.hiTexture) this._drawCard(item, img, item.hiTexture.image);
        })
        .catch(() => {})
        .finally(() => {
          this._loading--;
          if (!this._disposed) this._pumpLoads();
        });
    }
  }

  _averageColor(img) {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 8;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 8, 8);
      const d = ctx.getImageData(0, 0, 8, 8).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      return washFrom(new THREE.Color(r / 64 / 255, g / 64 / 255, b / 64 / 255));
    } catch {
      return new THREE.Color(0x1b2419);
    }
  }

  /** A focused polaroid gets a full-resolution face; dropped again when it returns. */
  _setHiRes(item, on) {
    if (item.kind !== 'card' || !!item.hiTexture === on) return;
    if (on) {
      if (item.canvas.width >= FOCUS_RES.w) return;
      const c = document.createElement('canvas');
      c.width = FOCUS_RES.w;
      c.height = FOCUS_RES.h;
      item.hiTexture = new THREE.CanvasTexture(c);
      item.hiTexture.colorSpace = THREE.SRGBColorSpace;
      item.hiTexture.anisotropy = 8;
      this._drawCard(item, null, c);
      c.getContext('2d').drawImage(item.canvas, 0, 0, c.width, c.height); // blurry copy until the photo arrives
      item.hiTexture.needsUpdate = true;
      item.faceMat.map = item.hiTexture;
      this._loadImage(item.wish.photo.src).then((img) => {
        if (item.hiTexture?.image === c) this._drawCard(item, img, c);
      }).catch(() => {});
    } else {
      item.faceMat.map = item.texture;
      item.hiTexture.dispose();
      item.hiTexture = null;
    }
  }

  _clearItems() {
    for (const it of this.items) {
      it.disposed = true;
      it.obj.parent?.remove(it.obj);
      if (it.kind === 'card') {
        it.obj.geometry.dispose();
        it.texture.dispose();
        it.hiTexture?.dispose();
        it.faceMat.dispose();
        it.sideMat.dispose();
      } else this.factory.releaseOrnament(it.obj);
    }
    this.items = [];
    this.hitTargets = [];
    this._occluders = [...this.giftMeshes];
    this._loadQueue = [];
    this.focusIndex = -1;
    this.hoverIndex = -1;
  }

  /* ================================================================ public API */
  /** Fly item `index` in front of the camera (-1 = back to the tree). */
  focus(index) {
    this.focusIndex = index >= 0 && index < this.items.length ? index : -1;
    this.gestureVel = 0;
  }
  clearFocus() {
    this.focus(-1);
  }
  /** true = scatter the tree into rings, false = gather it back. */
  setScattered(on) {
    const v = on ? 1 : 0;
    if (v !== this.mixTarget) this.pulse = Math.max(this.pulse, 0.85);
    this.mixTarget = v;
  }
  get scattered() {
    return this.mixTarget === 1;
  }
  /** Opening: start scattered and let everything swirl into the tree. */
  playOpening() {
    if (!this.reduceMotion.matches) {
      this.mix = 1;
      this.orbitAng = 0;
    }
    this.mixTarget = 0;
    if (this.startedAt == null) this.startedAt = this.time;
  }
  /** Gesture input: palm horizontal velocity (screen-widths / s) → tree angular velocity. */
  setGestureVelocity(v) {
    if (this.focusIndex >= 0) {
      this.gestureVel = 0;
      return;
    }
    this.gestureVel = Math.sign(v) * Math.min(Math.pow(Math.abs(v), 1.2) * 2.2, 3.2);
  }
  /**
   * Item nearest to a screen point (NDC), visible and not hidden behind the tree.
   * @returns {number} index or -1
   */
  pickNearestToScreenPoint(ndcX = 0, ndcY = 0, maxPixels = Infinity) {
    const { width, height } = this._size;
    const world = new THREE.Vector3(), proj = new THREE.Vector3(), out = new THREE.Vector3(), toCam = new THREE.Vector3();
    let best = -1, bestScore = Infinity;
    for (const it of this.items) {
      if (!it.obj.visible || it.vis < 0.25) continue;
      it.obj.getWorldPosition(world);
      if (this.mix < 0.5) {
        out.set(world.x, 0, world.z).normalize();
        toCam.subVectors(this.camera.position, world).setY(0).normalize();
        if (out.dot(toCam) < 0.1) continue; // back side of the tree
      }
      proj.copy(world).project(this.camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.1 || Math.abs(proj.y) > 1.1) continue;
      const px = Math.hypot(((proj.x - ndcX) * width) / 2, ((proj.y - ndcY) * height) / 2);
      if (px > maxPixels) continue;
      const score = px + world.distanceTo(this.camera.position) * 2;
      if (score < bestScore) {
        bestScore = score;
        best = it.index;
      }
    }
    return best;
  }
  pickNearestToCenter() {
    return this.pickNearestToScreenPoint(0, 0, Math.min(this._size.width, this._size.height) * 0.34);
  }
  /** Low-spec mode: no bloom, fewer particles, lower resolution, ~30 fps. */
  setLowSpec(on) {
    on = !!on;
    if (on === this.lowSpec) return;
    this.lowSpec = on;
    this._rebuildFoliage(this.items.map((it) => it.obb));
    this._resize();
    this._fps = { frames: 0, since: performance.now() };
  }

  /* ================================================================ input */
  _bindEvents() {
    const el = this.renderer.domElement;
    this._onDown = (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.drag = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false, t: performance.now() };
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoomTarget };
        if (this.drag) this.drag.moved = true; // two fingers never count as a tap
      }
    };
    this._onMove = (e) => {
      this._setPointer(e.clientX, e.clientY);
      if (!this.pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') this._hover(e);
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2 && this.pinch) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1);
        this.zoomTarget = clamp(this.pinch.zoom + Math.log(this.pinch.d / d) * 2.2, -3.2, 2.8);
        return;
      }
      const d = this.drag;
      if (!d) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) d.moved = true;
      if (d.moved) {
        const dx = e.clientX - d.lastX, dy = e.clientY - d.lastY;
        const k = 0.0055 * (1100 / clamp(this._size.width, 400, 2200)) ** 0.5;
        this.dragRot += dx * k;
        this.dragVel = lerp(this.dragVel, dx * k, 0.5);
        this.tiltTarget = clamp(this.tiltTarget + dy * 0.0025, -0.35, 0.35);
      }
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      d.t = performance.now();
    };
    this._onUp = (e) => {
      const d = this.drag;
      const tap = d && !d.moved && this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        if (d && performance.now() - d.t > 90) this.dragVel = 0; // rested before release: no fling
        this.drag = null;
      }
      if (tap && e.type === 'pointerup') this._click(e);
    };
    this._onLeave = () => {
      this.pointer.x = this.pointer.y = 0;
      this.hoverIndex = -1;
      this.cb.onHover?.(null);
    };
    this._onWheel = (e) => {
      e.preventDefault();
      this.zoomTarget = clamp(this.zoomTarget + clamp(e.deltaY, -120, 120) * 0.0045, -3.2, 2.8);
    };
    el.addEventListener('pointerdown', this._onDown);
    el.addEventListener('pointermove', this._onMove);
    el.addEventListener('pointerup', this._onUp);
    el.addEventListener('pointercancel', this._onUp);
    el.addEventListener('pointerleave', this._onLeave);
    el.addEventListener('wheel', this._onWheel, { passive: false });

    this._onContextLost = (e) => {
      e.preventDefault();
      this.renderer.setAnimationLoop(null);
    };
    this._onContextRestored = () => {
      this.lastFrame = performance.now();
      this.renderer.setAnimationLoop(this._tick);
    };
    el.addEventListener('webglcontextlost', this._onContextLost);
    el.addEventListener('webglcontextrestored', this._onContextRestored);

    this._resizeObserver = new ResizeObserver(() => this._resize());
    this._resizeObserver.observe(this.container);
  }

  _setPointer(x, y) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((x - r.left) / r.width) * 2 - 1;
    this.pointer.y = ((y - r.top) / r.height) * 2 - 1;
  }

  _ndc(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  _raycast(e) {
    if (!this.hitTargets?.length) return -1;
    this.raycaster ??= new THREE.Raycaster();
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const targets = this.items.filter((it) => it.obj.visible && it.vis > 0.25).map((it) => it.hit);
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0].object.userData.itemIndex ?? -1 : -1;
  }

  _click(e) {
    let idx = this._raycast(e);
    if (idx < 0 && e.pointerType !== 'mouse') {
      const ndc = this._ndc(e);
      idx = this.pickNearestToScreenPoint(ndc.x, ndc.y, 36); // forgiving radius for fingers
    }
    if (idx >= 0) this.cb.onItemClick?.(idx);
    else this.cb.onBackgroundClick?.();
  }

  _hover(e) {
    const now = performance.now();
    if (now - (this._lastHover || 0) < 50) return;
    this._lastHover = now;
    const idx = this._raycast(e);
    this.hoverIndex = idx;
    this.renderer.domElement.style.cursor = idx >= 0 ? 'pointer' : 'grab';
    const r = this.renderer.domElement.getBoundingClientRect();
    this.cb.onHover?.(idx >= 0 && this.focusIndex < 0 ? { index: idx, x: e.clientX - r.left, y: e.clientY - r.top } : null);
  }

  _pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    return this.lowSpec ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75);
  }

  _resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this._size = { width: w, height: h };
    const pr = this._pixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const m of [this.pineMaterial, this.beadMaterial, this.garlandMaterial, this.snowfall?.material]) if (m) m.uniforms.uPixelRatio.value = pr;
    this.bloom?.setSize(this.renderer.domElement.width, this.renderer.domElement.height);
    // spread the scattered needles to the screen's width
    const halfWidthAt190 = (190 * (w / h)) / this.camera.projectionMatrix.elements[5];
    this.pineMaterial.uniforms.uSpread.value = clamp(halfWidthAt190 / 38, 0.65, 1.12);
  }

  /* ================================================================ loop */
  _tick = () => {
    const now = performance.now();
    if (this.lowSpec && now - this._lastRenderAt < 1000 / 30 - 4) return;
    this._lastRenderAt = now;
    const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;
    const animate = !this.reduceMotion.matches;
    if (animate) this.time += dt;
    const time = this.time;

    // ---- state blends
    const step = dt / Math.max(this.mixDuration, 0.2);
    this.mix = animate ? this.mix + clamp(this.mixTarget - this.mix, -step, step) : this.mixTarget;
    const mixE = easeIO(clamp(this.mix, 0, 1));
    const focused = this.focusIndex >= 0;
    this.focusQuick = lerp(this.focusQuick, focused ? 1 : 0, 1 - Math.pow(0.08, dt));
    this.focusDim = lerp(this.focusDim, focused ? 1 : 0, 1 - Math.pow(0.004, dt));
    if (focused) this.focusSide = this.focusIndex % 2 ? -1 : 1;
    const intro = this.startedAt == null ? 0 : 1 - Math.pow(1 - clamp((time - this.startedAt) / 3.8, 0, 1), 3);
    this.pointer.sx = lerp(this.pointer.sx, this.pointer.x, 1 - Math.pow(0.03, dt));
    this.pointer.sy = lerp(this.pointer.sy, this.pointer.y, 1 - Math.pow(0.03, dt));
    this.zoom = lerp(this.zoom, this.zoomTarget, 1 - Math.pow(0.015, dt));
    this.pulse = lerp(this.pulse, 0, 1 - Math.pow(0.15, dt));

    // ---- camera: telephoto orbit that pulls back and widens while scattered
    const mid = Math.sin(Math.PI * clamp(this.mix, 0, 1));
    const sway = (1 - mixE * 0.55) * (1 - this.focusQuick * 0.78);
    const portraitPush = this.camera.aspect < 1.1 ? (1.1 - this.camera.aspect) * 32 : 0;
    const fovTarget = lerp(BASE_FOV, 26.5, mixE);
    this.fov = lerp(this.fov, fovTarget, 1 - Math.pow(0.03, dt));
    if (Math.abs(this.camera.fov - this.fov) > 0.005) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
    const fovScale = this.fov / BASE_FOV;
    const drift = this.startedAt == null ? 0 : Math.sin(time * 0.36 - 1.2) * 5.5 * (1 - mixE * 0.4) * (1 - this.focusQuick * 0.85);
    const dist = Math.max(28, lerp(95 + portraitPush, 68 + portraitPush * 1.15, mixE) + intro * 12 + this.zoom * 8 + drift - this.focusQuick * 6.5 + mid * 11);
    const azimuth = intro * 0.55 + (this.startedAt == null ? Math.sin(time * 0.22) * 0.08 : Math.sin(time * 0.14) * 0.16 * sway) +
      mid * 0.52 * (this.mixTarget ? 1 : -1) + this.focusQuick * (this.focusSide || 1) * 0.16;
    const height = lerp(3.5, 25.5, mixE) * (1 - this.focusDim * 0.36) + intro * 4.5 + mid * 3.8 - this.pointer.sy * 1.4 + Math.sin(time * 0.29) * 0.35 * sway;
    const parallax = focused ? 0.55 : 1;
    this.camera.position.set(Math.sin(azimuth) * dist + this.pointer.sx * 2.2 * parallax, height, Math.cos(azimuth) * dist);
    const lookShift = (window.innerWidth > 720 ? 2.5 : 0) * this.focusDim;
    this.camera.lookAt(lookShift, LOOK_Y - mixE * 0.2 + Math.sin(time * 0.17) * 0.25 * sway, 0);

    // ---- tree rotation: idle spin + drag (with inertia) + hand gesture
    if (animate && !focused) this.autoRot += dt * (0.085 - mixE * 0.045);
    if (!this.drag) {
      this.dragRot += this.dragVel;
      this.dragVel *= Math.pow(0.05, dt);
      if (Math.abs(this.dragVel) < 1e-5) this.dragVel = 0;
    }
    this.gestureVelSmoothed = damp(this.gestureVelSmoothed, focused ? 0 : this.gestureVel, Math.abs(this.gestureVel) < Math.abs(this.gestureVelSmoothed) ? 1.6 : 6, dt);
    this.dragRot += this.gestureVelSmoothed * dt;
    this.tree.rotation.y = this.autoRot + this.dragRot;
    this.tree.rotation.x = damp(this.tree.rotation.x, this.tiltTarget * (1 - mixE * 0.7), 9, dt);
    this.orbitAng += dt * 0.14 * mixE * (focused ? 0.25 : 1);

    // ---- shader uniforms
    for (const m of [this.pineMaterial, this.beadMaterial, this.garlandMaterial]) {
      const u = m.uniforms;
      u.uMix.value = this.mix;
      u.uTime.value = time;
      u.uOrbitAng.value = this.orbitAng;
      u.uDim.value = this.focusDim;
      u.uFovScale.value = fovScale;
    }
    this.beadMaterial.uniforms.uFade.value = 1 - this.focusDim * 0.62;
    const garlandFade = Math.pow(1 - mixE, 2.2) * (1 - this.focusDim * 0.72);
    this.garland.visible = garlandFade > 0.003;
    this.garland.rotation.y = time * 0.19;
    this.garlandMaterial.uniforms.uFade.value = garlandFade;

    this.baubles.update(this.mix, this.orbitAng, this.focusDim);
    this.updateGifts(this.mix, this.orbitAng, this.focusDim, time);
    this.star.update(mixE, this.focusDim, this.pulse, time, this.camera.position);
    this.spot.intensity = 5.5 * (1 - mixE * 0.75) * (1 - this.focusDim * 0.6);
    const ringFade = Math.pow(1 - mixE, 2.2) * (1 - this.focusDim * 0.65);
    this.ring.visible = ringFade > 0.003;
    this.ring.material.opacity = 0.97 * ringFade;
    const su = this.snowfall.material.uniforms;
    if (animate) su.uTime.value += dt;
    su.uShift.value = -Math.atan2(this.camera.position.x, this.camera.position.z) * 0.9;
    su.uOpacity.value = 1 - this.focusDim * 0.25;

    this._updateItems(dt, time);

    // ---- render
    if (this.bloom && !this.lowSpec) {
      this.bloom.setStrength(0.52 * (1 - this.focusDim * 0.5) + this.pulse * 0.26);
      const f = focused ? this.items[this.focusIndex] : null;
      if (f?.washColor) this.wash.lerp(f.washColor, 1 - Math.pow(0.05, dt));
      this.bloom.setWash(this.wash, this.focusDim * 0.5);
      this.bloom.render();
    } else {
      this.renderer.setRenderTarget(null);
      this.scene.background = BACKGROUND;
      this.renderer.render(this.scene, this.camera);
      this.scene.background = null;
    }
    this.renderer.autoClear = false;
    this.renderer.render(this.snowfall.scene, this.camera);
    this.renderer.autoClear = true;
    if (this.focusScene.children.length > 2) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.focusScene, this.camera);
      this.renderer.autoClear = true;
    }
    this._countFps(now);
  };

  _updateItems(dt, time) {
    if (!this.items.length) return;
    const cam = this.camera;
    const cosU = Math.cos(this.orbitAng), sinU = Math.sin(this.orbitAng);
    const rotVel = (this.tree.rotation.y - this.lastTreeRotY) / Math.max(dt, 0.001);
    this.lastTreeRotY = this.tree.rotation.y;

    const v = (this._v ??= {
      be: new THREE.Vector3(), world: new THREE.Vector3(), target: new THREE.Vector3(), fwd: new THREE.Vector3(),
      up: new THREE.Vector3(), right: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(),
      q2: new THREE.Quaternion(), qTree: new THREE.Quaternion(), qTreeInv: new THREE.Quaternion(), qWorld: new THREE.Quaternion(),
      o: new THREE.Object3D(), e: new THREE.Euler(),
    });
    this.tree.updateMatrixWorld(true);
    this.tree.getWorldQuaternion(v.qTree);
    v.qTreeInv.copy(v.qTree).invert();
    cam.getWorldDirection(v.fwd);
    v.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    v.right.set(1, 0, 0).applyQuaternion(cam.quaternion);

    // where a focused item goes: wide screens pair it with the letter (shared layout), phones put it high
    const W = window.innerWidth, H = window.innerHeight;
    const layout = focusLayout(W, H);
    const D = 24;
    const halfH = Math.tan(degToRad(this.fov) * 0.5) * D, halfW = halfH * cam.aspect;
    const focusH = layout ? (layout.itemH / H) * 2 * halfH : halfH * 0.62;
    const focusX = layout ? ((layout.itemCx - W / 2) / (W / 2)) * halfW : 0;
    v.target.copy(cam.position).addScaledVector(v.fwd, D).addScaledVector(v.up, layout ? halfH * 0.02 : halfH * 0.3).addScaledVector(v.right, focusX);

    const focusIdx = this.focusIndex;
    const swingTarget = clamp(-rotVel * 0.14, -0.35, 0.35);
    for (const it of this.items) {
      const i = it.index;
      const hr = easeIO(clamp(this.mix * (1 + CARD_SWIRL_DELAY) - CARD_SWIRL_DELAY * (1 - it.heightNorm), 0, 1));
      const A = it.burstPos;
      const bx = A.x * cosU + A.z * sinU, bz = -A.x * sinU + A.z * cosU;
      const x = lerp(it.homePos.x, bx, hr), y = lerp(it.homePos.y, A.y, hr), z = lerp(it.homePos.z, bz, hr);
      const ge = Math.sin(Math.PI * hr), ang = ge * 0.72, c = Math.cos(ang), s = Math.sin(ang);
      v.be.set(x * c + z * s, y + ge * 0.9, -x * s + z * c);

      // a little swing when the tree spins
      it.swV += ((swingTarget - it.sw) * 38 - it.swV * 4.5) * dt;
      it.sw += it.swV * dt;

      // face the camera while scattered
      v.world.copy(v.be).applyMatrix4(this.tree.matrixWorld);
      v.m.lookAt(cam.position, v.world, v.up);
      v.q.setFromRotationMatrix(v.m).premultiply(v.qTreeInv);
      v.o.quaternion.copy(v.q);
      v.o.rotateZ((it.tilt + Math.sin(time * 0.72 + i * 1.7) * 0.015 + it.sw) * hr);
      v.q2.copy(it.homeQuat).slerp(v.o.quaternion, hr);

      const isFocus = focusIdx === i, other = focusIdx >= 0 && !isFocus;
      it.fw = lerp(it.fw, isFocus ? 1 : 0, 1 - Math.pow(0.0025, dt));
      if (!isFocus && it.fw < 0.002) it.fw = 0;
      const hover = this.hoverIndex === i && focusIdx < 0 ? 1.08 : 1;
      const restScale = lerp(1, it.orbitScale, hr) * hover;
      const base = it.kind === 'prop' ? it.baseScale : 1;
      const obj = it.obj;

      if (it.fw > 0.002) {
        if (!it.inFocus) {
          it.inFocus = true;
          obj.userData.inFocus = true;
          this.itemGroup.remove(obj);
          this.focusScene.add(obj);
          this._setHiRes(it, true);
        }
        const k = easeIO(it.fw);
        v.world.copy(v.be).applyMatrix4(this.tree.matrixWorld);
        v.qWorld.copy(v.q2).premultiply(v.qTree);
        obj.position.copy(v.world).lerp(v.target, k);
        v.m.lookAt(cam.position, obj.position, v.up);
        v.q.setFromRotationMatrix(v.m);
        v.e.set(this.pointer.sy * 0.1 * it.fw, this.pointer.sx * 0.14 * it.fw + (it.kind === 'prop' ? Math.sin(time * 0.8) * 0.5 * it.fw : 0), 0);
        v.q.multiply(v.q2.setFromEuler(v.e));
        obj.quaternion.copy(v.qWorld).slerp(v.q, k);
        it.s = lerp(it.s, lerp(restScale, focusH / it.homeHeight, k), 1 - Math.pow(0.003, dt));
        it.f = lerp(it.f, 1, 1 - Math.pow(0.01, dt));
        it.vis = lerp(it.vis, 1, 1 - Math.pow(0.01, dt));
      } else {
        if (it.inFocus) {
          it.inFocus = false;
          obj.userData.inFocus = false;
          this.focusScene.remove(obj);
          this.itemGroup.add(obj);
          this._setHiRes(it, false);
        }
        obj.position.copy(v.be);
        obj.quaternion.copy(v.q2);
        const target = other ? Math.max(0.001, restScale * 0.65) : restScale;
        it.s = lerp(it.s, target, 1 - Math.pow(other ? 0.0015 : 0.005, dt));
        it.f = lerp(it.f, other ? 0.25 : 1, 1 - Math.pow(0.01, dt));
        it.vis = lerp(it.vis, other ? 0.22 : 1, 1 - Math.pow(0.01, dt));
      }
      obj.scale.setScalar(Math.max(it.s, 0.001) * base);
      obj.visible = it.s > 0.02 && it.vis > 0.02;
      if (it.kind === 'card') {
        it.faceMat.color.setScalar(it.f);
        it.faceMat.opacity = it.vis;
        it.sideMat.color.copy(it.sideBase).multiplyScalar(it.f);
        it.sideMat.opacity = it.vis;
      } else {
        it.visual.rotation.z = Math.sin(time * 1.3 + it.phase) * 0.12 * (1 - it.fw);
        if (it.string) it.string.visible = hr < 0.05 && it.fw < 0.05;
        if (other) obj.visible = obj.visible && it.vis > 0.3;
      }
    }
  }

  /** Reports frames per second once a second (used for automatic low-spec mode). */
  _countFps(now) {
    const f = this._fps;
    f.frames++;
    if (now - f.since >= 1000) {
      const fps = (f.frames * 1000) / (now - f.since);
      f.frames = 0;
      f.since = now;
      if (!document.hidden) this.cb.onFps?.(fps);
    }
  }

  /* ================================================================ teardown */
  dispose() {
    this._disposed = true;
    this.renderer.setAnimationLoop(null);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this._onDown);
    el.removeEventListener('pointermove', this._onMove);
    el.removeEventListener('pointerup', this._onUp);
    el.removeEventListener('pointercancel', this._onUp);
    el.removeEventListener('pointerleave', this._onLeave);
    el.removeEventListener('wheel', this._onWheel);
    el.removeEventListener('webglcontextlost', this._onContextLost);
    el.removeEventListener('webglcontextrestored', this._onContextRestored);
    this._resizeObserver?.disconnect();
    this._clearItems();
    for (const s of [this.scene, this.focusScene, this.snowfall.scene]) {
      s.traverse((obj) => {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          m.map?.dispose();
          m.dispose();
        }
      });
    }
    this.factory.dispose();
    this.envTarget.dispose();
    this.bloom?.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
