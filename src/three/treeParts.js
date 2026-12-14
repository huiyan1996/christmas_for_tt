/**
 * Building blocks of the "Winter Keepsakes" particle tree.
 *
 * The tree is ~19 units tall (BASE_Y … BASE_Y + HEIGHT). Every moving part has two
 * positions: its home on the tree and a "scatter" position on a wide ring around it.
 * The uMix uniform (0 = tree, 1 = scattered) blends between them along a swirling path
 * (SWIRL_GLSL on the GPU, swirlPoint() on the CPU), lower parts leaving first.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const TAU = Math.PI * 2;
export const BASE_Y = -8.75;
export const HEIGHT = 18.9;
export const CROWN = 8.92;
export const LOOK_Y = 0.85;
export const SWIRL_DELAY = 0.55;
export const BLOOM_LAYER = 1;
export const BACKGROUND = new THREE.Color(0x001711);

export const easeIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp = THREE.MathUtils.clamp;

/** Small deterministic PRNG, so the tree looks the same on every visit. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 4294967296);
}

/** Radius of the foliage at height fraction t ∈ [0,1] and azimuth a (a little wavy, tiered). */
export function crownRadius(t, a) {
  const tier = 0.79 + 0.25 * (1 - ((t * 7 + 0.12 + 0.085 * Math.sin(3 * a + t * 22)) % 1)) ** 0.78;
  const wave = 0.99 + 0.056 * Math.sin(5 * a + t * 18) + 0.024 * Math.sin(11 * a - t * 31);
  const tip = 0.81 + 0.19 * THREE.MathUtils.smoothstep(t, 0, 0.17);
  return (0.07 + CROWN * (1 - t) ** 0.82) * tier * wave * tip;
}

/** Scatter position number i: a loose disc of rings around the tree (golden-ratio sequence). */
export function scatterPoint(i, scale = 1) {
  const r1 = (i * 0.61803398875) % 1, r2 = (i * 0.7548776662) % 1, r3 = (i * 0.3247179572) % 1;
  const inner = (i * 0.5698402909) % 1 < 0.1;
  const radius = (inner ? 4.5 + r2 * 4.8 : Math.min(25.5, 14.2 - Math.log(1 - r1 * 0.985) * 4.3)) * scale;
  const angle = (i % 3) * 2.0943951 + radius * 0.19 + (r2 - 0.5) * 0.9;
  const y = LOOK_Y + (r3 - 0.5) * (0.55 + Math.max(0, radius - 11.5) * 0.085) + Math.sin(angle * 2 + radius * 0.35) * 0.32;
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
}

/**
 * CPU twin of SWIRL_GLSL: where an object sits for scatter amount `mix`.
 * @param {THREE.Vector3} out
 */
export function swirlPoint(out, home, burst, mix, orbitAng, heightNorm, lift = 0.85) {
  if (mix <= 1e-4) return { p: 0, out: out.copy(home) };
  const p = easeIO(clamp(mix * (1 + SWIRL_DELAY) - SWIRL_DELAY * (1 - heightNorm), 0, 1));
  const rr = Math.max(0.5, Math.hypot(burst.x, burst.z));
  const w = orbitAng * clamp(14 / rr, 0.55, 1.7);
  const co = Math.cos(w), so = Math.sin(w);
  const bx = burst.x * co + burst.z * so, bz = -burst.x * so + burst.z * co;
  const x = home.x + (bx - home.x) * p, y = home.y + (burst.y - home.y) * p, z = home.z + (bz - home.z) * p;
  const sw = Math.sin(Math.PI * p), ang = sw * 1.1, c = Math.cos(ang), s = Math.sin(ang);
  out.set(x * c + z * s, y + sw * lift, -x * s + z * c);
  return { p, rr, out };
}

export const SWIRL_GLSL = /* glsl */ `
  float easeIO(float x) {
    return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) * 0.5;
  }
  vec3 swirlPoint(vec3 home, vec3 burst, float mixVal, float orbitAng, float heightNorm) {
    if (mixVal <= 0.0001) return home;
    float d = 0.55 * (1.0 - heightNorm);
    float p = easeIO(clamp(mixVal * 1.55 - d, 0.0, 1.0));
    float rr = max(0.5, length(burst.xz));
    float w = orbitAng * clamp(14.0 / rr, 0.55, 1.7);
    float co = cos(w);
    float so = sin(w);
    vec3 rotBurst = vec3(burst.x * co + burst.z * so, burst.y, -burst.x * so + burst.z * co);
    vec3 mixed = mix(home, rotBurst, p);
    float sw = sin(3.14159265 * p);
    float ang = sw * 1.1;
    float c = cos(ang);
    float sn = sin(ang);
    return vec3(mixed.x * c + mixed.z * sn, mixed.y + sw * 0.85, -mixed.x * sn + mixed.z * c);
  }
`;

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const dotTexture = (rgb) =>
  radialTexture([[0, `rgba(${rgb},.94)`], [0.26, `rgba(${rgb},.76)`], [0.56, `rgba(${rgb},.16)`], [1, `rgba(${rgb},0)`]], 64);

