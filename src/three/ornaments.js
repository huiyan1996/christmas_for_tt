/**
 * Ornament factory — one shared geometry + material set per ornament type,
 * so hundreds of wishes cost only a handful of GPU buffers.
 * Every ornament is modelled ~0.8 units tall with its hanging point at local y = +0.5.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { ORNAMENT_COLORS } from '../constants.js';

export { ORNAMENT_TYPES, ORNAMENT_COLORS } from '../constants.js';

function starShape(outer, inner, points = 5) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y);
  }
  return shape;
}

export function createStarGeometry(outer = 0.4, inner = 0.17, depth = 0.1) {
  const g = new THREE.ExtrudeGeometry(starShape(outer, inner), {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.6,
    bevelSize: outer * 0.06,
    bevelSegments: 2,
  });
  g.center();
  return g;
}

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff6f6';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#e0142c';
  for (let i = -64; i < 128; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i, 0); ctx.lineTo(i + 11, 0); ctx.lineTo(i + 11 + 32, 64); ctx.lineTo(i + 32, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGlowTexture(inner = 'rgba(255,240,200,1)', mid = 'rgba(255,200,80,0.35)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.25, mid);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class OrnamentFactory {
  constructor() {
    this.parts = {};      // type -> [{ geometry, material }]
    this.disposables = [];
    this._build();
  }

  _track(...items) {
    this.disposables.push(...items);
    return items[0];
  }

  _build() {
    const T = this._track.bind(this);
    const gold = T(new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 1, roughness: 0.22, emissive: 0x6b4500, emissiveIntensity: 0.6 }));
    const capMat = T(new THREE.MeshStandardMaterial({ color: 0xe8c25a, metalness: 1, roughness: 0.3 }));

    /* ---------- gold bell (lathe profile) */
    const bellProfile = [
      [0.0, 0.36], [0.07, 0.355], [0.13, 0.32], [0.17, 0.25], [0.19, 0.12], [0.215, 0.0],
      [0.26, -0.14], [0.33, -0.25], [0.37, -0.3], [0.36, -0.33], [0.3, -0.32], [0.0, -0.3],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const bell = T(new THREE.LatheGeometry(bellProfile, 32));
    const clapper = T(new THREE.SphereGeometry(0.075, 16, 12).translate(0, -0.36, 0));
    const bellLoop = T(new THREE.TorusGeometry(0.06, 0.018, 8, 20).translate(0, 0.42, 0));
    const bowMat = T(new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.5, emissive: 0x400008 }));
    const bow = T(mergeGeometries([
      new THREE.TorusGeometry(0.07, 0.025, 8, 16).scale(1.3, 0.8, 1).translate(-0.09, 0.33, 0.05),
      new THREE.TorusGeometry(0.07, 0.025, 8, 16).scale(1.3, 0.8, 1).translate(0.09, 0.33, 0.05),
    ]));
    this.parts.gold_bell = [
      { geometry: bell, material: gold },
      { geometry: clapper, material: gold },
      { geometry: bellLoop, material: capMat },
      { geometry: bow, material: bowMat },
    ];

    /* ---------- red ball with metal cap */
    const ball = T(new THREE.SphereGeometry(0.34, 32, 24).translate(0, -0.06, 0));
    const redMat = T(new THREE.MeshPhysicalMaterial({ color: 0xd8102a, metalness: 0.35, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0x3a0006, emissiveIntensity: 0.8 }));
    const cap = T(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 16).translate(0, 0.32, 0));
    const loop = T(new THREE.TorusGeometry(0.045, 0.014, 8, 16).translate(0, 0.4, 0));
    const ballBand = T(new THREE.TorusGeometry(0.335, 0.018, 8, 48).rotateX(Math.PI / 2).translate(0, -0.06, 0));
    this.parts.red_ball = [
      { geometry: ball, material: redMat },
      { geometry: cap, material: capMat },
      { geometry: loop, material: capMat },
      { geometry: ballBand, material: gold },
    ];

    /* ---------- glowing star (very emissive → blooms) */
    const star = T(createStarGeometry(0.4, 0.17, 0.08));
    const starMat = T(new THREE.MeshStandardMaterial({ color: 0xfff3a0, emissive: 0xffd84a, emissiveIntensity: 2.6, metalness: 0.3, roughness: 0.4 }));
    this.parts.glowing_star = [
      { geometry: star, material: starMat },
      { geometry: T(new THREE.TorusGeometry(0.04, 0.012, 8, 16).translate(0, 0.45, 0)), material: capMat },
    ];

    /* ---------- gingerbread man (extruded silhouette + icing) */
    const body = new THREE.Shape();
    body.moveTo(-0.08, 0.13);
    body.lineTo(-0.26, 0.11);
    body.quadraticCurveTo(-0.37, 0.06, -0.27, -0.01);
    body.lineTo(-0.13, -0.02);
    body.lineTo(-0.15, -0.17);
    body.lineTo(-0.25, -0.33);
    body.quadraticCurveTo(-0.21, -0.43, -0.12, -0.36);
    body.lineTo(0, -0.21);
    body.lineTo(0.12, -0.36);
    body.quadraticCurveTo(0.21, -0.43, 0.25, -0.33);
    body.lineTo(0.15, -0.17);
    body.lineTo(0.13, -0.02);
    body.lineTo(0.27, -0.01);
    body.quadraticCurveTo(0.37, 0.06, 0.26, 0.11);
    body.lineTo(0.08, 0.13);
    body.closePath();
    const head = new THREE.Shape();
    head.absarc(0, 0.24, 0.14, 0, Math.PI * 2, false);
    const ginger = T(new THREE.ExtrudeGeometry([body, head], { depth: 0.07, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -0.035));
    const gingerMat = T(new THREE.MeshStandardMaterial({ color: 0xb8692e, roughness: 0.75, emissive: 0x3a1a05, emissiveIntensity: 0.6 }));
    const icingParts = [
      [-0.05, 0.27], [0.05, 0.27],                 // eyes
      [0, 0.06], [0, -0.03], [0, -0.12],           // buttons
    ].map(([x, y]) => new THREE.SphereGeometry(0.026, 10, 8).translate(x, y, 0.07));
    const smile = new THREE.TorusGeometry(0.05, 0.012, 6, 16, Math.PI).rotateZ(Math.PI).translate(0, 0.21, 0.065);
    const cuffs = [-0.27, 0.27].map((x) => new THREE.BoxGeometry(0.02, 0.1, 0.02).translate(x, 0.05, 0.065));
    const icing = T(mergeGeometries([...icingParts, smile, ...cuffs]));
    const icingMat = T(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5 }));
    this.parts.gingerbread = [
      { geometry: ginger, material: gingerMat },
      { geometry: icing, material: icingMat },
    ];

    /* ---------- candy cane (tube along a hook curve, striped texture) */
    const caneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, -0.42, 0), new THREE.Vector3(0.06, -0.1, 0), new THREE.Vector3(0.06, 0.16, 0),
      new THREE.Vector3(0.03, 0.3, 0), new THREE.Vector3(-0.06, 0.37, 0), new THREE.Vector3(-0.15, 0.32, 0),
      new THREE.Vector3(-0.18, 0.2, 0),
    ]);
    const cane = T(new THREE.TubeGeometry(caneCurve, 64, 0.05, 12, false));
    const caneTex = T(stripeTexture());
    const caneMat = T(new THREE.MeshStandardMaterial({ map: caneTex, roughness: 0.3, metalness: 0.05, emissive: 0x330005, emissiveIntensity: 0.5 }));
    this.parts.candy_cane = [{ geometry: cane, material: caneMat }];

    /* ---------- snowflake (6 merged arms with branches, icy glow) */
    const arms = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const arm = new THREE.BoxGeometry(0.035, 0.36, 0.03).translate(0, 0.18, 0);
      const b1 = new THREE.BoxGeometry(0.025, 0.12, 0.025).translate(0, 0.06, 0).rotateZ(0.8).translate(0, 0.2, 0);
      const b2 = new THREE.BoxGeometry(0.025, 0.12, 0.025).translate(0, 0.06, 0).rotateZ(-0.8).translate(0, 0.2, 0);
      const tip = new THREE.OctahedronGeometry(0.04).translate(0, 0.37, 0);
      for (const g of [arm, b1, b2, tip]) { g.rotateZ(a); arms.push(g); }
    }
    arms.push(new THREE.CylinderGeometry(0.07, 0.07, 0.035, 6).rotateX(Math.PI / 2));
    const flake = T(mergeGeometries(arms.map((g) => (g.index ? g.toNonIndexed() : g))));
    const flakeMat = T(new THREE.MeshStandardMaterial({ color: 0xd8f4ff, emissive: 0x4fc3ff, emissiveIntensity: 1.6, metalness: 0.2, roughness: 0.25 }));
    this.parts.snowflake = [{ geometry: flake, material: flakeMat }];

    /* ---------- shared bits */
    this.stringGeometry = T(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.42, 0), new THREE.Vector3(0, 0.95, 0)]));
    this.stringMaterial = T(new THREE.LineBasicMaterial({ color: 0xf5d27a, transparent: true, opacity: 0.6 }));
    this.hitGeometry = T(new THREE.SphereGeometry(0.55, 8, 6));
    this.hitMaterial = T(new THREE.MeshBasicMaterial({ visible: false }));
    this.haloTexture = T(createGlowTexture('rgba(255,255,255,1)', 'rgba(255,220,140,0.45)'));
  }

  /**
   * @returns {THREE.Group} group with userData.visual / userData.hit / userData.halo
   */
  build(type) {
    const parts = this.parts[type] || this.parts.red_ball;
    const group = new THREE.Group();
    const visual = new THREE.Group();
    for (const { geometry, material } of parts) visual.add(new THREE.Mesh(geometry, material));
    group.add(visual);

    const string = new THREE.Line(this.stringGeometry, this.stringMaterial);
    group.add(string);

    const hit = new THREE.Mesh(this.hitGeometry, this.hitMaterial);
    group.add(hit);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.haloTexture,
        color: new THREE.Color(ORNAMENT_COLORS[type] || '#ffffff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.setScalar(1.8);
    halo.visible = false;
    group.add(halo);

    group.userData = { visual, hit, halo, type };
    return group;
  }

  /** Per-ornament materials (halo sprite) must be released individually. */
  releaseOrnament(group) {
    group.userData.halo?.material.dispose();
  }

  dispose() {
    for (const d of this.disposables) d.dispose?.();
    this.disposables = [];
  }
}
