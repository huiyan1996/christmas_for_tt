/**
 * ChristmasScene — framework-agnostic Three.js scene.
 *
 *  - spiral-particle Christmas tree (tiered foliage + chasing garland lights + twinkles)
 *  - rotating glowing top star, snow, starry night sky, gifts, Unreal Bloom
 *  - wish ornaments distributed on the cone with a golden-angle (Fibonacci) spiral
 *  - unified input: mouse / touch (drag, inertia, wheel, pinch-zoom, click-pick)
 *    + gesture input (angular velocity, "nearest ornament to the crosshair")
 *  - camera focus on a selected ornament and smooth return to the overview
 *
 *  Vue only talks to it through the public methods at the bottom.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrnamentFactory, createStarGeometry, createGlowTexture } from './ornaments.js';

/* ------------------------------------------------------------------ constants */
const TREE = {
  baseY: 0.55,   // bottom of the foliage
  height: 6.2,   // foliage height
  radius: 2.55,  // foliage radius at the base
  tiers: 7,
};
TREE.apexY = TREE.baseY + TREE.height;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ≈ 2.39996 rad ≈ 137.5°

const CAMERA = {
  overviewDist: 12.5,
  overviewLookY: 3.4,
  minDist: 5,
  maxDist: 20,
  focusDist: 5.4,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (current, target, lambda, dt) => THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
const easeOutBack = (t) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
/** Shortest signed angular difference a→b */
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Radius of the (tiered) tree silhouette at a given height fraction h ∈ [0,1] */
function silhouetteRadius(h) {
  const tierFrac = (h * TREE.tiers) % 1;
  return TREE.radius * (1 - h) * (1.08 - 0.26 * tierFrac);
}

/* ------------------------------------------------------------------ shaders */
const particleVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  attribute float aSize;
  attribute float aPhase;
  attribute float aTwinkle;
  attribute float aChase;      // >0 → chasing garland light, value = position along the spiral
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    // gentle wind sway, stronger near the top
    float h = clamp((p.y - ${TREE.baseY.toFixed(2)}) / ${TREE.height.toFixed(2)}, 0.0, 1.0);
    p.x += sin(uTime * 0.9 + p.y * 1.3) * 0.025 * h;
    p.z += cos(uTime * 0.7 + p.y * 1.1) * 0.025 * h;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float tw = 1.0 - aTwinkle + aTwinkle * (0.5 + 0.5 * sin(uTime * (1.5 + aPhase * 2.5) + aPhase * 6.2831));
    float chase = aChase > 0.0 ? 0.35 + 0.65 * pow(0.5 + 0.5 * sin(aChase * 40.0 - uTime * 3.0), 3.0) : 1.0;
    vAlpha = tw * chase;
    vColor = color;
    gl_PointSize = aSize * uSize * uPixelRatio * (0.6 + 0.4 * vAlpha) * (44.0 / -mv.z);
  }
`;

const particleFragment = /* glsl */ `
  uniform float uGain;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 2.2);
    gl_FragColor = vec4(vColor * (glow * 1.6 + core * 0.25) * uGain, (core) * vAlpha);
  }
`;

const snowVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHeight;
  attribute float aSize;
  attribute float aSpeed;
  attribute float aPhase;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y = mod(p.y - uTime * aSpeed, uHeight) - 1.0;
    p.x += sin(uTime * 0.6 + aPhase * 6.28) * 0.6;
    p.z += cos(uTime * 0.45 + aPhase * 4.0) * 0.4;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (30.0 / -mv.z);
    vAlpha = smoothstep(-1.0, 1.5, p.y) * 0.85;
  }
`;

const snowFragment = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.1, d) * vAlpha;
    gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), a);
  }