function attrs(geometry, map) {
  for (const [name, [array, size]] of Object.entries(map)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(array, size));
  return geometry;
}

const blocked = (blockers, p) => blockers.some((b) => b.containsPoint(p));

/* ================================================================== foliage */
const PINE = [0x0b3925, 0x1c5c3b, 0x2f8056, 0x48966c, 0x77b190];
const PINE_SCATTER = [0x8bb997, 0x438762, 0x65ad77, 0xf2ca7b, 0xe7ac63, 0xbb5940];

export function createPineMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uMix: { value: 0 }, uTime: { value: 0 }, uPixelRatio: { value: 1 }, uSpread: { value: 1 }, uOrbitAng: { value: 0 }, uDim: { value: 0 }, uFovScale: { value: 1 }, uSize: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 scatterPosition;
      attribute vec3 treeColor;
      attribute vec3 scatterColor;
      attribute float pointSize;
      attribute float phase;
      attribute float heightNorm;
      uniform float uMix, uTime, uPixelRatio, uSpread, uOrbitAng, uDim, uFovScale, uSize;
      varying vec3 vColor;
      varying float vLight;
      ${SWIRL_GLSL}
      void main() {
        float mixAmount = easeIO(clamp(uMix, 0.0, 1.0));
        vec3 outPosition = scatterPosition * vec3(uSpread, 1.0, uSpread);
        vec3 point = swirlPoint(position, outPosition, uMix, uOrbitAng, heightNorm);
        point += vec3(sin(uTime * 0.62 + phase * 31.4), cos(uTime * 0.8 + phase * 39.0), 0.0)
          * (0.12 + 0.78 * sin(mixAmount * 3.14159)) * mixAmount;
        vec4 view = modelViewMatrix * vec4(point, 1.0);
        gl_Position = projectionMatrix * view;
        float twinkle = 0.66 + 0.34 * sin(uTime * (1.25 + phase * 2.5) + phase * 100.0);
        float rr = length(outPosition.xz);
        float rimShrink = 1.0 - 0.32 * clamp((rr - 14.0) / 12.0, 0.0, 1.0) * mixAmount;
        float scale = mix(1.0, 0.90, mixAmount) * rimShrink * uFovScale * uSize;
        gl_PointSize = pointSize * uPixelRatio * scale * clamp(95.0 / -view.z, 0.89, 1.15);
        float starLight = pow(smoothstep(-8.3, 10.5, position.y), 2.0) * (1.0 - 0.40 * smoothstep(0.2, 6.0, length(position.xz)));
        float tipLight = 1.0 - 0.59 * smoothstep(5.2, 10.15, position.y);
        vec3 litPine = treeColor * (1.0 + starLight * 0.48) + vec3(0.115, 0.067, 0.019) * starLight;
        vColor = mix(litPine, scatterColor, mixAmount) * (1.0 - uDim * 0.65);
        vLight = (0.59 + twinkle * 0.22) * mix(tipLight + 0.12 * starLight, 0.56, mixAmount) * (1.0 - uDim * 0.62);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vLight;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vColor, vLight * (1.0 - smoothstep(0.14, 0.48, d)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

/** Needle particles. `blockers` (wish items) carve out room so photos are not covered. */
export function createPineGeometry(count, blockers) {
  const rand = rng(120525);
  const position = [], scatter = [], tree = [], scat = [], size = [], phase = [], hn = [];
  const c = new THREE.Color(), p = new THREE.Vector3();
  const pick = (list) => list[Math.floor(rand() * list.length)];
  let k = 0;
  for (let i = 0; i < count; i++) {
    const t = rand() ** 1.56, a = rand() * TAU, depth = 0.26 + rand() ** 0.52 * 0.73;
    const r = crownRadius(t, a) * depth;
    const droop = 0.37 * (1 - t) ** 1.75 * depth ** 2;
    p.set(Math.cos(a) * r, BASE_Y + t * HEIGHT - droop + (rand() - 0.5) * 0.2 * (1 - t), Math.sin(a) * r);
    const twinkleSize = 1.23 + rand() * 1.06, ph = rand();
    const treeHex = pick(PINE), scatHex = pick(PINE_SCATTER);
    if (blocked(blockers, p)) continue;
    position.push(p.x, p.y, p.z);
    const s = scatterPoint(k++);
    scatter.push(s.x, s.y, s.z);
    c.setHex(treeHex).toArray(tree, tree.length);
    c.setHex(scatHex).toArray(scat, scat.length);
    size.push(twinkleSize);
    phase.push(ph);
    hn.push(clamp((p.y - BASE_Y) / HEIGHT, 0, 1));
  }
  return attrs(new THREE.BufferGeometry(), {
    position: [position, 3], scatterPosition: [scatter, 3], treeColor: [tree, 3], scatterColor: [scat, 3],
    pointSize: [size, 1], phase: [phase, 1], heightNorm: [hn, 1],
  });
}

/* ================================================================== bead lights + garland */
export function createBeadMaterial({ garland = false } = {}) {
  const shimmer = garland
    ? '0.94 + 0.06 * sin(uTime * 1.45 + position.y * 5.5 + position.z)'
    : 'mix(0.94 + 0.06 * sin(uTime * 1.45 + position.y * 5.5 + position.z), 0.35 + 1.15 * pow(0.5 + 0.5 * sin(uTime * (1.2 + phase * 1.4) + phase * 6.283), 2.5), smoothstep(0.05, 0.75, uMix))';
  return new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: 1 }, uFade: { value: 1 }, uTime: { value: 0 }, uMix: { value: 0 }, uOrbitAng: { value: 0 }, uDim: { value: 0 }, uFovScale: { value: 1 }, uSize: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 scatterPosition;
      attribute vec3 beadColor;
      attribute float beadSize;
      attribute float intensity;
      attribute float heightNorm;
      attribute float phase;
      uniform float uPixelRatio, uTime, uMix, uOrbitAng, uDim, uFovScale, uSize;
      varying vec3 vColor;
      ${SWIRL_GLSL}
      void main() {
        vec3 point = swirlPoint(position, scatterPosition, uMix, uOrbitAng, heightNorm);
        vec4 worldPos = modelMatrix * vec4(point, 1.0);
        vec4 view = viewMatrix * worldPos;
        vec3 outward = normalize(mat3(modelMatrix) * vec3(point.x, 0.0, point.z) + vec3(0.0, 0.001, 0.0));
        vec3 toCamera = normalize(cameraPosition - worldPos.xyz);
        float facing = mix(0.5 + 0.5 * dot(outward, toCamera), 1.0, smoothstep(0.15, 0.85, uMix));
        float shimmer = ${shimmer};
        float starLight = pow(smoothstep(-8.3, 10.5, position.y), 2.0);
        vColor = beadColor * intensity * shimmer * mix(0.31, 1.07, facing) * (1.0 + 0.21 * starLight) * (1.0 - uDim * 0.68);
        gl_PointSize = beadSize * uPixelRatio * uFovScale * uSize * clamp(95.0 / -view.z, 0.91, 1.15);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying vec3 vColor;
      void main() {
        float distance = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vColor, uFade * (1.0 - smoothstep(0.18, 0.49, distance)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/** Warm fairy lights scattered through the foliage. */
export function createBeadGeometry(count, blockers) {
  const rand = rng(91423);
  const warm = new THREE.Color(0xffe9b0), amber = new THREE.Color(0xe2a040), cool = new THREE.Color(0xe1f4cf);
  const c = new THREE.Color(), p = new THREE.Vector3();
  const position = [], scatter = [], color = [], size = [], intensity = [], hn = [], phase = [];
  let k = 0;
  for (let i = 0; i < count; i++) {
    const t = rand() ** 1.36 * 0.985, a = rand() * TAU;
    const depth = rand() < 0.64 ? 0.77 + rand() * 0.25 : 0.35 + rand() * 0.43;
    const r = crownRadius(t, a) * depth;
    p.set(Math.cos(a) * r, BASE_Y + t * HEIGHT - 0.35 * (1 - t) ** 2 * depth, Math.sin(a) * r);
    if (blocked(blockers, p)) continue;
    position.push(p.x, p.y, p.z);
    const s = scatterPoint(k++ + 15000);
    scatter.push(s.x, s.y, s.z);
    c.copy(warm).lerp(rand() < 0.41 ? amber : cool, rand()).toArray(color, color.length);
    size.push(1.1 + rand() * 1.26);
    intensity.push(rand() < 0.12 ? 1.2 + rand() * 0.6 : 0.49 + rand() * 0.56);
    hn.push(clamp((p.y - BASE_Y) / HEIGHT, 0, 1));
    phase.push(rand());
  }
  return attrs(new THREE.BufferGeometry(), {
    position: [position, 3], scatterPosition: [scatter, 3], beadColor: [color, 3], beadSize: [size, 1],
    intensity: [intensity, 1], heightNorm: [hn, 1], phase: [phase, 1],
  });
}

/** Six golden spirals wound around the crown (fades out while scattered). */
export function createGarland(material) {
  const gold = new THREE.Color(0xffd18a);
  const position = [], scatter = [], color = [], size = [], intensity = [], hn = [], phase = [];
  let k = 0;
  for (let ring = 0; ring < 6; ring++) {
    const n = 210 - ring * 20;
    for (let i = 0; i < n; i++) {
      const u = i / n, a = u * TAU + ring * 0.48;
      const t = 0.064 + ring * 0.136 + u * 0.037 + 0.005 * Math.sin(a * 2);
      const tip = 0.81 + 0.19 * THREE.MathUtils.smoothstep(t, 0, 0.17);
      const r = (0.07 + CROWN * (1 - t) ** 0.82) * tip * 1.07 + 0.08;
      position.push(Math.cos(a) * r, BASE_Y + t * HEIGHT, Math.sin(a) * r);
      const s = scatterPoint(k + 12000, 0.92);
      scatter.push(s.x, s.y, s.z);
      gold.toArray(color, color.length);
      size.push(1.17 + 0.21 * (0.5 + 0.5 * Math.sin(i * 2.37)));
      intensity.push(0.31 + 0.13 * (0.5 + 0.5 * Math.sin(a * 3 + ring)));
      hn.push(clamp(t, 0, 1));
      phase.push((k % 20) / 20);
      k++;
    }
  }
  const geometry = attrs(new THREE.BufferGeometry(), {
    position: [position, 3], scatterPosition: [scatter, 3], beadColor: [color, 3], beadSize: [size, 1],
    intensity: [intensity, 1], heightNorm: [hn, 1], phase: [phase, 1],
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

/** Thin glowing ring on the ground under the tree. */
export function createGroundRing() {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(4.6, 0.05, 10, 240),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4a228).multiplyScalar(1.95), transparent: true, opacity: 0.97 })
  );
  ring.rotation.x = -Math.PI / 2 + 0.16;
  ring.position.y = BASE_Y - 0.9;
  ring.layers.enable(BLOOM_LAYER);
  return ring;
}

/** Soft background dust (three depth layers). */
export function createDust(lowSpec) {
  const rand = rng(87717);
  const tex = dotTexture('165,176,144');
  const group = new THREE.Group();
  const k = lowSpec ? 0.5 : 1;
  [0.59, 0.83, 1.11].forEach((size, layer) => {
    const pos = [];
    for (let i = 0; i < Math.round([126, 74, 23][layer] * k); i++) pos.push((rand() - 0.5) * 70, (rand() - 0.5) * 44, -14 - rand() * 20);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    group.add(new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size, transparent: true, opacity: 0.56, depthWrite: false, blending: THREE.AdditiveBlending })));
  });
  return group;
}

/** Slowly falling snow (positions updated on the CPU, it's only a few hundred flakes). */
/**
 * Snowfall over the whole view, drawn as a screen-space overlay after the scene (so it is never
 * dimmed by the focus wash and always fills the frame, whatever the telephoto camera sees).
 * Three-ish depth layers: near flakes are larger, faster and shift more as the camera moves.
 */
export function createSnowfall(lowSpec) {
  const rand = rng(90211);
  const n = lowSpec ? 650 : 1700;
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const layer = Math.pow(rand(), 1.8); // mostly small, distant flakes
    seed.set([rand(), rand(), layer, rand()], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uShift: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uPixelRatio, uShift;
      attribute vec4 aSeed;
      varying float vAlpha;
      void main() {
        float layer = aSeed.z;
        float jitter = fract(aSeed.w * 7.31);
        float speed = mix(0.03, 0.15, layer) * (0.8 + 0.4 * jitter);
        float y = 1.1 - mod(aSeed.y * 2.2 + uTime * speed, 2.2);
        float sway = sin(uTime * mix(0.35, 0.9, layer) + aSeed.w * 6.2832) * mix(0.006, 0.035, layer);
        float x = mod(aSeed.x * 2.2 + uShift * mix(0.12, 1.0, layer) + sway + 1.1, 2.2) - 1.1;
        gl_Position = vec4(x, y, 0.0, 1.0);
        gl_PointSize = mix(1.5, 7.0, layer * layer) * (0.75 + 0.5 * fract(aSeed.w * 13.7)) * uPixelRatio;
        vAlpha = mix(0.3, 0.9, layer);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(0.96, 0.97, 1.0, smoothstep(0.5, 0.08, d) * vAlpha * uOpacity);
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(points);
  return { scene, material };
}

export function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xe4eee5, 0x06140e, 0.11));
  const key = new THREE.DirectionalLight(0xffedd8, 1.75);
  key.position.set(-6, 9, 7);
  const rim = new THREE.DirectionalLight(0xa8dfe4, 0.3);
  rim.position.set(7, 3.5, -7);
  for (const l of [key, rim]) {
    l.layers.enable(BLOOM_LAYER);
    scene.add(l);
  }
}

