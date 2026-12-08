import type { Anchor, Point } from "../types";

export const VW = 800;
export const VH = 500;
export const PAD = 6;
export const CORRIDOR_RADIUS = 14;
export const PASS_ACCURACY = 85.0;
const K = 0.5522847498;

export function node(
  x: number,
  y: number,
  inX = x,
  inY = y,
  outX = x,
  outY = y,
  broken = false
): Anchor {
  return { x, y, inX, inY, outX, outY, broken };
}

export function mirrorNode(x: number, y: number, outX: number, outY: number): Anchor {
  return node(x, y, 2 * x - outX, 2 * y - outY, outX, outY, false);
}

export function circleAnchors(cx: number, cy: number, r: number): Anchor[] {
  const d = r * K;
  return [
    node(cx, cy - r, cx - d, cy - r, cx + d, cy - r),
    node(cx + r, cy, cx + r, cy - d, cx + r, cy + d),
    node(cx, cy + r, cx + d, cy + r, cx - d, cy + r),
    node(cx - r, cy, cx - r, cy + d, cx - r, cy - d)
  ];
}

export function isInsideCanvas(pt: Point): boolean {
  return pt.x >= 0 && pt.x <= VW && pt.y >= 0 && pt.y <= VH;
}

export function clampToCanvas(pt: Point): Point {
  return {
    x: Math.max(PAD, Math.min(VW - PAD, pt.x)),
    y: Math.max(PAD, Math.min(VH - PAD, pt.y))
  };
}

export function snap45(origin: Point, target: Point): Point {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return { ...target };
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return {
    x: origin.x + Math.cos(angle) * len,
    y: origin.y + Math.sin(angle) * len
  };
}

export function anchorsToSvgPath(anchors: Anchor[], closed: boolean): string {
  if (anchors.length < 2) return "";
  const parts: string[] = [`M ${anchors[0].x} ${anchors[0].y}`];
  const count = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < count; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    parts.push(`C ${a.outX} ${a.outY}, ${b.inX} ${b.inY}, ${b.x} ${b.y}`);
  }
  if (closed) parts.push("Z");
  return parts.join(" ");
}

export function cubicPoint(p0: Point, c1: Point, c2: Point, p1: Point, t: number): Point {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = 3 * mt2 * t;
  const c = 3 * mt * t2;
  const d = t2 * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p1.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p1.y
  };
}

export function samplePath(anchors: Anchor[], closed: boolean, stepsPerSeg = 28): Point[] {
  if (anchors.length < 2) return [];
  const pts: Point[] = [];
  const segCount = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    const startS = i === 0 ? 0 : 1;
    for (let s = startS; s <= stepsPerSeg; s++) {
      pts.push(
        cubicPoint(
          { x: a.x, y: a.y },
          { x: a.outX, y: a.outY },
          { x: b.inX, y: b.inY },
          { x: b.x, y: b.y },
          s / stepsPerSeg
        )
      );
    }
  }
  return pts;
}

export function pointToSegmentDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distanceToPolyline(pt: Point, polyline: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < polyline.length; i++) {
    const d = pointToSegmentDist(pt, polyline[i - 1], polyline[i]);
    if (d < best) best = d;
  }
  return best;
}

function resamplePolyline(pts: Point[], count = 160): Point[] {
  if (pts.length < 2) return [];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const total = cum[cum.length - 1];
  if (total < 1e-3) return [pts[0]];
  const out: Point[] = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * total;
    while (j < cum.length - 2 && cum[j + 1] < target) j++;
    const span = cum[j + 1] - cum[j] || 1;
    const t = (target - cum[j]) / span;
    out.push({
      x: pts[j].x + (pts[j + 1].x - pts[j].x) * t,
      y: pts[j].y + (pts[j + 1].y - pts[j].y) * t
    });
  }
  return out;
}