`;

const skyVertex = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const skyFragment = /* glsl */ `
  varying vec3 vPos;
  void main() {
    float h = vPos.y;
    vec3 top = vec3(0.004, 0.008, 0.035);
    vec3 mid = vec3(0.015, 0.035, 0.1);
    vec3 horizon = vec3(0.012, 0.012, 0.03);
    vec3 col = mix(horizon, mid, smoothstep(-0.05, 0.25, h));
    col = mix(col, top, smoothstep(0.25, 0.9, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ================================================================== */
export class ChristmasScene {
  /**
   * @param {HTMLElement} container
   * @param {{ onOrnamentClick?: (index:number)=>void, onHover?: (info:{index:number,x:number,y:number}|null)=>void, onBackgroundClick?: ()=>void }} callbacks
   */
  /**
   * @param {{ lowSpec?: boolean }} options  lowSpec = low-end hardware mode (see setLowSpec)
   */
  constructor(container, callbacks = {}, options = {}) {
    this.container = container;
    this.cb = callbacks;
    this.timer = new THREE.Timer();
    this.timer.connect?.(document); // pauses delta while the tab is hidden
    this.isMobile = Math.min(window.innerWidth, window.innerHeight) < 700 || /Mobi|Android/i.test(navigator.userAgent);
    this.lowSpec = !!options.lowSpec;
    this.quality = this._qualityFactor();
    this._fps = { frames: 0, since: performance.now() };
    this._lastRenderAt = 0;

    // interaction state
    this.rotY = 0;
    this.rotVel = 0;            // rad / s (inertia from drag)
    this.gestureVel = 0;        // rad / s (target from hand speed)
    this.gestureVelSmoothed = 0;
    this.tilt = 0.12;
    this.dist = CAMERA.overviewDist;
    this.distTarget = CAMERA.overviewDist;
    this.userDist = CAMERA.overviewDist;
    this.lookAt = new THREE.Vector3(0, CAMERA.overviewLookY, 0);
    this.lookAtTarget = this.lookAt.clone();
    this.focusIndex = -1;
    this.focusRotY = null;
    this.lastInteraction = performance.now();
    this.pointers = new Map();
    this.drag = null;

    this.ornaments = [];        // [{ id, group, theta, baseScale, appearAt, phase }]
    this.raycaster = new THREE.Raycaster();
    this.tmpV = new THREE.Vector3();

    this._initRenderer();
    this._initScene();
    this._initPost();
    this._bindEvents();
    this._resize();
    this.renderer.setAnimationLoop(this._tick);
  }

  /* ================================================================ setup */
  _initRenderer() {
    const r = new THREE.WebGLRenderer({ antialias: !this.isMobile, powerPreference: 'high-performance' });
    r.setPixelRatio(this._pixelRatio());
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.domElement.style.touchAction = 'none';
    r.domElement.style.display = 'block';
    this.container.appendChild(r.domElement);
    this.renderer = r;

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  }

  _initScene() {
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x1c1d33, 0.03);
    this.scene = scene;

    // image-based lighting for metallic ornaments
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();

    // lights
    scene.add(new THREE.AmbientLight(0x31406b, 0.5));
    scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x1a1208, 0.35));
    const moon = new THREE.DirectionalLight(0xa9c6ff, 0.6);
    moon.position.set(-8, 14, 6);
    scene.add(moon);
    this.warmLight = new THREE.PointLight(0xffb45c, 30, 18, 1.6);
    this.warmLight.position.set(0, 3.2, 5.5);
    scene.add(this.warmLight);

    this._createSky();
    this._createGround();

    // everything that spins with the tree lives in this group
    this.treeGroup = new THREE.Group();
    scene.add(this.treeGroup);
    this._createTreeParticles();
    this._createTrunkAndGifts();
    this._createTopStar();

    this.ornamentGroup = new THREE.Group();
    this.treeGroup.add(this.ornamentGroup);
    this.factory = new OrnamentFactory();

    this._createSnow();
  }

  _createSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(90, 32, 16),
      new THREE.ShaderMaterial({ vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false, fog: false })
    );
    this.scene.add(sky);
    this._createStars();
  }

  /* ---------------------------------------------------------------- quality */
  /** Particle-count multiplier: low-spec ≈ 1/3 of desktop. */
  _qualityFactor() {
    if (this.lowSpec) return 0.4;
    return this.isMobile ? 0.55 : 1;
  }

  _pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    // never below 1× (upscaling looks blurry / foggy on 125–150 % Windows scaling); cap the
    // expensive high-DPI part instead
    if (this.lowSpec) return Math.min(dpr, 1.25);
    return Math.min(dpr, this.isMobile ? 1.5 : 1.75);
  }

  /** Swap a Points object's geometry in-place (used when the quality changes). */
  _replacePoints(key, parent, geometry, material) {
    const old = this[key];
    if (old) {
      parent.remove(old);
      old.geometry.dispose();
    }
    const pts = new THREE.Points(geometry, material);
    this[key] = pts;
    parent.add(pts);
    return pts;
  }

  _createStars() {
    // distant stars
    const n = Math.round(1800 * this.quality);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n), tw = new Float32Array(n), chase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), v = Math.random() * 0.48 + 0.02; // upper hemisphere
      const th = u * Math.PI * 2, ph = Math.acos(1 - 2 * v);
      const r = 70;
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
      const c = new THREE.Color().setHSL(0.58 + Math.random() * 0.1, 0.4, 0.75 + Math.random() * 0.25);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = 4 + Math.random() * 7;
      phase[i] = Math.random();
      tw[i] = 0.7;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aTwinkle', new THREE.BufferAttribute(tw, 1));
    g.setAttribute('aChase', new THREE.BufferAttribute(chase, 1));
    if (!this.starsMaterial) {
      this.starsMaterial = this._particleMaterial(1.0);
      this.starsMaterial.fog = false;
    }
    const stars = this._replacePoints('starPoints', this.scene, g, this.starsMaterial);
    stars.frustumCulled = false;
  }

  _particleMaterial(size) {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: this.renderer.getPixelRatio() }, uSize: { value: size }, uGain: { value: 1 } },
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });
  }

  _createGround() {
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x223052, roughness: 0.9, metalness: 0, envMapIntensity: 0.15 })
    );
    this.scene.add(ground);

    // warm glow pool under the tree
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: createGlowTexture('rgba(255,190,110,0.9)', 'rgba(255,140,60,0.25)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glow.position.y = 0.02;
    this.scene.add(glow);
  }

  /**
   * Tree = three particle layers sharing one shader:
   *  1. foliage: tiered cone volume, dense near the surface, green palette
   *  2. garland: two golden spirals climbing the tree with "chasing" light pulses
   *  3. twinkles: sparse multicolour fairy lights on the surface
   */
  _createTreeParticles() {
    const q = this.quality;
    const nFoliage = Math.round(16000 * q);
    const nGarland = Math.round(1400 * q);
    const nTwinkle = Math.round(450 * q);
    const total = nFoliage + nGarland * 2 + nTwinkle;

    const pos = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const size = new Float32Array(total);
    const phase = new Float32Array(total);
    const tw = new Float32Array(total);
    const chase = new Float32Array(total);
    const c = new THREE.Color();
    let k = 0;

    const greens = [0x0b4d26, 0x137a3a, 0x1f9d55, 0x2fbf6a, 0x0f6b3f].map((h) => new THREE.Color(h));
    // 1. foliage — area-weighted height sampling (more particles near the wide base)
    for (let i = 0; i < nFoliage; i++, k++) {
      const h = 1 - Math.sqrt(Math.random());
      const R = silhouetteRadius(h);
      const r = R * (0.55 + 0.45 * Math.pow(Math.random(), 0.35)); // concentrated near the surface
      // a loose spiral bias gives the "spiral rising" texture to the foliage
      const theta = Math.random() * Math.PI * 2 + h * 18.0;
      pos.set([Math.cos(theta) * r, TREE.baseY + h * TREE.height + (Math.random() - 0.5) * 0.12, Math.sin(theta) * r], k * 3);
      c.copy(greens[(Math.random() * greens.length) | 0]).multiplyScalar(0.45 + Math.random() * 0.35);
      if (Math.random() < 0.04) c.set(0xd8ffe8).multiplyScalar(0.5); // frosty tips
      col.set([c.r, c.g, c.b], k * 3);
      size[k] = 0.9 + Math.random() * 1.3;
      phase[k] = Math.random();
      tw[k] = 0.15;
    }

    // 2. garland spirals
    const garlandColors = [0xffd27a, 0xfff1c9, 0xffb347].map((h) => new THREE.Color(h));
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < nGarland; i++, k++) {
        const t = i / nGarland;
        const h = t * 0.97;
        const turns = 6.5;
        const theta = t * turns * Math.PI * 2 + s * Math.PI;
        const r = TREE.radius * (1 - h) * 1.02 + 0.06;
        pos.set([
          Math.cos(theta) * r + (Math.random() - 0.5) * 0.05,
          TREE.baseY + h * TREE.height + (Math.random() - 0.5) * 0.05 - 0.08,
          Math.sin(theta) * r + (Math.random() - 0.5) * 0.05,
        ], k * 3);
        c.copy(garlandColors[i % 3]).multiplyScalar(1.1);
        col.set([c.r, c.g, c.b], k * 3);
        size[k] = 1.8 + Math.random() * 0.8;
        phase[k] = Math.random();
        tw[k] = 0.1;
        chase[k] = t + 0.001 + s * 0.5;
      }
    }

    // 3. twinkling fairy lights
    const fairy = [0xff4d4d, 0xffd34d, 0x4da6ff, 0xffffff, 0xff7ad9].map((h) => new THREE.Color(h));
    for (let i = 0; i < nTwinkle; i++, k++) {
      const h = 1 - Math.sqrt(Math.random() * 0.96 + 0.02);
      const r = silhouetteRadius(h) * (0.92 + Math.random() * 0.1);
      const theta = Math.random() * Math.PI * 2;
      pos.set([Math.cos(theta) * r, TREE.baseY + h * TREE.height, Math.sin(theta) * r], k * 3);
      c.copy(fairy[(Math.random() * fairy.length) | 0]);
      col.set([c.r, c.g, c.b], k * 3);
      size[k] = 2.6 + Math.random() * 1.8;
      phase[k] = Math.random();
      tw[k] = 0.9;
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aTwinkle', new THREE.BufferAttribute(tw, 1));
    g.setAttribute('aChase', new THREE.BufferAttribute(chase, 1));
    if (!this.treeMaterial) this.treeMaterial = this._particleMaterial(1.0);
    // fewer particles → slightly bigger ones so the tree still reads as full
    this.treeMaterial.uniforms.uSize.value = this.lowSpec ? 1.35 : this.isMobile ? 1.15 : 1.0;
    // no bloom in low-spec → a mild boost keeps the lights lively without washing colours out
    this.treeMaterial.uniforms.uGain.value = this.lowSpec ? 1.3 : 1.0;
    this._replacePoints('treePoints', this.treeGroup, g, this.treeMaterial);
    this._styleInnerCone();
    if (this.innerCone) return;

    // dark inner cone so the back side of the tree doesn't read through too much
    const inner = new THREE.Mesh(
      new THREE.ConeGeometry(TREE.radius * 0.72, TREE.height * 0.96, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x021208, transparent: true, opacity: 0.9 })
    );
    inner.position.y = TREE.baseY + TREE.height * 0.48;
    this.treeGroup.add(inner);
    this.innerCone = inner;
    this._styleInnerCone();
  }

  /**
   * Inner cone: near-black under bloom. In low-spec it is a solid deep green — opaque, so it never
   * reads as a milky veil over what's behind it, and it hides the back half of the particles.
   */
  _styleInnerCone() {
    if (!this.innerCone) return;
    const m = this.innerCone.material;
    m.color.set(this.lowSpec ? 0x053019 : 0x021208);
    m.transparent = !this.lowSpec;
    m.opacity = this.lowSpec ? 1 : 0.9;
    m.needsUpdate = true;
  }

  _createTrunkAndGifts() {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.38, TREE.baseY + 0.4, 16),
      new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.9 })
    );
    trunk.position.y = (TREE.baseY + 0.4) / 2;
    this.treeGroup.add(trunk);

    const gifts = [
      { x: 1.5, z: 1.1, s: [0.7, 0.55, 0.7], c: 0xc8102e, r: 0xffd34d },
      { x: -1.4, z: 1.3, s: [0.6, 0.7, 0.6], c: 0x1f6fd1, r: 0xffffff },
      { x: 0.2, z: 1.9, s: [0.5, 0.4, 0.5], c: 0xffc83d, r: 0xc8102e },
      { x: -1.8, z: -0.6, s: [0.75, 0.5, 0.6], c: 0x2a9d5c, r: 0xffd34d },
      { x: 1.6, z: -1.2, s: [0.55, 0.65, 0.55], c: 0x8e44ad, r: 0xffffff },
      { x: -0.4, z: -1.9, s: [0.65, 0.45, 0.65], c: 0xe74c3c, r: 0xffffff },
    ];
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (const gft of gifts) {
      const grp = new THREE.Group();
      const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: gft.c, roughness: 0.55, metalness: 0.1 }));
      m.scale.set(...gft.s);
      const ribbonMat = new THREE.MeshStandardMaterial({ color: gft.r, metalness: 0.6, roughness: 0.3, emissive: gft.r, emissiveIntensity: 0.15 });
      const r1 = new THREE.Mesh(box, ribbonMat);
      r1.scale.set(gft.s[0] + 0.01, gft.s[1] + 0.01, 0.09);
      const r2 = new THREE.Mesh(box, ribbonMat);
      r2.scale.set(0.09, gft.s[1] + 0.01, gft.s[2] + 0.01);
      grp.add(m, r1, r2);
      grp.position.set(gft.x, gft.s[1] / 2, gft.z);
      grp.rotation.y = Math.random() * Math.PI;
      this.treeGroup.add(grp);
    }
  }

  _createTopStar() {
    const star = new THREE.Mesh(
      createStarGeometry(0.55, 0.23, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xffe27a, emissive: 0xffb020, emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.3 })
    );
    const topY = TREE.apexY + 0.35;
    star.position.y = topY;
    this.scene.add(star); // not in treeGroup: spins on its own
    this.topStar = star;

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: createGlowTexture('rgba(255,230,160,0.9)', 'rgba(255,190,60,0.3)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 })
    );
    glow.scale.setScalar(2.6);
    glow.position.y = topY;
    this.scene.add(glow);
    this.starGlow = glow;

    this.starLight = new THREE.PointLight(0xffd27a, 7, 9, 1.5);
    this.starLight.position.set(0, topY - 0.6, 1.4); // in front of / below the star: lights the tree top, not the star itself
    this.scene.add(this.starLight);
  }

  _createSnow() {
    const n = Math.round(3200 * this.quality);
    const H = 22;
    const pos = new Float32Array(n * 3), size = new Float32Array(n), speed = new Float32Array(n), phase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([(Math.random() - 0.5) * 44, Math.random() * H, (Math.random() - 0.5) * 44], i * 3);
      size[i] = 1.5 + Math.random() * 3.5;
      speed[i] = 0.5 + Math.random() * 1.1;
      phase[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    if (!this.snowMaterial) {
      this.snowMaterial = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uPixelRatio: { value: this.renderer.getPixelRatio() }, uHeight: { value: H } },
        vertexShader: snowVertex,
        fragmentShader: snowFragment,
        transparent: true,
        depthWrite: false,
      });
    }
    const snow = this._replacePoints('snowPoints', this.scene, g, this.snowMaterial);
    snow.frustumCulled = false;
  }

  _initPost() {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), this.isMobile ? 0.7 : 0.85, 0.45, 0.6);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  /* ================================================================ ornaments */
  /**
   * Golden-angle spiral on the cone surface.
   *  - u = distance from apex (0..1). Cone surface area grows ∝ u², so u = sqrt(fraction)
   *    gives uniform AREA density (equal spacing top to bottom).
   *  - θ_i = i · golden angle → successive ornaments never line up vertically.
   */
  static spiralPosition(i, n) {
    const f = (i + 0.5) / Math.max(n, 1);
    const u = 0.17 + 0.8 * Math.sqrt(f);
    const h = 1 - u;
    const y = TREE.baseY + h * TREE.height;
    const r = silhouetteRadius(h) * 0.98 + 0.16;
    const theta = i * GOLDEN_ANGLE;
    return { x: Math.cos(theta) * r, y, z: Math.sin(theta) * r, theta, r };
  }

  /** Ornament size adapts to the count so the tree never gets overcrowded. */
  static ornamentScale(n) {
    const slant = Math.hypot(TREE.radius, TREE.height);
    const area = Math.PI * TREE.radius * slant * 0.8;
    const spacing = Math.sqrt(area / Math.max(n, 1));
    return clamp(spacing * 0.62, 0.26, 0.62);
  }

  /**
   * @param {Array<{_id:string, ornamentType:string}>} wishes
   */
  setWishes(wishes) {
    const now = performance.now();
    const existing = new Map(this.ornaments.map((o) => [o.id, o]));
    const n = wishes.length;
    const scale = ChristmasScene.ornamentScale(n);
    const next = [];

    wishes.forEach((w, i) => {
      let o = existing.get(w._id);
      if (o && o.type !== w.ornamentType) o = null;
      if (o) existing.delete(w._id);
      else {
        const group = this.factory.build(w.ornamentType);
        this.ornamentGroup.add(group);
        o = { id: w._id, type: w.ornamentType, group, appearAt: now + Math.min(i, 60) * 35 + 200, phase: Math.random() * Math.PI * 2 };
      }
      const p = ChristmasScene.spiralPosition(i, n);
      o.index = i;
      o.theta = p.theta;
      o.basePos = new THREE.Vector3(p.x, p.y, p.z);
      o.baseScale = scale;
      o.group.position.copy(o.basePos);
      // face outward: local +Z points away from the trunk
      o.group.rotation.y = Math.atan2(p.x, p.z);
      o.group.userData.hit.userData.ornamentIndex = i;
      next.push(o);
    });

    // remove ornaments whose wish disappeared
    for (const o of existing.values()) {
      this.ornamentGroup.remove(o.group);
      this.factory.releaseOrnament(o.group);
    }
    this.ornaments = next;
    this.hitTargets = next.map((o) => o.group.userData.hit);
    if (this.focusIndex >= n) this.clearFocus();
  }

  /* ================================================================ public API */
  /** Rotate the tree so ornament `index` faces the camera and zoom onto it. */
  focusOrnament(index) {
    const o = this.ornaments[index];
    if (!o) return;
    this.focusIndex = index;
    // local azimuth φ (from +Z toward +X); rotating the group by R gives φ+R → want 0
    const phi = Math.atan2(o.basePos.x, o.basePos.z);
    this.focusRotY = this.rotY + angleDelta(this.rotY, -phi);
    this.rotVel = 0;
    this.gestureVel = 0;
    // frame the ornament beside the wish card: card is on the right (landscape) or bottom (portrait)
    const portrait = this._size.width / this._size.height < 0.9 || this._size.width <= 1100;
    this.lookAtTarget.set(portrait ? 0 : 1.3, o.basePos.y - (portrait ? 0.9 : 0), Math.hypot(o.basePos.x, o.basePos.z) * 0.55);
    this.distTarget = CAMERA.focusDist;
    this.ornaments.forEach((orn, i) => {
      const halo = orn.group.userData.halo;
      halo.visible = i === index;
    });
    this.lastInteraction = performance.now();
  }

  clearFocus() {
    if (this.focusIndex >= 0) {
      const o = this.ornaments[this.focusIndex];
      if (o) o.group.userData.halo.visible = false;
    }
    this.focusIndex = -1;
    this.focusRotY = null;
    this.lookAtTarget.set(0, CAMERA.overviewLookY, 0);
    this.distTarget = this.userDist;
    this.lastInteraction = performance.now();
  }

  /** Gesture input: palm horizontal velocity (screen-widths / s) → tree angular velocity. */
  setGestureVelocity(v) {
    if (this.focusIndex >= 0) { this.gestureVel = 0; return; }
    // non-linear response: slow moves = fine control, fast flicks = big spin
    this.gestureVel = Math.sign(v) * Math.min(Math.pow(Math.abs(v), 1.2) * 3.2, 6);
    if (v !== 0) this.lastInteraction = performance.now();
  }

  /**
   * Find the ornament nearest to the screen-space crosshair (default: centre) that is
   * on the camera-facing side of the tree. Score = screen distance + depth penalty,
   * so when two ornaments overlap on screen the one closer to the camera wins.
   * @returns {number} index or -1
   */
  pickNearestToScreenPoint(ndcX = 0, ndcY = 0, maxPixels = Infinity) {
    const { width, height } = this._size;
    const camPos = this.camera.position;
    let best = -1, bestScore = Infinity;
    const world = new THREE.Vector3(), proj = new THREE.Vector3(), axis = new THREE.Vector3(), outward = new THREE.Vector3(), toCam = new THREE.Vector3();
    this.treeGroup.updateMatrixWorld();
    for (const o of this.ornaments) {
      o.group.getWorldPosition(world);
      axis.set(0, world.y, 0);
      outward.subVectors(world, axis).normalize();
      toCam.subVectors(camPos, world).normalize();
      if (outward.dot(toCam) < 0.2) continue; // on the back side of the tree
      proj.copy(world).project(this.camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.1 || Math.abs(proj.y) > 1.1) continue;
      const dx = ((proj.x - ndcX) * width) / 2, dy = ((proj.y - ndcY) * height) / 2;
      const px = Math.hypot(dx, dy);
      if (px > maxPixels) continue;
      const depth = world.distanceTo(camPos);
      const score = px + depth * 8;
      if (score < bestScore) { bestScore = score; best = o.index; }
    }
    return best;
  }

  /**
   * Low-spec mode (switchable at runtime):
   *  - no bloom post-processing (the single most expensive pass)
   *  - ~1/3 particles (tree, snow, sky), larger point size to compensate
   *  - render resolution ≤ 0.8× and capped at 30 fps
   */
  setLowSpec(on) {
    on = !!on;
    if (on === this.lowSpec) return;
    this.lowSpec = on;
    this.quality = this._qualityFactor();
    this.renderer.setPixelRatio(this._pixelRatio());
    this._createStars();
    this._createTreeParticles();
    this._createSnow();
    this._resize();
    this._fps = { frames: 0, since: performance.now() };
  }

  pickNearestToCenter() {
    return this.pickNearestToScreenPoint(0, 0);
  }

  resetView() {
    this.clearFocus();
    this.userDist = CAMERA.overviewDist;
    this.distTarget = CAMERA.overviewDist;
    this.tilt = 0.12;
  }

  /* ================================================================ input */
  _bindEvents() {
    const el = this.renderer.domElement;
    this._onPointerDown = (e) => {
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.lastInteraction = performance.now();
      if (this.pointers.size === 1) {
        this.drag = { startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, lastT: performance.now(), startT: performance.now(), moved: 0 };
        this.rotVel = 0;
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: this.userDist };
        if (this.drag) this.drag.moved = 999; // a 2-finger gesture is never a click
      }
    };
    this._onPointerMove = (e) => {
      if (!this.pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') this._hover(e);
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.lastInteraction = performance.now();

      if (this.pointers.size === 2 && this.pinchStart) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.userDist = clamp(this.pinchStart.dist * (this.pinchStart.d / Math.max(d, 1)), CAMERA.minDist, CAMERA.maxDist);
        if (this.focusIndex < 0) this.distTarget = this.userDist;
        return;
      }
      if (!this.drag) return;
      const now = performance.now();
      const dx = e.clientX - this.drag.lastX, dy = e.clientY - this.drag.lastY;
      const dt = Math.max((now - this.drag.lastT) / 1000, 1 / 240);
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      if (this.drag.moved > 6 && this.focusIndex < 0) {
        const k = 5.5 / Math.max(this._size.width, 320); // full-width drag ≈ 1 revolution
        const dRot = dx * k * Math.PI;
        this.rotY += dRot;
        this.rotVel = THREE.MathUtils.lerp(this.rotVel, dRot / dt, 0.5);
        this.tilt = clamp(this.tilt + dy * 0.0025, -0.12, 0.55);
      }
      this.drag.lastX = e.clientX; this.drag.lastY = e.clientY; this.drag.lastT = now;
    };
    this._onPointerUp = (e) => {
      const wasClick = this.drag && this.pointers.size === 1 && this.drag.moved < 6 && performance.now() - this.drag.startT < 450;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchStart = null;
      if (wasClick) this._click(e);
      if (this.pointers.size === 0) {
        // no inertia if the pointer rested before release
        if (this.drag && performance.now() - this.drag.lastT > 90) this.rotVel = 0;
        this.drag = null;
      }
    };
    this._onWheel = (e) => {
      e.preventDefault();
      this.userDist = clamp(this.userDist * (1 + Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0012), CAMERA.minDist, CAMERA.maxDist);
      if (this.focusIndex < 0) this.distTarget = this.userDist;
      this.lastInteraction = performance.now();
    };
    this._onLeave = () => this.cb.onHover?.(null);

    el.addEventListener('pointerdown', this._onPointerDown);
    el.addEventListener('pointermove', this._onPointerMove);
    el.addEventListener('pointerup', this._onPointerUp);
    el.addEventListener('pointercancel', this._onPointerUp);
    el.addEventListener('pointerleave', this._onLeave);
    el.addEventListener('wheel', this._onWheel, { passive: false });

    this._resizeObserver = new ResizeObserver(() => this._resize());
    this._resizeObserver.observe(this.container);
  }

  _ndc(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }

  _raycastOrnament(e) {
    if (!this.hitTargets?.length) return -1;
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const hits = this.raycaster.intersectObjects(this.hitTargets, false);
    return hits.length ? hits[0].object.userData.ornamentIndex : -1;
  }

  _click(e) {
    let idx = this._raycastOrnament(e);
    // touch fallback: forgiving 40px radius around the finger
    if (idx < 0 && e.pointerType !== 'mouse') {
      const ndc = this._ndc(e);
      idx = this.pickNearestToScreenPoint(ndc.x, ndc.y, 40);
    }
    if (idx >= 0) this.cb.onOrnamentClick?.(idx);
    else this.cb.onBackgroundClick?.();
  }

  _hover(e) {
    const now = performance.now();
    if (now - (this._lastHover || 0) < 50) return;
    this._lastHover = now;
    const idx = this._raycastOrnament(e);
    this.renderer.domElement.style.cursor = idx >= 0 ? 'pointer' : 'grab';
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.cb.onHover?.(idx >= 0 ? { index: idx, x: e.clientX - rect.left, y: e.clientY - rect.top } : null);
  }

  _resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this._size = { width: w, height: h };
    this.camera.aspect = w / h;
    // portrait screens: widen vertical FOV so the whole tree fits
    this.camera.fov = w / h < 0.8 ? 54 : 45;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    const pr = this.renderer.getPixelRatio();
    this.treeMaterial.uniforms.uPixelRatio.value = pr;
    this.starsMaterial.uniforms.uPixelRatio.value = pr;
    this.snowMaterial.uniforms.uPixelRatio.value = pr;
  }

  /* ================================================================ loop */
  _tick = () => {
    // low-spec: cap at ~30 fps (skip every other vsync on 60 Hz screens)
    const frameStart = performance.now();
    if (this.lowSpec && frameStart - this._lastRenderAt < 1000 / 30 - 4) return;
    this._lastRenderAt = frameStart;
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    const t = this.timer.getElapsed();
    const now = performance.now();

    // ---- tree rotation: focus target > drag/inertia + gesture > idle auto-rotate
    if (this.focusRotY !== null) {
      this.rotY = damp(this.rotY, this.focusRotY, 4.5, dt);
    } else if (!this.drag) {
      // speed up quickly, but coast down slowly when the hand stops (a wave keeps spinning)
      const slowing = Math.abs(this.gestureVel) < Math.abs(this.gestureVelSmoothed) &&
        Math.sign(this.gestureVel || this.gestureVelSmoothed) === Math.sign(this.gestureVelSmoothed);
      this.gestureVelSmoothed = damp(this.gestureVelSmoothed, this.gestureVel, slowing ? 1.6 : 6, dt);
      this.rotVel *= Math.exp(-2.2 * dt); // inertia damping
      const idle = now - this.lastInteraction > 4000 && Math.abs(this.gestureVelSmoothed) < 0.01;
      const auto = idle ? 0.12 : 0;
      this.rotY += (this.rotVel + this.gestureVelSmoothed + auto) * dt;
    }
    this.treeGroup.rotation.y = this.rotY;

    // ---- camera: spherical orbit around lookAt
    this.dist = damp(this.dist, this.distTarget, 3.5, dt);
    this.lookAt.x = damp(this.lookAt.x, this.lookAtTarget.x, 3.5, dt);
    this.lookAt.y = damp(this.lookAt.y, this.lookAtTarget.y, 3.5, dt);
    this.lookAt.z = damp(this.lookAt.z, this.lookAtTarget.z, 3.5, dt);
    const tilt = this.focusIndex >= 0 ? 0.08 : this.tilt;
    this.camera.position.set(
      this.lookAt.x,
      this.lookAt.y + Math.sin(tilt) * this.dist,
      this.lookAt.z + Math.cos(tilt) * this.dist
    );
    this.camera.lookAt(this.lookAt);

    // ---- ornaments: drop-in, swing, highlight pulse
    for (const o of this.ornaments) {
      const g = o.group;
      const p = clamp((now - o.appearAt) / 900, 0, 1);
      const appear = p <= 0 ? 0 : easeOutBack(p);
      const focused = o.index === this.focusIndex;
      const pulse = focused ? 1.45 + Math.sin(t * 4) * 0.08 : 1;
      g.visible = p > 0;
      g.scale.setScalar(Math.max(o.baseScale * appear * pulse, 0.0001));
      g.position.y = o.basePos.y + (1 - Math.min(p * 1.4, 1)) * 1.5;
      g.userData.visual.rotation.z = Math.sin(t * 1.3 + o.phase) * 0.12;
      if (o.type === 'glowing_star' || o.type === 'snowflake') g.userData.visual.rotation.y = Math.sin(t * 0.8 + o.phase) * 0.6;
      if (focused) {
        const halo = g.userData.halo;
        halo.material.opacity = 0.3 + Math.sin(t * 4) * 0.1;
      }
    }

    // ---- star, lights, shaders
    this.topStar.rotation.y = t * 0.9;
    this.topStar.position.y = TREE.apexY + 0.35 + Math.sin(t * 1.6) * 0.05;
    this.starGlow.position.y = this.topStar.position.y;
    const s = 2.4 + Math.sin(t * 2.2) * 0.25;
    this.starGlow.scale.set(s, s, 1);
    this.starLight.intensity = 7 + Math.sin(t * 2.2) * 2;
    this.warmLight.intensity = 28 + Math.sin(t * 1.7) * 3;

    this.treeMaterial.uniforms.uTime.value = t;
    this.starsMaterial.uniforms.uTime.value = t;
    this.snowMaterial.uniforms.uTime.value = t;

    if (this.lowSpec) this.renderer.render(this.scene, this.camera); // no bloom
    else this.composer.render(dt);
    this._countFps(now);
  };

  /** Reports measured frames-per-second once a second (used for auto low-spec detection). */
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
    this.renderer.setAnimationLoop(null);
    this.timer.dispose?.();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this._onPointerDown);
    el.removeEventListener('pointermove', this._onPointerMove);
    el.removeEventListener('pointerup', this._onPointerUp);
    el.removeEventListener('pointercancel', this._onPointerUp);
    el.removeEventListener('pointerleave', this._onLeave);
    el.removeEventListener('wheel', this._onWheel);
    this._resizeObserver?.disconnect();

    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        m.map?.dispose();
        m.dispose();
      }
    });
    this.factory.dispose();
    this.envMap?.dispose();
    this.composer.dispose?.();
    this.renderer.dispose();
    el.remove();
  }
}