/** Studio-like environment map: a few warm area "softboxes" for the metallic baubles. */
export function createEnvironment(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  const boxes = [
    [-4.8, 5.4, 6.2, 3.2, 4.6, 0xffefd7, 17],
    [4.5, 2.6, -4, 1.15, 4.5, 0xeaf3ff, 15],
    [1.2, 6.7, -0.8, 3.8, 1.7, 0xffd5a1, 12],
    [3.7, 0.1, 6.3, 0.78, 2.5, 0xffffff, 9],
  ];
  for (const [x, y, z, w, h, color, power] of boxes) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.025);
  pmrem.dispose();
  scene.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return target;
}

/* ================================================================== top star */
export function createStar(topY) {
  const tips = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.38 : 0.94;
    return [r * Math.cos(a), r * Math.sin(a), 0];
  });
  const shades = [0xffcb50, 0xf5a419, 0xcb8010].map((h, i) => new THREE.Color(h).multiplyScalar([1.53, 1.12, 0.88][i]));
  const pos = [], col = [];
  for (let i = 0; i < tips.length; i++) {
    const a = tips[i], b = tips[(i + 1) % tips.length];
    pos.push(0, 0, 0.3, ...a, ...b, 0, 0, -0.3, ...b, ...a);
    const side = i % 2 ? shades[1] : shades[2];
    for (const c of [shades[0], side, side, shades[0], side, side]) c.toArray(col, col.length);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.scale(1.5, 1.5, 1.5);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, side: THREE.DoubleSide });
  const star = new THREE.Mesh(g, material);
  const homeY = topY + 0.83;
  star.position.y = homeY;
  star.layers.enable(BLOOM_LAYER);

  const extras = new THREE.Group();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture([[0, 'rgba(255,244,214,0.92)'], [0.16, 'rgba(255,212,140,0.48)'], [0.44, 'rgba(232,165,84,0.12)'], [1, 'rgba(217,119,87,0)']]),
    transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  const pulse = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture([[0, 'rgba(255,220,160,0)'], [0.62, 'rgba(255,220,160,0)'], [0.8, 'rgba(255,232,188,0.52)'], [0.9, 'rgba(255,214,150,0.16)'], [1, 'rgba(255,214,150,0)']]),
    transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  const N = 16, sparkPos = new Float32Array(N * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,235,205,0.55)'], [1, 'rgba(255,235,205,0)']]),
    color: 0xffe4b8, size: 0.42, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  const orbit = Array.from({ length: N }, (_, i) => ({ a: (i / N) * TAU, r: 1.5 + (i % 4) * 0.45, s: (0.45 + (i % 5) * 0.14) * (i % 2 === 0 ? 1 : -1), y: ((i % 7) - 3) * 0.22, w: 0.8 + (i % 3) * 0.35 }));
  extras.add(glow, pulse, sparks);
  extras.position.y = homeY;

  const look = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), from = new THREE.Vector3();
  /** mix = scatter, dim = focus dimming, pulseAmt = bloom pulse, cameraPos to face while scattered */
  function update(mix, dim, pulseAmt, time, cameraPos) {
    const y = THREE.MathUtils.lerp(homeY, LOOK_Y, mix) + Math.sin(time * 1.1) * 0.08 * mix;
    star.position.y = y;
    if (mix > 0.005 && cameraPos) {
      from.set(cameraPos.x, y, cameraPos.z);
      q.setFromRotationMatrix(look.lookAt(from, star.position, up));
      star.quaternion.slerp(q, mix);
    } else star.quaternion.identity();
    star.scale.setScalar((1 + mix * 0.36) * (1 + pulseAmt * 0.22) * (1 - dim * 0.58));
    material.opacity = 1 - dim * 0.45;
    const v = clamp(mix * 1.15 + pulseAmt * 0.9, 0, 1) * (1 - dim * 0.82);
    extras.visible = v > 0.005;
    if (!extras.visible) return;
    extras.position.y = y;
    glow.scale.setScalar(5.8 + mix * 3.8 + pulseAmt * 2.4);
    glow.material.opacity = (0.42 + Math.sin(time * 1.6) * 0.06) * v;
    const f = (time % 4) / 4;
    pulse.scale.setScalar((3.4 + f * 9.5) * (1 + mix * 0.65));
    pulse.material.opacity = (1 - f) * (1 - f) * 0.32 * v;
    for (let i = 0; i < N; i++) {
      const o = orbit[i], a = o.a + time * o.s, r = o.r * (1 + mix * 0.95);
      sparkPos[i * 3] = Math.cos(a) * r;
      sparkPos[i * 3 + 1] = o.y + Math.sin(time * o.w) * 0.28;
      sparkPos[i * 3 + 2] = Math.sin(a) * r * 0.65;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = 0.82 * v;
  }
  return { star, extras, update };
}

