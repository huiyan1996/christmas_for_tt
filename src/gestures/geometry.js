/**
 * Pure geometry helpers for hand-gesture classification.
 * All points are MediaPipe NormalizedLandmarks ({x,y,z} in 0..1 image space),
 * already MIRRORED (x' = 1 - x) so "left/right" match what the user sees.
 *
 * Landmark ids: 0 wrist | 4 thumb tip | 5/9/13/17 MCPs | 8 index tip
 *               12 middle tip | 16 ring tip | 20 pinky tip
 */
export const LM = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_TIP: 20,
};

export const dist2D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });

export function mirrorLandmarks(landmarks) {
  return landmarks.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
}

/** Reference length of the hand (wrist → middle-finger MCP): makes thresholds scale-invariant. */
export function handScale(lm) {
  return Math.max(dist2D(lm[LM.WRIST], lm[LM.MIDDLE_MCP]), 1e-4);
}

/** Palm centre = mean of wrist + 4 MCP joints (stable under finger motion). */
export function palmCenter(lm) {
  const ids = [LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP];
  let x = 0, y = 0;
  for (const i of ids) { x += lm[i].x; y += lm[i].y; }
  return { x: x / ids.length, y: y / ids.length };
}

/** Thumb-tip ↔ index-tip distance normalised by hand size (≈0.1–0.3 pinched, >0.6 open). */
export function pinchRatio(lm) {
  return dist2D(lm[LM.THUMB_TIP], lm[LM.INDEX_TIP]) / handScale(lm);
}

/** A finger is "curled" when its tip is closer to the wrist than its PIP joint is. */
export function isFingerCurled(lm, tip, pip) {
  return dist2D(lm[tip], lm[LM.WRIST]) < dist2D(lm[pip], lm[LM.WRIST]) * 1.05;
}

export function isFist(lm) {
  const curled = [
    isFingerCurled(lm, LM.INDEX_TIP, LM.INDEX_PIP),
    isFingerCurled(lm, LM.MIDDLE_TIP, LM.MIDDLE_PIP),
    isFingerCurled(lm, LM.RING_TIP, LM.RING_PIP),
    isFingerCurled(lm, LM.PINKY_TIP, LM.PINKY_PIP),
  ].filter(Boolean).length;
  return curled >= 3;
}

export function isOpenPalm(lm) {
  const extended = [
    [LM.INDEX_TIP, LM.INDEX_PIP],
    [LM.MIDDLE_TIP, LM.MIDDLE_PIP],
    [LM.RING_TIP, LM.RING_PIP],
    [LM.PINKY_TIP, LM.PINKY_PIP],
  ].filter(([t, p]) => dist2D(lm[t], lm[LM.WRIST]) > dist2D(lm[p], lm[LM.WRIST]) * 1.15).length;
  return extended >= 3;
}
