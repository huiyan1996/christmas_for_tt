/**
 * Building blocks of the "cyber" particle Christmas tree (navy + champagne gold):
 * emerald particle cone, golden ribbon spiral, constellation lines, metal beads, crystal star,
 * glowing ground with particle snowflakes, a "Merry Christmas" particle caption, falling snow
 * and the magic wand cursor (star, trail, ribbon to the locked item, burst).
 *
 * Pure three.js, no app state: CyberTree.js wires these together.
 */
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
const ADD = THREE.AdditiveBlending;

export const PALETTE = {
  bgCenter: 0x0b1528,
  bgEdge: 0x040810,
  fog: 0x060c18,
  champagneGold: 0xf5d78e,
  warmAmber: 0xffb45c,
  cyberCyan: 0x45e8cf,
};

/** Tree shape (world units). */
export const TREE = { height: 6.5, baseRadius: 2.7, yOffset: -2.95 };

/** Particle budgets per quality level. */
export function treeCounts(level) {
  if (level === 'low') return { particles: 6200, ribbon: 7000, beads: 100, snow: 420, sparkles: 300, nodes: 30, links: 36, flake: 0.45, textStep: 3, boost: 1.55 };
  if (level === 'mobile') return { particles: 7000, ribbon: 9000, beads: 120, snow: 550, sparkles: 360, nodes: 36, links: 42, flake: 0.5, textStep: 3, boost: 1 };
  return { particles: 15000, ribbon: 22000, beads: 210, snow: 1100, sparkles: 800, nodes: 54, links: 68, flake: 1, textStep: 2, boost: 1 };
}

/* ================================================================ textures */
function canvasTexture(draw, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Soft gold glow with `rays` star rays. */
export function glowTexture(rays = 8, strong = false) {
  return canvasTexture((g, S) => {
    const h = S / 2;
    const r = g.createRadialGradient(h, h, 0, h, h, h);
    if (strong) {
      r.addColorStop(0, 'rgba(255, 253, 240, 1)');
      r.addColorStop(0.24, 'rgba(248, 222, 152, 0.96)');
      r.addColorStop(0.54, 'rgba(220, 165, 64, 0.36)');
      r.addColorStop(1, 'rgba(220, 165, 64, 0)');
    } else {
      r.addColorStop(0, 'rgba(255, 253, 240, 1)');
      r.addColorStop(0.22, 'rgba(248, 220, 146, 0.82)');
      r.addColorStop(0.55, 'rgba(245, 215, 142, 0.18)');
      r.addColorStop(1, 'rgba(245, 215, 142, 0)');
    }
    g.fillStyle = r;
    g.fillRect(0, 0, S, S);
    g.save();
    g.translate(h, h);
    for (let i = 0; i < rays; i++) {
      g.rotate((Math.PI * 2) / rays);
      const long = i % 2 === 0;
      const len = long ? h * (strong ? 0.96 : 0.95) : h * (strong ? 0.58 : 0.55);
      const w = long ? (strong ? 4.2 : 3.5) : strong ? 2.3 : 1.8;
      const lg = g.createLinearGradient(0, 0, len, 0);
      lg.addColorStop(0, strong ? 'rgba(255, 252, 232, 0.98)' : 'rgba(255, 252, 232, 0.9)');
      if (strong) lg.addColorStop(0.55, 'rgba(245, 215, 142, 0.62)');
      lg.addColorStop(1, 'rgba(245, 215, 142, 0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(0, -w);
      g.lineTo(len, 0);
      g.lineTo(0, w);
      g.closePath();
      g.fill();
    }
    g.restore();
  });
}

/** Six-armed snowflake sprite. */
export function snowflakeTexture() {
  return canvasTexture((g, S) => {
    const h = S / 2;
    const r = g.createRadialGradient(h, h, 0, h, h, h);
    r.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    r.addColorStop(0.24, 'rgba(225, 245, 255, 0.55)');
    r.addColorStop(0.58, 'rgba(185, 224, 255, 0.16)');
    r.addColorStop(1, 'rgba(185, 224, 255, 0)');
    g.fillStyle = r;
    g.fillRect(0, 0, S, S);
    g.save();
    g.translate(h, h);
    g.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -32);
      g.stroke();
      g.lineWidth = 1.6;
      [13, 22].forEach((d, k) => {
        const l = k === 0 ? 10 : 7;
        g.beginPath();
        g.moveTo(0, -d);
        g.lineTo(-l * 0.72, -d - l * 0.72);
        g.moveTo(0, -d);
        g.lineTo(l * 0.72, -d - l * 0.72);
        g.stroke();
      });
    }
    g.restore();
  });
}

/* ================================================================ background */
/** Full-screen radial navy gradient drawn behind everything (clip-space quad). */
export function createBackdrop() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uCenter: { value: new THREE.Color(PALETTE.bgCenter) },
      uEdge: { value: new THREE.Color(PALETTE.bgEdge) },
      uAspect: { value: 1 },
      uDim: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCenter; uniform vec3 uEdge; uniform float uAspect; uniform float uDim;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.46)) * vec2(uAspect, 1.0);
        float r = clamp(length(p) / 0.9, 0.0, 1.0);
        vec3 col = mix(uCenter, uEdge, smoothstep(0.0, 1.0, r));
        col *= 1.0 - uDim * 0.35;
        // tiny dither against banding
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        gl_FragColor = vec4(col + (n - 0.5) / 255.0, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return mesh;
}