/* ================================================================== gifts tucked into the tree */
export function createGifts() {
  const wraps = [0x8d402f, 0x713025, 0x224938, 0x15392d];
  const wrapColors = wraps.map((h) => new THREE.Color(h));
  const wrapMats = wraps.map((h) => new THREE.MeshStandardMaterial({ color: h, roughness: 0.71, metalness: 0, envMapIntensity: 0.25 }));
  const ribbonColor = new THREE.Color(0xe3b54a);
  const ribbon = new THREE.MeshStandardMaterial({ color: 0xe3b54a, roughness: 0.34, metalness: 0.12, envMapIntensity: 0.34 });
  const spec = [
    [-3.68, -2.76, 3.96, 1.36, 0.92, 0.99, 0.31, 0], [3.92, -0.23, 2.85, 1.22, 0.81, 0.88, 0.35, 2],
    [1.85, -6.28, 5.56, 1.44, 0.94, 1.04, 0.38, 0], [-6.94, -7.27, 2.64, 0.85, 0.76, 0.72, -0.37, 1],
    [5.53, -2.94, -0.85, 0.95, 0.67, 0.72, -0.3, 3], [-0.45, -4.52, -5.26, 0.86, 0.77, 0.83, 0.23, 2],
    [-2.36, -0.64, -3.79, 0.75, 0.61, 0.63, 0.53, 1], [1.65, 2.24, -2.88, 0.67, 0.59, 0.56, -0.42, 0],
    [5.61, -6.2, -3.86, 1.06, 0.7, 0.87, 0.54, 2], [-3.03, -6.81, -5.82, 0.88, 0.68, 0.76, -0.28, 3],
    [-4.86, -3.82, -2.38, 0.92, 0.63, 0.72, 0.59, 0],
  ];
  const gifts = spec.map(([x, y, z, w, h, d, yaw, m], i) => {
    const g = new THREE.Group();
    const mat = wrapMats[m];
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w * 1.045, h * 0.15, d * 1.045), mat);
    lid.position.y = h * 0.48;
    const bh = h * 1.067;
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.15, bh, d * 1.045 + 0.014), ribbon);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w * 1.045 + 0.014, bh + 0.004, d * 0.15), ribbon);
    r1.position.y = r2.position.y = h * 0.029;
    const knot = new THREE.Mesh(new THREE.BoxGeometry(w * 0.19, h * 0.09, d * 0.19), ribbon);
    knot.position.y = h * 0.6;
    knot.rotation.y = 0.18;
    g.add(box, lid, r1, r2, knot);
    g.position.set(x, y, z);
    g.rotation.set(0.14, yaw, -0.08);
    const a = ((i + 0.5) / spec.length) * TAU + 0.25, r = 13.6 + (i % 3) * 3.1;
    g.userData = {
      homePos: g.position.clone(), homeQuat: g.quaternion.clone(),
      heightNorm: clamp((y - BASE_Y) / HEIGHT, 0, 1),
      burstPos: new THREE.Vector3(Math.cos(a) * r, LOOK_Y + Math.sin(i * 1.7) * 1.15, Math.sin(a) * r),
      tumbleSpeed: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 4) * 0.08), phase: i * 0.9,
    };
    return g;
  });
  const q = new THREE.Quaternion(), e = new THREE.Euler(), out = new THREE.Vector3();
  function update(mix, orbitAng, dim, time) {
    const k = 1 - dim * 0.72;
    wrapMats.forEach((m, i) => {
      m.color.copy(wrapColors[i]).multiplyScalar(k);
      m.envMapIntensity = 0.25 * (1 - dim * 0.65);
    });
    ribbon.color.copy(ribbonColor).multiplyScalar(k);
    ribbon.envMapIntensity = 0.34 * (1 - dim * 0.65);
    for (const g of gifts) {
      const u = g.userData;
      if (mix <= 1e-4) {
        g.position.copy(u.homePos);
        g.quaternion.copy(u.homeQuat);
        g.scale.setScalar(1);
        continue;
      }
      const { p } = swirlPoint(out, u.homePos, u.burstPos, mix, orbitAng, u.heightNorm);
      g.position.copy(out);
      g.position.y += Math.sin(time * 0.9 + u.phase) * 0.22 * p;
      e.set(0.18 * Math.sin(time * 0.6 + u.phase), time * u.tumbleSpeed + u.phase, 0.14 * Math.cos(time * 0.5 + u.phase));
      q.setFromEuler(e);
      g.quaternion.copy(u.homeQuat).slerp(q, p);
      g.scale.setScalar(1 + 0.16 * p);
    }
  }
  return { gifts, update };
}