function computeBidirectionalScore(a: Point[], b: Point[]): number {
  if (!a.length || !b.length) return 0;
  let sumA = 0;
  let maxA = 0;
  for (let i = 0; i < a.length; i++) {
    let best = Infinity;
    for (let j = 0; j < b.length; j++) {
      const d = Math.hypot(a[i].x - b[j].x, a[i].y - b[j].y);
      if (d < best) best = d;
    }
    sumA += best;
    if (best > maxA) maxA = best;
  }
  let sumB = 0;
  let maxB = 0;
  for (let j = 0; j < b.length; j++) {
    let best = Infinity;
    for (let i = 0; i < a.length; i++) {
      const d = Math.hypot(b[j].x - a[i].x, b[j].y - a[i].y);
      if (d < best) best = d;
    }
    sumB += best;
    if (best > maxB) maxB = best;
  }
  const meanErr = (sumA / a.length + sumB / b.length) / 2;
  const maxErr = Math.max(maxA, maxB);
  const adjusted = Math.max(0, meanErr - 1.2) * 1.45 + Math.max(0, maxErr - 8) * 0.28;
  return Math.max(0, Math.min(100, 100 * Math.exp(-adjusted / 28)));
}

export const NODE_CORRIDOR_TOLERANCE = CORRIDOR_RADIUS - 2;
export const CURVE_CORRIDOR_TOLERANCE = CORRIDOR_RADIUS - 2;

export function isSegmentInsideCorridor(
  a: Anchor,
  b: Anchor,
  targetPolyline: Point[],
  maxRadius = CURVE_CORRIDOR_TOLERANCE,
  samples = 48
): boolean {
  if (targetPolyline.length < 2) return true;
  const p0 = { x: a.x, y: a.y };
  const c1 = { x: a.outX, y: a.outY };
  const c2 = { x: b.inX, y: b.inY };
  const p1 = { x: b.x, y: b.y };
  for (let s = 0; s <= samples; s++) {
    const pt = cubicPoint(p0, c1, c2, p1, s / samples);
    if (!isInsideCanvas(pt) || distanceToPolyline(pt, targetPolyline) > maxRadius) {
      return false;
    }
  }
  return true;
}

export function isPathInsideCorridor(
  anchors: Anchor[],
  closed: boolean,
  targetPolyline: Point[],
  maxRadius = CURVE_CORRIDOR_TOLERANCE
): boolean {
  if (anchors.length === 0) return true;
  for (const a of anchors) {
    if (!isInsideCanvas(a) || distanceToPolyline(a, targetPolyline) > maxRadius) {
      return false;
    }
  }
  if (anchors.length < 2) return true;
  const segCount = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    if (!isSegmentInsideCorridor(a, b, targetPolyline, maxRadius)) {
      return false;
    }
  }
  return true;
}

export function evaluatePathMatch(
  userAnchors: Anchor[],
  userClosed: boolean,
  targetAnchors: Anchor[],
  targetClosed: boolean
): { accuracy: number; ready: boolean } {
  if (userAnchors.length < 2) return { accuracy: 0, ready: false };
  if (targetClosed && !userClosed) {
    const uPts = resamplePolyline(samplePath(userAnchors, false, 24), 140);
    const tPts = resamplePolyline(samplePath(targetAnchors, true, 24), 140);
    return { accuracy: computeBidirectionalScore(uPts, tPts) * 0.72, ready: false };
  }
  if (!targetClosed && userClosed) return { accuracy: 0, ready: false };
  const uPts = resamplePolyline(samplePath(userAnchors, userClosed, 28), 160);
  const tPts = resamplePolyline(samplePath(targetAnchors, targetClosed, 28), 160);
  return { accuracy: computeBidirectionalScore(uPts, tPts), ready: true };
}

export function calculateLevelScore(
  accuracy: number,
  usedNodes: number,
  parNodes: number
): { score: number; stars: number } {
  if (usedNodes > parNodes || accuracy < PASS_ACCURACY) {
    return { score: 0, stars: 0 };
  }
  const base = Math.round(accuracy * 10);
  const parBonus = 300;
  const score = base + parBonus;
  let stars = 1;
  if (accuracy >= 96.5) stars = 3;
  else if (accuracy >= 91.5) stars = 2;
  return { score, stars };
}