/* ================================================================ ground snowflake */
function particleSnowflake(radius, count, pixelRatio) {
  const pos = [], col = [], size = [], phase = [];
  const white = new THREE.Color(0xffffff), blue = new THREE.Color(0x4bc8ff), ice = new THREE.Color(0x9ee6ff), c = new THREE.Color();
  const push = (x, y, z, s, k) => {
    pos.push(x, y, z);
    c.lerpColors(white, k > 0.55 ? blue : ice, k);
    col.push(c.r, c.g, c.b);
    size.push(s);
    phase.push(Math.random() * Math.PI * 2);
  };
  const per = Math.floor(count / 6);
  for (let arm = 0; arm < 6; arm++) {
    const a = (arm * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
    for (let m = 0; m < per; m++) {
      const pick = Math.random();
      let x = 0, y = 0, z = (Math.random() - 0.5) * radius * 0.11, s = 0.068, k = 0.35;
      if (pick < 0.4) { // spine
        const d = Math.pow(Math.random(), 0.84) * radius, w = (1 - d / radius) * radius * 0.095 + 0.026;
        x = (Math.random() - 0.5) * w; y = d; z *= 1.1 - (d / radius) * 0.45;
        s = 0.075 + (1 - d / radius) * 0.052; k = 0.12 + (d / radius) * 0.46;
      } else if (pick < 0.8) { // side branches
        const b = Math.random();
        const at = b < 0.38 ? radius * 0.34 : b < 0.74 ? radius * 0.58 : radius * 0.78;
        const len = b < 0.38 ? radius * 0.38 : b < 0.74 ? radius * 0.3 : radius * 0.18;
        const side = Math.random() < 0.5 ? -1 : 1, d = Math.random() * len, q = side * (Math.PI / 3), j = radius * 0.056;
        x = Math.sin(q) * d + (Math.random() - 0.5) * j; y = at + Math.cos(q) * d + (Math.random() - 0.5) * j;
        z *= 0.72; s = 0.064 + Math.random() * 0.04; k = 0.5 + Math.random() * 0.46;
      } else { // centre
        const d = Math.pow(Math.random(), 0.6) * radius * 0.32, q = Math.random() * (Math.PI / 3);
        x = Math.sin(q) * d; y = Math.cos(q) * d; s = 0.068 + Math.random() * 0.038; k = 0.25 + Math.random() * 0.45;
      }
      push(x * ca - y * sa, x * sa + y * ca, z, s, k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aColor; attribute float aSize; attribute float aPhase;
      uniform float uTime; uniform float uPixelRatio;
      varying vec3 vColor; varying float vTwinkle; varying float vDepthShade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        float boost = clamp(16.0 / max(dist, 4.0), 0.75, 1.65);
        float tw = 0.64 + 0.36 * sin(uTime * 3.0 + aPhase * 3.0);
        vTwinkle = tw;
        vDepthShade = clamp(0.72 + 0.38 * boost, 0.7, 1.28);
        vColor = aColor;
        gl_PointSize = aSize * uPixelRatio * (248.0 / dist) * boost * (0.86 + 0.28 * tw);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor; varying float vTwinkle; varying float vDepthShade;
      void main() {
        if (uOpacity < 0.01) discard;
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float pin = smoothstep(0.24, 0.0, d);
        float halo = pow(smoothstep(0.5, 0.0, d), 1.45);
        vec3 col = vColor * (0.72 + 0.45 * pin) * vDepthShade;
        gl_FragColor = vec4(col, (halo * 0.68 + pin * 0.55) * (0.76 + 0.24 * vTwinkle) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: ADD,
  });
  return { points: new THREE.Points(geo, mat), mat };
}

/* ================================================================ caption */
const CAPTION_FONTS = '"Great Vibes", "Snell Roundhand", "Brush Script MT", Georgia, serif';

/** "Merry Christmas" written in gold dust, in front of the tree's foot. */
export function createCaption(y, pixelRatio, step = 2) {
  const c = document.createElement('canvas');
  c.width = 1400;
  c.height = 280;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `400 150px ${CAPTION_FONTS}`;
  g.fillStyle = g.strokeStyle = '#ffffff';
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  g.strokeText('Merry Christmas', c.width / 2, c.height / 2 + 6);
  g.fillText('Merry Christmas', c.width / 2, c.height / 2 + 6);
  const data = g.getImageData(0, 0, c.width, c.height).data;
  const pos = [], scatter = [], phase = [], size = [];
  const W = 5.6, H = 1.15, Z = 3.28;
  for (let py = 0; py < c.height; py += step) {
    for (let px = 0; px < c.width; px += step) {
      const a = data[(py * c.width + px) * 4 + 3];
      if (a <= 85) continue;
      const x = (px / c.width - 0.5) * W + (Math.random() - 0.5) * 0.014;
      const yy = y - (py / c.height - 0.5) * H + (Math.random() - 0.5) * 0.014;
      pos.push(x, yy, Z + (Math.random() - 0.5) * 0.05);
      const ang = Math.random() * Math.PI * 2, r = 4.5 + Math.random() * 5.8;
      scatter.push(Math.cos(ang) * r, yy + (Math.random() - 0.5) * 3.6, Math.sin(ang) * r);
      phase.push(Math.random() * Math.PI * 2);
      size.push(0.036 + (a / 255) * 0.026 + Math.random() * 0.018);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aScatterPos', new THREE.Float32BufferAttribute(scatter, 3));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio }, uAppear: { value: 0 }, uScatter: { value: 0 }, uDimFactor: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aScatterPos; attribute float aPhase; attribute float aSize;
      uniform float uTime; uniform float uPixelRatio; uniform float uAppear; uniform float uScatter;
      varying float vBreath;
      void main() {
        float formMix = 1.0 - smoothstep(0.0, 1.0, uAppear);
        vec3 base = mix(position, aScatterPos * 0.55, formMix);
        vec3 pos = mix(base, aScatterPos, uScatter);
        float wave = sin(uTime * 1.65 - pos.x * 0.85);
        pos.y += sin(uTime * 1.4 + aPhase) * 0.011 + wave * 0.012;
        pos.x += cos(uTime * 1.2 + aPhase * 1.3) * 0.006;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float twinkle = 0.5 + 0.5 * sin(uTime * 2.4 + aPhase * 3.1);
        vBreath = 0.5 + 0.3 * wave + 0.2 * twinkle;
        gl_PointSize = aSize * uPixelRatio * (225.0 / -mv.z) * (0.88 + 0.26 * vBreath);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAppear; uniform float uDimFactor;
      varying float vBreath;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float pin = smoothstep(0.22, 0.0, d);
        float halo = pow(smoothstep(0.5, 0.0, d), 1.65);
        vec3 gold = mix(vec3(0.86, 0.62, 0.24), vec3(1.0, 0.90, 0.66), clamp(vBreath, 0.0, 1.0));
        float alpha = (halo * 0.54 + pin * 0.34) * uAppear * (0.7 + 0.3 * vBreath) * uDimFactor;
        gl_FragColor = vec4(gold * (0.74 + 0.24 * pin) * uDimFactor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: ADD,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, mat };
}

/** Load the script font first (if the page has it) so the caption isn't drawn in a fallback. */
export function captionFontReady() {
  if (!document.fonts?.load) return Promise.resolve();
  return Promise.race([
    document.fonts.load('400 150px "Great Vibes"').catch(() => {}),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
}

/* ================================================================ the tree */
/**
 * @param {ReturnType<typeof treeCounts>} counts
 * @returns tree API: root (static), treeGroup (spins), update(), surfacePoint(), addSpin(), intro state …
 */
export function createCyberTree(counts, pixelRatio) {
  const root = new THREE.Group();
  const treeGroup = new THREE.Group();
  root.add(treeGroup);
  const { height: H, baseRadius: R, yOffset: Y0 } = TREE;
  const glow = glowTexture(8);
  const disposables = [glow];

  // star flash at the very start of the intro
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff2cc, transparent: true, opacity: 0, blending: ADD, depthWrite: false }));
  flash.position.set(0, 0.25, 0);
  root.add(flash);

  /* ---- emerald particle cone */
  const N = counts.particles;
  const pos = new Float32Array(N * 3), scat = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const size = new Float32Array(N), phase = new Float32Array(N), hgt = new Float32Array(N);
  const deep = new THREE.Color(0x074d38), mid = new THREE.Color(0x139e70), bright = new THREE.Color(0x3cf5c4);
  const frost = new THREE.Color(0xd3fff3), goldDot = new THREE.Color(0xffe7a6), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const t = 1 - Math.pow(Math.random(), 0.56);
    const a = Math.random() * Math.PI * 2;
    const tier = Math.pow(Math.sin(t * Math.PI * 6.5), 2);
    const wob = 0.045 * Math.sin(a * 7 + t * 14);
    const rad = R * Math.pow(1 - t, 0.86) * (0.9 + 0.19 * tier + wob);
    const shell = Math.random() < 0.68;
    const k = shell ? 0.76 + Math.pow(Math.random(), 0.55) * 0.24 : Math.sqrt(Math.random()) * 0.78;
    const tip = Math.pow(Math.max(0, 1 - t / 0.1), 2) * 0.36;
    const r = Math.max(0.03, rad * k + tip);
    const droop = -0.14 * Math.pow(k, 2) * (1 - t * 0.55);
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Y0 + t * H + droop + (Math.random() - 0.5) * 0.08;
    pos[i * 3 + 2] = Math.sin(a) * r;
    let s = 0.08;
    if (!shell) { c.lerpColors(deep, mid, k); s = 0.068 + Math.random() * 0.045; }
    else if (Math.random() < 0.06) { c.copy(goldDot); s = 0.085 + Math.random() * 0.05; }
    else {
      const e = Math.pow(Math.max(0, (k - 0.76) / 0.24), 1.5);
      c.lerpColors(mid, bright, 0.38 + 0.52 * e);
      if (e > 0.72 && Math.random() < 0.45) c.lerp(frost, 0.55);
      s = 0.075 + 0.055 * e + Math.random() * 0.04;
    }
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), sr = 4.2 + Math.pow(Math.random(), 0.62) * 11.2;
    scat[i * 3] = Math.sin(ph) * Math.cos(th) * sr;
    scat[i * 3 + 1] = Math.cos(ph) * sr * 0.68;
    scat[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sr - 1;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    size[i] = s;
    phase[i] = Math.random() * Math.PI * 2;
    hgt[i] = t;
  }
  const coneGeo = new THREE.BufferGeometry();
  coneGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  coneGeo.setAttribute('aScatterPos', new THREE.BufferAttribute(scat, 3));
  coneGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  coneGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  coneGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  coneGeo.setAttribute('aRibbonT', new THREE.BufferAttribute(hgt, 1));
  const coneMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio }, uDimFactor: { value: 1 }, uBurstOut: { value: 0 }, uScatter: { value: 1 }, uBoost: { value: counts.boost } },
    vertexShader: /* glsl */ `
      attribute vec3 aScatterPos; attribute vec3 aColor; attribute float aSize; attribute float aPhase; attribute float aRibbonT;
      uniform float uTime; uniform float uPixelRatio; uniform float uBurstOut; uniform float uScatter; uniform float uBoost;
      varying vec3 vColor; varying float vAlpha;
      void main() {
        vec3 galaxy = mix(vec3(0.0, 0.25, 0.0), aScatterPos, uBurstOut);
        float s = uScatter;
        vec3 b = mix(position, galaxy, s);
        float sw = pow(s, 1.08) * 3.4;
        float cs = cos(sw), sn = sin(sw);
        vec3 pos = vec3(b.x * cs - b.z * sn, b.y, b.x * sn + b.z * cs);
        float amp = mix(0.015, 0.11, s);
        pos.x += sin(uTime * 1.1 + aPhase + pos.y) * amp;
        pos.z += cos(uTime * 0.95 + aPhase) * amp;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float melt = mix(smoothstep(0.0, 0.1, aRibbonT), 1.0, s);
        float tw = 0.65 + 0.35 * sin(uTime * 2.4 + aPhase * 3.2);
        gl_PointSize = aSize * uPixelRatio * (285.0 / -mv.z) * (0.88 + 0.28 * tw) * (0.5 + 0.5 * uBoost);
        vColor = aColor * (0.52 + 0.26 * tw) * uBoost;
        vAlpha = (0.44 + 0.22 * tw) * melt * smoothstep(0.0, 0.18, uBurstOut);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDimFactor;
      varying vec3 vColor; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float pin = smoothstep(0.19, 0.0, d);
        float halo = pow(smoothstep(0.5, 0.0, d), 1.24);
        vec3 col = vColor + vColor * 0.36 * pin;
        gl_FragColor = vec4(col * uDimFactor, (halo * 0.54 + pin * 0.44) * vAlpha * uDimFactor);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: ADD,
  });
  const cone = new THREE.Points(coneGeo, coneMat);
  cone.frustumCulled = false;
  treeGroup.add(cone);

  /* ---- constellation lines + node sparks */
  const nodes = [];
  for (let i = 0; i < counts.nodes; i++) {
    const t = 0.14 + Math.random() * 0.74;
    const a = (i / counts.nodes) * Math.PI * 2 * 5 + (Math.random() - 0.5) * 0.7;
    const r = R * Math.pow(1 - t, 0.86) * (0.45 + Math.random() * 0.42);
    nodes.push(new THREE.Vector3(Math.cos(a) * r, Y0 + t * H, Math.sin(a) * r));
  }
  const linePos = [], used = new Set();
  for (let i = 0, links = 0; i < nodes.length && links < counts.links; i++) {
    const near = [];
    for (let j = i + 1; j < nodes.length; j++) {
      const d = nodes[i].distanceTo(nodes[j]);
      if (d > 0.55 && d < 1.38) near.push({ j, d });
    }
    near.sort((p, q) => p.d - q.d);
    for (let k = 0; k < Math.min(2, near.length) && links < counts.links; k++, links++) {
      const b = nodes[near[k].j];
      linePos.push(nodes[i].x, nodes[i].y, nodes[i].z, b.x, b.y, b.z);
      used.add(i);
      used.add(near[k].j);
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0xaefde8, transparent: true, opacity: 0, blending: ADD, depthWrite: false });
  treeGroup.add(new THREE.LineSegments(lineGeo, lineMat));
  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.Float32BufferAttribute([...used].flatMap((i) => nodes[i].toArray()), 3));
  const nodeMat = new THREE.PointsMaterial({ color: 0xfff5d6, map: glow, size: 0.24, transparent: true, opacity: 0, blending: ADD, depthWrite: false });
  treeGroup.add(new THREE.Points(nodeGeo, nodeMat));

  /* ---- golden ribbon spiral, lit from the bottom up */
  const M = counts.ribbon;
  const rp = new Float32Array(M * 3), rs = new Float32Array(M * 3), rprog = new Float32Array(M), rsize = new Float32Array(M), rph = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    const t = 0.04 + Math.random() * 0.92;
    const a = t * Math.PI * 2 * 3.85 + 0.4;
    const env = Math.pow(Math.sin(((t - 0.04) / 0.92) * Math.PI), 0.55);
    const across = Math.random() < 0.45 ? (Math.random() < 0.5 ? -1 : 1) * (1 - Math.pow(Math.random(), 2.4) * 0.22) : (Math.random() * 2 - 1) * 0.9;
    const w = 0.46 * (1 - t * 0.45) * env;
    const r = (R + 0.32) * Math.pow(1 - t, 0.85) + 0.15 * env + (Math.random() - 0.5) * 0.05;
    rp[i * 3] = Math.cos(a) * r;
    rp[i * 3 + 1] = Y0 + t * H + across * w + Math.sin(a * 2) * 0.07 * env;
    rp[i * 3 + 2] = Math.sin(a) * r;
    rsize[i] = 0.062 + 0.056 * Math.pow(Math.abs(across), 2) + Math.random() * 0.034;
    const ga = t * Math.PI * 5 + (i % 3) * 2.1, gr = 3.8 + t * 10.2 + (Math.random() - 0.5) * 1.6;
    rs[i * 3] = Math.cos(ga) * gr;
    rs[i * 3 + 1] = (Math.random() - 0.5) * 4.2;
    rs[i * 3 + 2] = Math.sin(ga) * gr - 1;
    rprog[i] = t;
    rph[i] = Math.random() * Math.PI * 2;
  }
  const ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  ribGeo.setAttribute('aScatterPos', new THREE.BufferAttribute(rs, 3));
  ribGeo.setAttribute('aProgress', new THREE.BufferAttribute(rprog, 1));
  ribGeo.setAttribute('aSize', new THREE.BufferAttribute(rsize, 1));
  ribGeo.setAttribute('aPhase', new THREE.BufferAttribute(rph, 1));
  const ribMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio }, uDimFactor: { value: 1 }, uBurstOut: { value: 0 }, uScatter: { value: 1 }, uLightProgress: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aScatterPos; attribute float aProgress; attribute float aSize; attribute float aPhase;
      uniform float uTime; uniform float uPixelRatio; uniform float uBurstOut; uniform float uScatter; uniform float uLightProgress;
      varying float vGlow; varying float vAlpha;
      void main() {
        vec3 galaxy = mix(vec3(0.0, 0.25, 0.0), aScatterPos, uBurstOut);
        vec3 b = mix(position, galaxy, uScatter);
        float sw = pow(uScatter, 1.08) * 3.4;
        float cs = cos(sw), sn = sin(sw);
        vec3 pos = vec3(b.x * cs - b.z * sn, b.y, b.x * sn + b.z * cs);
        pos.y += sin(uTime * 1.5 + aProgress * 11.0 + aPhase) * 0.018;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float lit = mix(smoothstep(aProgress - 0.08, aProgress + 0.04, uLightProgress), 1.0, uScatter);
        float breath = 0.55 + 0.45 * sin(uTime * 2.2 - aProgress * 16.0 + aPhase * 0.7);
        vGlow = breath;
        vAlpha = lit * 0.85 * smoothstep(0.0, 0.18, uBurstOut);
        gl_PointSize = aSize * uPixelRatio * (162.0 / -mv.z) * (0.84 + 0.34 * breath);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDimFactor;
      varying float vGlow; varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float pin = smoothstep(0.24, 0.0, d);
        float soft = smoothstep(0.5, 0.06, d);
        vec3 gold = mix(vec3(0.95, 0.72, 0.30), vec3(1.0, 0.96, 0.82), vGlow);
        gl_FragColor = vec4(gold * (0.94 + 0.3 * pin) * uDimFactor, (soft * 0.65 + pin * 0.4) * vAlpha * uDimFactor);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: ADD,
  });
  const ribbon = new THREE.Points(ribGeo, ribMat);
  ribbon.frustumCulled = false;
  treeGroup.add(ribbon);

  /* ---- metal beads (they appear as the light climbs) */
  const beadGeo = new THREE.SphereGeometry(0.062, 12, 12);
  const beadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xc2942a, emissiveIntensity: 0.32, metalness: 0.94, roughness: 0.14 });
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, counts.beads);
  const beadInfo = [];
  const dummy = new THREE.Object3D();
  const beadColors = [0xf5d78e, 0xffd17d, 0xfff3db, 0xe0f8ff, 0xf5d78e];
  for (let i = 0; i < counts.beads; i++) {
    const t = 0.06 + Math.random() * 0.85, a = Math.random() * Math.PI * 2;
    const r = R * Math.pow(1 - t, 0.87) * (0.86 + Math.random() * 0.14);
    beadInfo.push({ x: Math.cos(a) * r, y: Y0 + t * H, z: Math.sin(a) * r, h: t, s: i % 8 === 0 ? 1.28 + Math.random() * 0.42 : 0.48 + Math.random() * 0.52, ph: Math.random() * Math.PI * 2 });
    dummy.position.set(0, -100, 0);
    dummy.scale.setScalar(1e-4);
    dummy.updateMatrix();
    beads.setMatrixAt(i, dummy.matrix);
    beads.setColorAt(i, c.setHex(beadColors[i % beadColors.length]));
  }
  beads.visible = false;
  treeGroup.add(beads);

  /* ---- crystal star */
  const star = new THREE.Group();
  const starY = Y0 + H + 0.36;
  star.position.y = starY;
  const crystal = new THREE.MeshStandardMaterial({ color: 0xf4d176, emissive: 0x8f6318, emissiveIntensity: 0.36, metalness: 0.92, roughness: 0.18, flatShading: true });
  const oct = (r, rz, sx, sy, sz) => {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), crystal);
    m.rotation.z = rz;
    m.scale.set(sx, sy, sz);
    return m;
  };
  const halo = new THREE.Group();
  halo.rotation.set(0.95, 0.15, 0.36);
  halo.add(new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.01, 10, 64), new THREE.MeshBasicMaterial({ color: PALETTE.champagneGold, transparent: true, opacity: 0.58, blending: ADD })));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff1cc, transparent: true, opacity: 0.82, blending: ADD, depthWrite: false }));
    sp.position.set(Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0);
    const s = i % 2 === 0 ? 0.24 : 0.16;
    sp.scale.set(s, s, 1);
    halo.add(sp);
  }
  const starGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffde96, transparent: true, opacity: 0.22, blending: ADD, depthWrite: false }));
  starGlow.scale.set(1.75, 1.75, 1);
  starGlow.position.z = -0.12;
  star.add(oct(0.42, 0, 0.46, 1.38, 0.36), oct(0.42, Math.PI / 2, 0.46, 1.38, 0.36), oct(0.32, Math.PI / 4, 0.42, 1.15, 0.32), oct(0.32, -Math.PI / 4, 0.42, 1.15, 0.32), halo, starGlow);
  star.scale.setScalar(1e-4);
  treeGroup.add(star);

  /* ---- ground: glow disc, sparkles, particle snowflakes */
  const ground = new THREE.Group();
  ground.position.y = Y0 - 0.08;
  const groundMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uOpacity; varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float edge = pow(smoothstep(1.0, 0.04, r), 2.1);
        float ripple = 0.5 + 0.5 * sin(r * 10.0 - uTime * 1.4 + sin(ang * 3.0 + uTime * 0.4) * 0.45);
        float core = exp(-r * r * 4.5);
        float pool = exp(-r * r * 1.95) * (0.72 + 0.28 * ripple);
        vec3 col = mix(vec3(0.04, 0.20, 0.30), vec3(0.09, 0.58, 0.46), smoothstep(0.88, 0.16, r));
        col = mix(col, vec3(0.80, 0.64, 0.34), core * 0.36 + ripple * exp(-r * r * 3.2) * 0.16);
        gl_FragColor = vec4(col * 0.86, (core * 0.32 + pool * 0.24) * edge * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: ADD,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 13.8), groundMat);
  disc.rotation.x = -Math.PI / 2;
  ground.add(disc);
  const sp = new Float32Array(counts.sparkles * 3);
  for (let i = 0; i < counts.sparkles; i++) {
    const a = Math.random() * Math.PI * 2, r = 2.2 + Math.pow(Math.random(), 0.78) * 5.8;
    sp[i * 3] = Math.cos(a) * r;
    sp[i * 3 + 1] = -0.02 + Math.random() * 0.18;
    sp[i * 3 + 2] = Math.sin(a) * r;
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const spMat = new THREE.PointsMaterial({ color: 0xffe9b0, map: glow, size: 0.15, transparent: true, opacity: 0, blending: ADD, depthWrite: false });
  ground.add(new THREE.Points(spGeo, spMat));
  const flakes = [
    { r: 0.94, n: 2200, pos: [2.42, 0.74, 1.82], rot: [-0.52, -0.58, 0.24] },
    { r: 0.66, n: 1400, pos: [-2.36, 0.52, 1.88], rot: [-0.48, 0.56, -0.22] },
    { r: 0.44, n: 900, pos: [1.74, 0.34, 2.52], rot: [-0.58, -0.38, 0.16] },
  ].map((f, i) => {
    const flake = particleSnowflake(f.r, Math.round(f.n * counts.flake), pixelRatio);
    flake.points.position.set(...f.pos);
    flake.points.rotation.set(...f.rot);
    flake.baseRotZ = f.rot[2];
    flake.phase = i * 1.5;
    ground.add(flake.points);
    return flake;
  });
  root.add(ground);

  /* ---- falling snow (motion in the shader) */
  const snowTex = snowflakeTexture();
  disposables.push(snowTex);
  const S = counts.snow;
  const sPos = new Float32Array(S * 3), sSize = new Float32Array(S), sSeed = new Float32Array(S), sSpeed = new Float32Array(S);
  for (let i = 0; i < S; i++) {
    sPos[i * 3] = (Math.random() - 0.5) * 26;
    sPos[i * 3 + 1] = (Math.random() - 0.5) * 18;
    sPos[i * 3 + 2] = (Math.random() - 0.5) * 18 - 1.5;
    sSize[i] = 0.22 + Math.pow(Math.random(), 1.8) * 0.52;
    sSeed[i] = Math.random() * Math.PI * 2;
    sSpeed[i] = 0.12 + Math.random() * 0.28;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  snowGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 1));
  snowGeo.setAttribute('aSpeed', new THREE.BufferAttribute(sSpeed, 1));
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio }, uTex: { value: snowTex }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aSeed; attribute float aSpeed;
      uniform float uTime; uniform float uPixelRatio;
      varying float vRot; varying float vAlpha;
      void main() {
        vec3 pos = position;
        pos.y = mod(pos.y + 8.5 - uTime * aSpeed, 17.5) - 8.5;
        pos.x += sin(uTime * 0.55 + aSeed) * 0.42;
        pos.y += cos(uTime * 0.42 + aSeed * 1.7) * 0.16;
        pos.z += cos(uTime * 0.48 + aSeed * 1.3) * 0.28;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio * (340.0 / -mv.z);
        vRot = uTime * (0.28 + mod(aSeed, 0.4)) + aSeed;
        vAlpha = 0.45 + 0.4 * sin(uTime * 1.1 + aSeed * 2.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex; uniform float uOpacity;
      varying float vRot; varying float vAlpha;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float c = cos(vRot), s = sin(vRot);
        vec4 tex = texture2D(uTex, vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + vec2(0.5));
        if (tex.a < 0.02) discard;
        gl_FragColor = vec4(tex.rgb * 1.1, tex.a * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: ADD,
  });
  const snow = new THREE.Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  root.add(snow);

  /* ---- caption (added once the script font is ready) */
  let caption = null;
  captionFontReady().then(() => {
    if (disposed) return;
    caption = createCaption(Y0 - 0.24, pixelRatio, counts.textStep);
    root.add(caption.points);
  });

  /* ---- state */
  let clock = -0.2;      // intro clock (s); frozen until the opening plays
  let started = false;
  let spin = 0;          // spin impulse (rad/s), decays
  let scatter = 1;       // shown scatter amount
  let dim = 1;
  let disposed = false;

  function hideBeads() {
    for (let i = 0; i < counts.beads; i++) {
      dummy.position.set(0, -100, 0);
      dummy.scale.setScalar(1e-4);
      dummy.updateMatrix();
      beads.setMatrixAt(i, dummy.matrix);
    }
    beads.instanceMatrix.needsUpdate = true;
    beads.visible = false;
  }

  /** Point on the tree's outer surface: hRatio 0 (foot) … 1 (top), angle in radians. */
  function surfacePoint(h, angle, offset = 0.16, out = new THREE.Vector3()) {
    const tier = Math.pow(Math.sin(h * Math.PI * 6.5), 2);
    const r = R * Math.pow(1 - h, 0.86) * (0.9 + 0.19 * tier) + offset;
    return out.set(Math.cos(angle) * r, Y0 + h * H, Math.sin(angle) * r);
  }

  function intro() {
    const t = Math.max(0, clock);
    return { clock: t, active: t < 6.8, converge: clamp((t - 4.4) / 2.2, 0, 1) };
  }

  /**
   * @param dt seconds, time seconds, dimTarget 1 normal … ~0.4 dimmed, autoSpin bool, scatterTarget 0|1
   */
  function update(dt, time, dimTarget, autoSpin, scatterTarget) {
    const step = Math.min(Math.max(dt, 0.004), 0.028);
    if (started) clock = Math.min(10, clock + step);
    const t = Math.max(0, clock);

    if (started && t < 1.45) {
      flash.visible = true;
      const pulse = 0.72 + 0.38 * Math.sin(t * Math.PI * 3), grow = t > 1.25 ? 1 + (t - 1.25) * 9 : 1, s = 1.8 * pulse * grow;
      flash.scale.set(s, s, 1);
      flash.material.opacity = t > 1.35 ? Math.max(0, 1 - (t - 1.35) * 10) : 0.96;
    } else flash.visible = false;

    const burst = 1 - Math.pow(1 - clamp((t - 1.35) / 1.1, 0, 1), 3);
    const cv = clamp((t - 4.4) / 2.2, 0, 1), conv = cv * cv * (3 - 2 * cv);
    const target = t < 6.8 ? 1 - conv : scatterTarget;
    const light = clamp((t - 4.9) / 1.9, 0, 1.15);
    const appear = clamp((t - 5.5) / 1.1, 0, 1);
    scatter = t < 6.8 ? target : lerp(scatter, target, Math.min(1, step * 3.8));
    dim = lerp(dim, dimTarget, Math.min(1, step * 4.5));

    for (const m of [coneMat, ribMat]) {
      m.uniforms.uTime.value = time;
      m.uniforms.uBurstOut.value = burst;
      m.uniforms.uScatter.value = scatter;
      m.uniforms.uDimFactor.value = dim;
    }
    ribMat.uniforms.uLightProgress.value = light;
    snowMat.uniforms.uTime.value = time;
    if (caption) {
      const u = caption.mat.uniforms;
      u.uTime.value = time;
      u.uAppear.value = appear;
      u.uScatter.value = scatter;
      u.uDimFactor.value = dim;
    }

    const solid = Math.max(0, 1 - scatter * 1.45);
    const showBeads = solid > 0.04 && light > 0.02;
    beads.visible = showBeads;
    if (showBeads) {
      for (let i = 0; i < counts.beads; i++) {
        const b = beadInfo[i];
        const grow = clamp((light - b.h) * 6, 0, 1), breathe = 0.88 + 0.2 * Math.sin(time * 2.4 + b.ph);
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.setScalar(Math.max(1e-4, b.s * grow * breathe * solid));
        dummy.updateMatrix();
        beads.setMatrixAt(i, dummy.matrix);
      }
      beads.instanceMatrix.needsUpdate = true;
    }

    const fade = solid * conv * dim;
    groundMat.uniforms.uTime.value = time;
    groundMat.uniforms.uOpacity.value = 0.72 * fade;
    spMat.opacity = 0.54 * fade;
    lineMat.opacity = 0.24 * fade;
    nodeMat.opacity = 0.82 * fade;
    for (const f of flakes) {
      f.mat.uniforms.uTime.value = time;
      f.mat.uniforms.uOpacity.value = fade;
      f.points.rotation.z = f.baseRotZ + Math.sin(time * 0.85 + f.phase) * 0.05;
    }

    // spin: idle drift + a swirl during the intro + user impulse (decays)
    let introSwirl = 0;
    if (clock > 1.35 && clock < 6.8) introSwirl = 0.62 * Math.sin(((clock - 1.35) / 5.45) * Math.PI);
    const base = autoSpin ? 0.17 + introSwirl : 0;
    treeGroup.rotation.y += (base + spin) * step;
    spin *= Math.exp(-2.3 * step);
    if (Math.abs(spin) < 2e-3) spin = 0;

    const starK = clamp((light - 0.72) * 3.6, 0, 1);
    star.position.y = lerp(starY, 4.4, scatter);
    star.rotation.y = time * 0.55;
    halo.rotation.z = time * 0.9;
    star.scale.setScalar(Math.max(1e-4, starK * (1 + Math.sin(time * 2.5) * 0.04)));
  }

  hideBeads();

  return {
    root,
    treeGroup,
    update,
    surfacePoint,
    intro,
    /** Starts (or restarts) the intro: star flash → burst → converge into the tree. */
    play(skip = false) {
      started = true;
      clock = skip ? 7 : -0.2;
      scatter = skip ? 0 : 1;
      if (!skip) hideBeads();
    },
    get started() { return started; },
    get scatter() { return scatter; },
    addSpin(v) { spin = clamp(spin + v, -5.5, 5.5); },
    setSnowOpacity(v) { snowMat.uniforms.uOpacity.value = v; },
    setPixelRatio(pr) {
      for (const m of [coneMat, ribMat, snowMat, caption?.mat, ...flakes.map((f) => f.mat)]) if (m) m.uniforms.uPixelRatio.value = pr;
    },
    dispose() {
      disposed = true;
      for (const d of disposables) d.dispose();
    },
  };
}

/* ================================================================ wand */
/**
 * The magic wand cursor: a star at the pointer with orbiting rings, a sparkle trail, a curved
 * ribbon to the locked item with sparks running along it, a lock reticle and an "open" burst.
 */
export function createWand() {
  const group = new THREE.Group();
  const tex8 = glowTexture(8, true), tex4 = glowTexture(4, true);

  const head = new THREE.Group();
  const headStar = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex8, color: 0xfff8de, transparent: true, opacity: 0.98, blending: ADD, depthWrite: false }));
  headStar.scale.set(0.7, 0.7, 1);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.015, 10, 48), new THREE.MeshBasicMaterial({ color: PALETTE.champagneGold, transparent: true, opacity: 0.85, blending: ADD }));
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.009, 8, 48), new THREE.MeshBasicMaterial({ color: 0xfff1c6, transparent: true, opacity: 0.55, blending: ADD }));
  head.add(headStar, ringA, ringB);
  group.add(head);

  // trail
  const T = 300;
  const tPos = new Float32Array(T * 3), tVel = new Float32Array(T * 3), tLife = new Float32Array(T), tMax = new Float32Array(T).fill(0.65), tCol = new Float32Array(T * 3);
  for (let i = 0; i < T; i++) tPos[i * 3 + 1] = -999;
  let tNext = 0;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  const trail = new THREE.Points(trailGeo, new THREE.PointsMaterial({ size: 0.19, map: tex4, vertexColors: true, transparent: true, opacity: 0.94, blending: ADD, depthWrite: false }));
  trail.frustumCulled = false;
  group.add(trail);

  // ribbon to the target (triangle strip along a quadratic bezier)
  const SEG = 28;
  const bPos = new Float32Array((SEG + 1) * 2 * 3), idx = [];
  for (let i = 0; i < SEG; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  beamGeo.setIndex(idx);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe7a6, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: ADD, depthWrite: false });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.frustumCulled = false;
  group.add(beam);

  // sparks running along the ribbon
  const K = 30;
  const kPos = new Float32Array(K * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(kPos, 3));
  const sparkMat = new THREE.PointsMaterial({ size: 0.4, map: tex8, color: 0xfff9e2, transparent: true, opacity: 0, blending: ADD, depthWrite: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  group.add(sparks);

  // lock reticle
  const reticle = new THREE.Group();
  const retAMat = new THREE.MeshBasicMaterial({ color: 0xffeeb8, transparent: true, opacity: 0, blending: ADD, side: THREE.DoubleSide, depthWrite: false });
  const retBMat = new THREE.MeshBasicMaterial({ color: PALETTE.champagneGold, transparent: true, opacity: 0, blending: ADD, side: THREE.DoubleSide, depthWrite: false });
  const retA = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.62, 48), retAMat);
  const retB = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.84, 4), retBMat);
  reticle.add(retA, retB);
  group.add(reticle);

  // burst
  const B = 280;
  const uPos = new Float32Array(B * 3), uVel = new Float32Array(B * 3), uLife = new Float32Array(B), uCol = new Float32Array(B * 3);
  for (let i = 0; i < B; i++) uPos[i * 3 + 1] = -999;
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.BufferAttribute(uPos, 3));
  burstGeo.setAttribute('color', new THREE.BufferAttribute(uCol, 3));
  const burst = new THREE.Points(burstGeo, new THREE.PointsMaterial({ size: 0.24, map: tex4, vertexColors: true, transparent: true, opacity: 0.98, blending: ADD, depthWrite: false }));
  burst.frustumCulled = false;
  group.add(burst);

  const cur = new THREE.Vector3(0, 0, 6.2), prev = new THREE.Vector3(0, 0, 6.2);
  const ctrl = new THREE.Vector3(), p = new THREE.Vector3(), p2 = new THREE.Vector3(), tan = new THREE.Vector3(), toCam = new THREE.Vector3(), side = new THREE.Vector3();
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
  const cWhite = new THREE.Color(0xfff9e2), cGold = new THREE.Color(PALETTE.champagneGold), cAmber = new THREE.Color(PALETTE.warmAmber), cCyan = new THREE.Color(PALETTE.cyberCyan), cTmp = new THREE.Color();
  let burstAlive = false;

  function emitTrail(at, n) {
    for (let k = 0; k < n; k++) {
      const i = tNext;
      tNext = (tNext + 1) % T;
      tPos[i * 3] = at.x + (Math.random() - 0.5) * 0.1;
      tPos[i * 3 + 1] = at.y + (Math.random() - 0.5) * 0.1;
      tPos[i * 3 + 2] = at.z + (Math.random() - 0.5) * 0.1;
      tVel[i * 3] = (Math.random() - 0.5) * 0.65;
      tVel[i * 3 + 1] = (Math.random() - 0.25) * 0.52;
      tVel[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
      tMax[i] = 0.55 + Math.random() * 0.55;
      tLife[i] = tMax[i];
    }
  }

  return {
    group,
    /** Golden firework where an item was opened. */
    burstAt(at) {
      for (let i = 0; i < B; i++) {
        uPos[i * 3] = at.x + (Math.random() - 0.5) * 0.15;
        uPos[i * 3 + 1] = at.y + (Math.random() - 0.5) * 0.15;
        uPos[i * 3 + 2] = at.z + (Math.random() - 0.5) * 0.15;
        const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), sp = (i < 170 ? 1.5 : 0.7) + Math.random() * 2.5;
        uVel[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
        uVel[i * 3 + 1] = Math.cos(ph) * sp + 0.9;
        uVel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
        uLife[i] = 1.05 + Math.random() * 0.85;
        const cc = Math.random() < 0.12 ? cCyan : Math.random() < 0.5 ? cWhite : cGold;
        uCol[i * 3] = cc.r; uCol[i * 3 + 1] = cc.g; uCol[i * 3 + 2] = cc.b;
      }
      burstGeo.attributes.color.needsUpdate = true;
      burstAlive = true;
    },
    /**
     * @param wandPos world position of the wand (or null = hidden)
     * @param lockPos world position of the locked item (or null)
     * @param camPos camera position (ribbon + reticle face it)
     * @param restPos where the ribbon points while nothing is locked (or null)
     * @param beamK 0…1 ribbon visibility (fades out when wand and target overlap on screen)
     */
    update(dt, time, wandPos, lockPos, camPos, restPos, scattered, beamK = 1) {
      const show = !!wandPos;
      head.visible = show;
      if (show) {
        prev.copy(cur);
        cur.copy(wandPos);
        head.position.copy(cur);
        const s = (0.96 + Math.sin(time * 6.5) * 0.14) * 0.7;
        headStar.scale.set(s, s, 1);
        headStar.material.opacity = lerp(headStar.material.opacity, lockPos ? 0.12 + 0.86 * beamK : 0.98, Math.min(1, dt * 10)); // never hide the polaroid it points at
        ringA.rotation.z = time * 2.2;
        ringA.rotation.x = Math.sin(time * 1.4) * 0.5;
        ringB.rotation.z = -time * 1.5;
        ringB.rotation.y = time * 1.1;
        const speed = cur.distanceTo(prev) / Math.max(dt, 1e-3);
        if (!lockPos || beamK > 0.3 || speed > 1.5) emitTrail(cur, Math.min(8, Math.max(2, Math.floor(speed * 0.7))));
      }
      for (let i = 0; i < T; i++) {
        if (tLife[i] > 0) {
          tLife[i] -= dt;
          const k = Math.max(0, tLife[i] / tMax[i]);
          tPos[i * 3] += tVel[i * 3] * dt;
          tPos[i * 3 + 1] += tVel[i * 3 + 1] * dt - 0.26 * dt;
          tPos[i * 3 + 2] += tVel[i * 3 + 2] * dt;
          cTmp.lerpColors(cAmber, cWhite, k).multiplyScalar(k);
          tCol[i * 3] = cTmp.r; tCol[i * 3 + 1] = cTmp.g; tCol[i * 3 + 2] = cTmp.b;
        } else tPos[i * 3 + 1] = -999;
      }
      trailGeo.attributes.position.needsUpdate = true;
      trailGeo.attributes.color.needsUpdate = true;

      const target = lockPos || restPos;
      const k = Math.min(1, dt * 14);
      if (show && target) {
        const locked = !!lockPos;
        const width = locked ? (scattered ? 0.055 : 0.044) : scattered ? 0.04 : 0.03;
        beamMat.opacity = lerp(beamMat.opacity, (locked ? (scattered ? 0.96 : 0.88) : scattered ? 0.76 : 0.62) * beamK, k);
        sparkMat.opacity = lerp(sparkMat.opacity, (locked ? 1 : scattered ? 0.9 : 0.78) * beamK, k);
        sparkMat.size = scattered ? 0.48 : 0.38;
        retAMat.opacity = lerp(retAMat.opacity, locked ? 0.7 : 0.45 * beamK, Math.min(1, dt * 12));
        retBMat.opacity = lerp(retBMat.opacity, locked ? 0.75 : 0, Math.min(1, dt * 12));
        if (cur.distanceTo(target) > 0.05) {
          ctrl.addVectors(cur, target).multiplyScalar(0.5);
          ctrl.y += (locked ? 0.45 : 0.22) + Math.sin(time * 4.2) * 0.07;
          curve.v0.copy(cur);
          curve.v1.copy(ctrl);
          curve.v2.copy(target);
          for (let i = 0; i <= SEG; i++) {
            const u = i / SEG;
            curve.getPoint(u, p);
            curve.getPoint(Math.min(1, u + 0.02), p2);
            tan.subVectors(p2, p);
            if (tan.lengthSq() < 1e-6) tan.set(0, 0, -1); else tan.normalize();
            toCam.subVectors(camPos, p).normalize();
            side.crossVectors(tan, toCam);
            if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
            side.multiplyScalar(width);
            const o = i * 6;
            bPos[o] = p.x - side.x; bPos[o + 1] = p.y - side.y; bPos[o + 2] = p.z - side.z;
            bPos[o + 3] = p.x + side.x; bPos[o + 4] = p.y + side.y; bPos[o + 5] = p.z + side.z;
          }
          beamGeo.attributes.position.needsUpdate = true;
          beam.visible = true;
          for (let i = 0; i < K; i++) {
            curve.getPoint((time * 0.95 + i / K) % 1, p);
            const j = Math.sin(time * 8 + i * 2.1) * 0.02;
            kPos[i * 3] = p.x + j; kPos[i * 3 + 1] = p.y + j; kPos[i * 3 + 2] = p.z;
          }
          sparkGeo.attributes.position.needsUpdate = true;
        }
        reticle.visible = true;
        reticle.position.copy(target);
        reticle.lookAt(camPos);
        retA.rotation.z = time * 2.2;
        retB.rotation.z = -time * 1.6;
        reticle.scale.setScalar((locked ? 1.08 : 0.62) + Math.sin(time * 5.5) * 0.07);
      } else {
        const f = Math.min(1, dt * 10);
        beamMat.opacity = lerp(beamMat.opacity, 0, f);
        sparkMat.opacity = lerp(sparkMat.opacity, 0, f);
        retAMat.opacity = lerp(retAMat.opacity, 0, f);
        retBMat.opacity = lerp(retBMat.opacity, 0, f);
        if (beamMat.opacity < 0.01) beam.visible = false;
        if (retAMat.opacity < 0.01) reticle.visible = false;
      }

      if (burstAlive) {
        let alive = false;
        for (let i = 0; i < B; i++) {
          if (uLife[i] > 0) {
            alive = true;
            uLife[i] -= dt;
            uPos[i * 3] += uVel[i * 3] * dt;
            uPos[i * 3 + 1] += uVel[i * 3 + 1] * dt;
            uPos[i * 3 + 2] += uVel[i * 3 + 2] * dt;
            uVel[i * 3] *= 0.975;
            uVel[i * 3 + 1] = uVel[i * 3 + 1] * 0.975 - 1.1 * dt;
            uVel[i * 3 + 2] *= 0.975;
          } else uPos[i * 3 + 1] = -999;
        }
        burstGeo.attributes.position.needsUpdate = true;
        burstAlive = alive;
      }
    },
    dispose() {
      tex8.dispose();
      tex4.dispose();
    },
  };
}