/* ================================================================== metallic baubles */
export function createBaubles(parent, instancing) {
  const hexes = [0xcf992b, 0xd6c584, 0x9c551d, 0x9b2127, 0x177452];
  const base = hexes.map((h) => new THREE.Color(h));
  const mats = hexes.map((h, i) => new THREE.MeshStandardMaterial({ color: h, metalness: 0.98, roughness: [0.18, 0.19, 0.21, 0.17, 0.18][i], envMapIntensity: 0.96 }));
  const sphere = new THREE.SphereGeometry(1, 20, 14);
  const capGeo = new THREE.CylinderGeometry(0.26, 0.33, 0.28, 8);

  // fixed design: rows of baubles from bottom to top + a few hand-placed ones
  const rand = rng(51423);
  const seeds = [];
  [21, 22, 24, 23, 23, 23, 23, 22, 21, 15].forEach((count, row) => {
    const start = rand() * TAU;
    for (let i = 0; i < count; i++) {
      const t = 0.053 + row * 0.1 + (rand() - 0.5) * 0.077;
      const a = start + (i + (rand() - 0.5) * 0.92) * (TAU / count);
      const outer = rand() > 0.28;
      const r = crownRadius(t, a) * (outer ? 0.79 + rand() * 0.23 : 0.49 + rand() * 0.29);
      const size = (rand() > 0.84 ? 0.3 + rand() * 0.095 : 0.145 + rand() * 0.115) * (1 - t * 0.31);
      const pick = rand();
      seeds.push({ home: new THREE.Vector3(Math.cos(a) * r, BASE_Y + t * HEIGHT, Math.sin(a) * r), size, roll: (rand() - 0.5) * 0.34, color: [0.48, 0.61, 0.72, 0.86, 1].findIndex((k) => pick < k) });
    }
  });
  for (const [x, y, z, size, color] of [[-0.4, 9.12, 0.54, 0.17, 0], [0.48, 8.52, 0.67, 0.22, 2], [-0.77, 7.59, 1.12, 0.24, 0], [0.96, 7.01, 1.42, 0.23, 4], [-1.72, 3.07, 2.84, 0.4, 1], [0.42, 2.12, 3.74, 0.28, 0], [-4.78, -0.61, 2.79, 0.32, 0], [4.89, -5.69, 4.3, 0.3, 0], [-7.17, -7.4, 2.86, 0.33, 1], [5.61, -7.66, 3.77, 0.29, 3]]) {
    seeds.push({ home: new THREE.Vector3(x, y, z), size, roll: 0, color });
  }
  seeds.forEach((s, i) => (s.burst = scatterPoint(i + 9000)));

  const byColor = mats.map((_, c) => seeds.filter((s) => s.color === c));
  const sets = byColor.map((entries, c) => ({ entries, geometry: sphere, material: mats[c] }));
  sets.push({ entries: seeds, geometry: capGeo, material: mats[0], isCap: true });
  for (const set of sets) {
    if (instancing) {
      set.mesh = new THREE.InstancedMesh(set.geometry, set.material, set.entries.length);
      set.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      set.mesh.layers.enable(BLOOM_LAYER);
      parent.add(set.mesh);
    } else {
      set.meshes = set.entries.map(() => {
        const m = new THREE.Mesh(set.geometry, set.material);
        m.matrixAutoUpdate = false;
        m.layers.enable(BLOOM_LAYER);
        parent.add(m);
        return m;
      });
    }
  }

  /** Push baubles sideways / outwards until they clear every blocker (photos, gifts). */
  const probe = new THREE.Sphere();
  function relayout(blockers) {
    for (const s of seeds) {
      const a0 = Math.atan2(s.home.z, s.home.x), r0 = Math.hypot(s.home.x, s.home.z);
      s.pos = s.pos || new THREE.Vector3();
      probe.radius = s.size * 1.13 + 0.025;
      for (let n = 0; n < 64; n++) {
        const a = a0 + Math.ceil(n / 2) * (n % 2 ? 0.085 : -0.085), r = r0 + Math.floor(n / 16) * 0.2;
        s.pos.set(Math.cos(a) * r, s.home.y, Math.sin(a) * r);
        probe.center.copy(s.pos);
        if (!blockers.some((b) => b.intersectsSphere(probe))) break;
      }
      s.heightNorm = clamp((s.pos.y - BASE_Y) / HEIGHT, 0, 1);
    }
    lastMix = -1;
  }

  const o = new THREE.Object3D(), out = new THREE.Vector3();
  let lastMix = -1, lastAng = 0;
  function update(mix, orbitAng, dim) {
    const k = 1 - dim * 0.72;
    mats.forEach((m, i) => {
      m.color.copy(base[i]).multiplyScalar(k);
      m.envMapIntensity = 0.96 * (1 - dim * 0.65);
    });
    if (mix <= 1e-4 && lastMix <= 1e-4 && lastMix >= 0) return; // resting on the tree: nothing moves
    lastMix = mix;
    lastAng = orbitAng;
    for (const set of sets) {
      set.entries.forEach((s, idx) => {
        let size = s.size, roll = s.roll;
        if (mix <= 1e-4) o.position.copy(s.pos);
        else {
          const { p, rr } = swirlPoint(out, s.pos, s.burst, mix, lastAng, s.heightNorm);
          o.position.copy(out);
          size *= (1 + 0.35 * p) * (1 - 0.42 * clamp((rr - 14) / 11.5, 0, 1) * p);
          roll *= 1 - p;
        }
        o.rotation.set(0, 0, roll);
        o.scale.setScalar(size);
        if (set.isCap) {
          o.position.x -= Math.sin(roll) * size * 0.98;
          o.position.y += Math.cos(roll) * size * 0.98;
        }
        o.updateMatrix();
        if (set.mesh) set.mesh.setMatrixAt(idx, o.matrix);
        else {
          set.meshes[idx].matrix.copy(o.matrix);
          set.meshes[idx].matrixWorldNeedsUpdate = true;
        }
      });
      if (set.mesh) set.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { relayout, update };
}

/* ================================================================== selective bloom */
const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function supportsHalfFloatBloom(renderer) {
  const { capabilities: c, extensions: e } = renderer;
  return c.isWebGL2 ? e.has('EXT_color_buffer_float') || e.has('EXT_color_buffer_half_float') : e.has('EXT_color_buffer_half_float') && e.has('OES_texture_half_float_linear');
}

/**
 * Only objects on BLOOM_LAYER glow. Solid things in front (photos, gifts) are drawn black in
 * the glow pass so lights behind them don't bleed through. Composite = base + blurred glow,
 * tone-mapped, over the background colour (optionally tinted by the focused photo).
 */
export function createBloom(renderer, scene, camera, occluders) {
  const opts = { type: THREE.HalfFloatType };
  const base = new THREE.WebGLRenderTarget(1, 1, opts);
  const glowSrc = base.clone();
  const blurA = new THREE.WebGLRenderTarget(1, 1, { ...opts, depthBuffer: false });
  const blurB = blurA.clone();
  const black = new THREE.MeshBasicMaterial({ color: 0, toneMapped: false });
  const quad = new FullScreenQuad();
  const blur = new THREE.ShaderMaterial({
    uniforms: { uInput: { value: null }, uStep: { value: new THREE.Vector2() }, uThreshold: { value: 0.82 } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D uInput;
      uniform vec2 uStep;
      uniform float uThreshold;
      varying vec2 vUv;
      vec3 sampleLight(vec2 offset) {
        vec3 color = texture2D(uInput, vUv + offset).rgb;
        float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
        return color * smoothstep(uThreshold, uThreshold + 0.18, luminance);
      }
      void main() {
        vec3 color = sampleLight(vec2(0.0)) * 0.227027;
        color += (sampleLight(uStep * 1.384615) + sampleLight(uStep * -1.384615)) * 0.316216;
        color += (sampleLight(uStep * 3.230769) + sampleLight(uStep * -3.230769)) * 0.070270;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
    depthWrite: false, depthTest: false, toneMapped: false,
  });
  const composite = new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: base.texture }, uBloom: { value: blurB.texture }, uBackground: { value: BACKGROUND.clone() },
      uBloomStrength: { value: 0.52 }, uWashColor: { value: BACKGROUND.clone() }, uWashStrength: { value: 0 },
    },
    vertexShader: QUAD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D uBase;
      uniform sampler2D uBloom;
      uniform vec3 uBackground;
      uniform float uBloomStrength;
      uniform vec3 uWashColor;
      uniform float uWashStrength;
      varying vec2 vUv;
      void main() {
        vec4 base = texture2D(uBase, vUv);
        vec3 glow = texture2D(uBloom, vUv).rgb;
        gl_FragColor = vec4(base.rgb + glow * uBloomStrength, 1.0);
        #include <tonemapping_fragment>
        vec3 bg = mix(uBackground, uWashColor, uWashStrength * (0.35 + 0.65 * (1.0 - vUv.y)));
        gl_FragColor.rgb += bg * (1.0 - base.a);
        #include <colorspace_fragment>
      }
    `,
    depthWrite: false, depthTest: false,
  });

  function pass(input, output, sx, sy, threshold) {
    blur.uniforms.uInput.value = input.texture;
    blur.uniforms.uStep.value.set(sx, sy);
    blur.uniforms.uThreshold.value = threshold;
    quad.material = blur;
    renderer.setRenderTarget(output);
    quad.render(renderer);
  }

  const swapped = [];
  return {
    setSize(w, h) {
      base.setSize(w, h);
      glowSrc.setSize(w, h);
      blurA.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
      blurB.setSize(blurA.width, blurA.height);
    },
    setStrength(v) {
      composite.uniforms.uBloomStrength.value = v;
    },
    setWash(color, strength) {
      if (color) composite.uniforms.uWashColor.value.copy(color);
      composite.uniforms.uWashStrength.value = strength;
    },
    render() {
      renderer.setRenderTarget(base);
      renderer.render(scene, camera);
      const mask = camera.layers.mask;
      camera.layers.set(BLOOM_LAYER);
      for (const o of occluders()) {
        if (o.userData.inFocus) continue;
        swapped.push(o, o.material);
        o.material = black;
      }
      try {
        renderer.setRenderTarget(glowSrc);
        renderer.render(scene, camera);
      } finally {
        camera.layers.mask = mask;
        for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
        swapped.length = 0;
      }
      pass(glowSrc, blurA, 2 / base.width, 0, 0.82);
      pass(blurA, blurB, 0, 2 / base.height, -1);
      quad.material = composite;
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    dispose() {
      [base, glowSrc, blurA, blurB].forEach((t) => t.dispose());
      [black, blur, composite].forEach((m) => m.dispose());
      quad.dispose();
    },
  };
}
