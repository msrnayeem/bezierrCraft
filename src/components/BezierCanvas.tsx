import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Anchor, LevelDef, Point } from "../types";
import {
  CORRIDOR_RADIUS,
  NODE_CORRIDOR_TOLERANCE,
  VH,
  VW,
  clampToCanvas,
  distanceToPolyline,
  isInsideCanvas,
  isPathInsideCorridor,
  isSegmentInsideCorridor,
  node,
  samplePath,
  snap45
} from "../lib/bezierMath";
import { studioAudio } from "../lib/audio";

interface Props {
  level: LevelDef;
  anchors: Anchor[];
  closed: boolean;
  accuracy: number;
  showHints: boolean;
  showHandles: boolean;
  tutorialPlaying: boolean;
  tutorialRunId: number;
  externalNotice: string | null;
  onTutorialFinish: (completedNaturally: boolean) => void;
  onChange: (nextAnchors: Anchor[], nextClosed: boolean, pushHistory: boolean) => void;
  onRevert: (prevAnchors: Anchor[], prevClosed: boolean) => void;
  onStrokeEnd: (finalAnchors: Anchor[], finalClosed: boolean) => void;
}

interface DragState {
  mode: "new" | "close" | "anchor" | "convertAnchor" | "in" | "out";
  index: number;
  startPt: Point;
  prevPt: Point;
  moved: boolean;
  hadHandles?: boolean;
}

interface TutorialFrame {
  anchors: Anchor[];
  closed: boolean;
  cursor: Point;
  clickRipple: { x: number; y: number; progress: number } | null;
  altActive: boolean;
  opacity: number;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function drawBezierPath(ctx: CanvasRenderingContext2D, anchors: Anchor[], closed: boolean) {
  if (anchors.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(anchors[0].x, anchors[0].y);
  const count = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < count; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    ctx.bezierCurveTo(a.outX, a.outY, b.inX, b.inY, b.x, b.y);
  }
  if (closed) ctx.closePath();
}

function computeTutorialFrame(level: LevelDef, elapsedMs: number): TutorialFrame | null {
  const targets = level.anchors;
  if (targets.length < 2) return null;

  type Step =
    | { kind: "move"; from: Point; to: Point; duration: number; placedCount: number; closed: boolean }
    | { kind: "place"; index: number; duration: number; hasPull: boolean; isCusp: boolean }
    | { kind: "closeMove"; from: Point; to: Point; duration: number }
    | { kind: "closePull"; duration: number; hasIn: boolean }
    | { kind: "hold"; duration: number }
    | { kind: "fade"; duration: number };

  const steps: Step[] = [];
  const startCursor: Point = {
    x: Math.max(40, targets[0].x - 75),
    y: Math.max(40, targets[0].y - 55)
  };

  for (let i = 0; i < targets.length; i++) {
    const a = targets[i];
    const prev = i === 0 ? startCursor : { x: targets[i - 1].outX, y: targets[i - 1].outY };
    steps.push({
      kind: "move",
      from: prev,
      to: { x: a.x, y: a.y },
      duration: i === 0 ? 300 : 340,
      placedCount: i,
      closed: false
    });

    const hasIn = Math.hypot(a.inX - a.x, a.inY - a.y) > 4;
    const hasOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 4;
    const isLastOpen = !level.closed && i === targets.length - 1;
    const hasPull = isLastOpen ? hasIn : hasOut || hasIn;
    const isCusp = a.broken && hasIn && hasOut && i > 0;

    steps.push({
      kind: "place",
      index: i,
      duration: isCusp ? 720 : hasPull ? 520 : 280,
      hasPull,
      isCusp
    });
  }

  if (level.closed) {
    const last = targets[targets.length - 1];
    const first = targets[0];
    const firstHasIn = Math.hypot(first.inX - first.x, first.inY - first.y) > 4;
    steps.push({
      kind: "closeMove",
      from: { x: last.outX, y: last.outY },
      to: { x: first.x, y: first.y },
      duration: 360
    });
    steps.push({
      kind: "closePull",
      duration: firstHasIn ? 480 : 280,
      hasIn: firstHasIn
    });
  }

  steps.push({ kind: "hold", duration: 420 });
  steps.push({ kind: "fade", duration: 300 });

  let cursorTime = elapsedMs;
  let activeStep: Step | null = null;
  let stepT = 0;

  for (const step of steps) {
    if (cursorTime <= step.duration) {
      activeStep = step;
      stepT = step.duration > 0 ? cursorTime / step.duration : 1;
      break;
    }
    cursorTime -= step.duration;
  }

  if (!activeStep) return null;

  const cloneTargets = (count: number) =>
    targets.slice(0, count).map((t, idx) => {
      if (idx === 0 && level.closed) {
        // Before loop closes, anchor 0 doesn't need its closing in-handle pulled yet unless symmetric
        return { ...t };
      }
      return { ...t };
    });

  if (activeStep.kind === "move") {
    const e = easeOutCubic(stepT);
    const placed = cloneTargets(activeStep.placedCount);
    if (placed.length > 0 && level.closed) {
      // Keep anchor 0 clean before close if broken
      if (targets[0].broken) {
        placed[0] = { ...targets[0], inX: targets[0].x, inY: targets[0].y };
      }
    }
    return {
      anchors: placed,
      closed: false,
      cursor: {
        x: lerp(activeStep.from.x, activeStep.to.x, e),
        y: lerp(activeStep.from.y, activeStep.to.y, e)
      },
      clickRipple: null,
      altActive: false,
      opacity: 1
    };
  }

  if (activeStep.kind === "place") {
    const idx = activeStep.index;
    const tAnchor = targets[idx];
    const placed = cloneTargets(idx);
    if (placed.length > 0 && level.closed && targets[0].broken) {
      placed[0] = { ...targets[0], inX: targets[0].x, inY: targets[0].y };
    }

    const rippleProgress = Math.min(1, stepT * 2.4);
    const ripple =
      rippleProgress < 1 ? { x: tAnchor.x, y: tAnchor.y, progress: rippleProgress } : null;

    let currentNode: Anchor = node(tAnchor.x, tAnchor.y);
    let cursor: Point = { x: tAnchor.x, y: tAnchor.y };
    let altActive = false;

    const isLastOpen = !level.closed && idx === targets.length - 1;

    if (activeStep.isCusp) {
      if (stepT < 0.5) {
        const e = easeOutCubic(stepT / 0.5);
        const inX = lerp(tAnchor.x, tAnchor.inX, e);
        const inY = lerp(tAnchor.y, tAnchor.inY, e);
        const symOutX = 2 * tAnchor.x - inX;
        const symOutY = 2 * tAnchor.y - inY;
        currentNode = node(tAnchor.x, tAnchor.y, inX, inY, symOutX, symOutY, false);
        cursor = { x: symOutX, y: symOutY };
      } else {
        altActive = true;
        const e = easeOutCubic((stepT - 0.5) / 0.5);
        const symOutX = 2 * tAnchor.x - tAnchor.inX;
        const symOutY = 2 * tAnchor.y - tAnchor.inY;
        const outX = lerp(symOutX, tAnchor.outX, e);
        const outY = lerp(symOutY, tAnchor.outY, e);
        currentNode = node(tAnchor.x, tAnchor.y, tAnchor.inX, tAnchor.inY, outX, outY, true);
        cursor = { x: outX, y: outY };
      }
    } else if (activeStep.hasPull) {
      const e = easeOutCubic(stepT);
      if (isLastOpen) {
        const inX = lerp(tAnchor.x, tAnchor.inX, e);
        const inY = lerp(tAnchor.y, tAnchor.inY, e);
        const pullX = 2 * tAnchor.x - inX;
        const pullY = 2 * tAnchor.y - inY;
        currentNode = node(tAnchor.x, tAnchor.y, inX, inY, pullX, pullY, tAnchor.broken);
        cursor = { x: pullX, y: pullY };
      } else if (idx === 0 && tAnchor.broken) {
        const outX = lerp(tAnchor.x, tAnchor.outX, e);
        const outY = lerp(tAnchor.y, tAnchor.outY, e);
        currentNode = node(tAnchor.x, tAnchor.y, tAnchor.x, tAnchor.y, outX, outY, true);
        cursor = { x: outX, y: outY };
        altActive = true;
      } else {
        const outX = lerp(tAnchor.x, tAnchor.outX, e);
        const outY = lerp(tAnchor.y, tAnchor.outY, e);
        const inX = lerp(tAnchor.x, tAnchor.inX, e);
        const inY = lerp(tAnchor.y, tAnchor.inY, e);
        currentNode = node(tAnchor.x, tAnchor.y, inX, inY, outX, outY, tAnchor.broken);
        cursor = { x: outX, y: outY };
      }
    }

    placed.push(currentNode);
    return {
      anchors: placed,
      closed: false,
      cursor,
      clickRipple: ripple,
      altActive,
      opacity: 1
    };
  }

  if (activeStep.kind === "closeMove") {
    const e = easeOutCubic(stepT);
    const placed = cloneTargets(targets.length);
    if (targets[0].broken) {
      placed[0] = { ...targets[0], inX: targets[0].x, inY: targets[0].y };
    }
    return {
      anchors: placed,
      closed: false,
      cursor: {
        x: lerp(activeStep.from.x, activeStep.to.x, e),
        y: lerp(activeStep.from.y, activeStep.to.y, e)
      },
      clickRipple: null,
      altActive: false,
      opacity: 1
    };
  }

  if (activeStep.kind === "closePull") {
    const first = targets[0];
    const placed = cloneTargets(targets.length);
    const e = easeOutCubic(stepT);
    if (activeStep.hasIn) {
      const inX = lerp(first.x, first.inX, e);
      const inY = lerp(first.y, first.inY, e);
      placed[0] = { ...first, inX, inY };
    }
    const rippleProgress = Math.min(1, stepT * 2.4);
    return {
      anchors: placed,
      closed: true,
      cursor: activeStep.hasIn
        ? {
            x: 2 * first.x - placed[0].inX,
            y: 2 * first.y - placed[0].inY
          }
        : { x: first.x, y: first.y },
      clickRipple:
        rippleProgress < 1 ? { x: first.x, y: first.y, progress: rippleProgress } : null,
      altActive: false,
      opacity: 1
    };
  }

  const completed = targets.map((t) => ({ ...t }));
  const finalPt = level.closed
    ? { x: targets[0].x, y: targets[0].y }
    : { x: targets[targets.length - 1].x, y: targets[targets.length - 1].y };

  if (activeStep.kind === "hold") {
    return {
      anchors: completed,
      closed: level.closed,
      cursor: finalPt,
      clickRipple: null,
      altActive: false,
      opacity: 1
    };
  }

  return {
    anchors: completed,
    closed: level.closed,
    cursor: finalPt,
    clickRipple: null,
    altActive: false,
    opacity: Math.max(0, 1 - stepT)
  };
}

export function BezierCanvas({
  level,
  anchors,
  closed,
  accuracy,
  showHints,
  showHandles,
  tutorialPlaying,
  tutorialRunId,
  externalNotice,
  onTutorialFinish,
  onChange,
  onRevert,
  onStrokeEnd
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const dragRef = useRef<DragState | null>(null);
  const preStrokeRef = useRef<{ anchors: Anchor[]; closed: boolean } | null>(null);
  const latestStateRef = useRef<{ anchors: Anchor[]; closed: boolean }>({ anchors, closed });
  latestStateRef.current = { anchors, closed };

  const tutorialFrameRef = useRef<TutorialFrame | null>(null);
  const pointerRef = useRef<{ x: number; y: number; inside: boolean }>({
    x: VW / 2,
    y: VH / 2,
    inside: false
  });
  const keysRef = useRef({ shift: false, alt: false, space: false });
  const rejectPulseRef = useRef<{ x: number; y: number; until: number } | null>(null);

  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);
  const [cursorCoords, setCursorCoords] = useState<Point | null>(null);
  const [activeModifiers, setActiveModifiers] = useState({ shift: false, alt: false, space: false });
  const toastTimerRef = useRef<number | null>(null);

  const targetPolyline = useMemo(
    () => samplePath(level.anchors, level.closed, 44),
    [level]
  );

  const isNodeAllowed = useCallback(
    (pt: Point) =>
      isInsideCanvas(pt) && distanceToPolyline(pt, targetPolyline) <= NODE_CORRIDOR_TOLERANCE,
    [targetPolyline]
  );

  const getNextPoint = useCallback(
    (raw: Point, useShift: boolean): Point => {
      if (!useShift || anchors.length === 0) return raw;
      return snap45(anchors[anchors.length - 1], raw);
    },
    [anchors]
  );

  const hitTest = useCallback(
    (pt: Point): { type: "anchor" | "in" | "out"; index: number } | null => {
      if (showHandles) {
        for (let i = anchors.length - 1; i >= 0; i--) {
          const a = anchors[i];
          if (
            Math.hypot(a.outX - a.x, a.outY - a.y) > 2 &&
            Math.hypot(pt.x - a.outX, pt.y - a.outY) <= 10
          ) {
            return { type: "out", index: i };
          }
          if (
            Math.hypot(a.inX - a.x, a.inY - a.y) > 2 &&
            Math.hypot(pt.x - a.inX, pt.y - a.inY) <= 10
          ) {
            return { type: "in", index: i };
          }
        }
      }
      for (let i = anchors.length - 1; i >= 0; i--) {
        const a = anchors[i];
        if (Math.hypot(pt.x - a.x, pt.y - a.y) <= 11) {
          return { type: "anchor", index: i };
        }
      }
      return null;
    },
    [anchors, showHandles]
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    if (!w || !h) return;

    const scale = Math.min(w / VW, h / VH);
    const ox = (w - VW * scale) / 2;
    const oy = (h - VH * scale) / 2;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // Seamless drafting grid extending across the full visible viewport
    const minX = Math.floor(-ox / scale / 80) * 80;
    const maxX = Math.ceil((w - ox) / scale / 80) * 80;
    const minY = Math.floor(-oy / scale / 80) * 80;
    const maxY = Math.ceil((h - oy) / scale / 80) * 80;

    ctx.strokeStyle = "rgba(148, 163, 184, 0.055)";
    ctx.lineWidth = 1;
    for (let x = minX; x <= maxX; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
      ctx.stroke();
    }
    for (let y = minY; y <= maxY; y += 80) {
      ctx.beginPath();
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(148, 163, 184, 0.14)";
    for (let x = minX + 40; x < maxX; x += 40) {
      for (let y = minY + 40; y < maxY; y += 40) {
        ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
      }
    }

    // Target guide corridor (exact allowed drawing zone)
    ctx.save();
    drawBezierPath(ctx, level.anchors, level.closed);
    ctx.strokeStyle = "rgba(99, 102, 241, 0.15)";
    ctx.lineWidth = CORRIDOR_RADIUS * 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    ctx.strokeStyle = "rgba(129, 140, 248, 0.14)";
    ctx.lineWidth = CORRIDOR_RADIUS * 2 + 1.5;
    ctx.stroke();

    ctx.strokeStyle = "rgba(165, 180, 252, 0.72)";
    ctx.lineWidth = 1.75;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.restore();

    // Always render clear circular node markers at each target anchor point
    level.anchors.forEach((a, idx) => {
      const isStart = idx === 0;
      ctx.save();

      // Subtle outer halo ring so every vertex reads unmistakably as a node
      ctx.beginPath();
      ctx.arc(a.x, a.y, isStart ? 9.5 : 8, 0, Math.PI * 2);
      ctx.fillStyle = isStart ? "rgba(16, 185, 129, 0.14)" : "rgba(165, 180, 252, 0.12)";
      ctx.fill();
      ctx.strokeStyle = isStart ? "rgba(52, 211, 153, 0.85)" : "rgba(165, 180, 252, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Inner target node dot
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = isStart ? "#34D399" : "#C7D2FE";
      ctx.fill();

      // When Hints (H) is toggled ON, also reveal step numbers and target handle guides
      if (showHints) {
        const hasIn = Math.hypot(a.inX - a.x, a.inY - a.y) > 4;
        const hasOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 4;
        ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
        ctx.lineWidth = 1.25;
        ctx.setLineDash([3, 3]);
        if (hasIn) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.inX, a.inY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(a.inX, a.inY, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(245, 158, 11, 0.7)";
          ctx.fill();
          ctx.setLineDash([3, 3]);
        }
        if (hasOut) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.outX, a.outY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(a.outX, a.outY, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(245, 158, 11, 0.7)";
          ctx.fill();
        }
        ctx.setLineDash([]);
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillStyle = isStart ? "#6EE7B7" : "#FDE68A";
        ctx.fillText(String(idx + 1), a.x + 12, a.y - 10);
      }

      ctx.restore();
    });

    // One-time Ghost Tutorial Animation overlay
    const tut = tutorialFrameRef.current;
    if (tut && tut.opacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = tut.opacity;

      // Tutorial drawn Bezier curve
      if (tut.anchors.length >= 2) {
        drawBezierPath(ctx, tut.anchors, tut.closed);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
      }

      // Tutorial rubber-band line toward moving cursor
      if (!tut.closed && tut.anchors.length > 0 && !tut.clickRipple) {
        const last = tut.anchors[tut.anchors.length - 1];
        if (Math.hypot(tut.cursor.x - last.x, tut.cursor.y - last.y) > 4) {
          ctx.beginPath();
          ctx.moveTo(last.x, last.y);
          ctx.lineTo(tut.cursor.x, tut.cursor.y);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Tutorial nodes & handles
      tut.anchors.forEach((a, i) => {
        const hasIn = Math.hypot(a.inX - a.x, a.inY - a.y) > 2;
        const hasOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 2;
        ctx.strokeStyle = "rgba(245, 158, 11, 0.85)";
        ctx.lineWidth = 1.4;
        if (hasIn) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.inX, a.inY);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(a.inX, a.inY, 3.8, 0, Math.PI * 2);
          ctx.fillStyle = "#F59E0B";
          ctx.fill();
        }
        if (hasOut) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.outX, a.outY);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(a.outX, a.outY, 3.8, 0, Math.PI * 2);
          ctx.fillStyle = "#F59E0B";
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(a.x, a.y, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? "#10B981" : "#E0F2FE";
        ctx.fill();
        ctx.strokeStyle = "#0C0E12";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      });

      // Expanding click ripple
      if (tut.clickRipple) {
        const r = 6 + tut.clickRipple.progress * 18;
        ctx.beginPath();
        ctx.arc(tut.clickRipple.x, tut.clickRipple.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - tut.clickRipple.progress) * 0.9})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Ghost Pen Nib cursor
      ctx.save();
      ctx.translate(tut.cursor.x, tut.cursor.y);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(13, 8);
      ctx.lineTo(9, 15);
      ctx.lineTo(4, 11);
      ctx.closePath();
      ctx.fillStyle = "#F8FAFC";
      ctx.fill();
      ctx.strokeStyle = "#0C0E12";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (tut.altActive) {
        ctx.fillStyle = "rgba(245, 158, 11, 0.95)";
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText("Alt", 15, 4);
      }
      ctx.restore();

      ctx.restore();
    }

    // Live hover preview (hidden while tutorial plays)
    const pointer = pointerRef.current;
    const atNodeLimit = anchors.length >= level.parNodes;
    if (!tutorialFrameRef.current && !closed && !dragRef.current && pointer.inside) {
      const first = anchors[0];
      const nearFirst =
        anchors.length >= 2 && Math.hypot(pointer.x - first.x, pointer.y - first.y) <= 14;
      const target = nearFirst ? first : getNextPoint(pointer, keysRef.current.shift);
      const hoveringExisting = !nearFirst && hitTest(pointer);

      const canPlaceHere = nearFirst ? true : !atNodeLimit && isNodeAllowed(target);

      let previewSegInside = true;
      if (anchors.length > 0 && !hoveringExisting) {
        const last = anchors[anchors.length - 1];
        const previewEnd = nearFirst ? first : node(target.x, target.y);
        previewSegInside = isSegmentInsideCorridor(last, previewEnd, targetPolyline);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.bezierCurveTo(
          last.outX,
          last.outY,
          nearFirst ? first.inX : target.x,
          nearFirst ? first.inY : target.y,
          target.x,
          target.y
        );
        ctx.strokeStyle = nearFirst
          ? previewSegInside
            ? "rgba(16, 185, 129, 0.85)"
            : "rgba(245, 158, 11, 0.75)"
          : !canPlaceHere
            ? "rgba(244, 63, 94, 0.55)"
            : previewSegInside
              ? "rgba(56, 189, 248, 0.55)"
              : "rgba(245, 158, 11, 0.6)";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.restore();
      }

      if (!nearFirst && !hoveringExisting) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(target.x, target.y, canPlaceHere ? 5 : 6.5, 0, Math.PI * 2);
        if (canPlaceHere) {
          ctx.fillStyle = previewSegInside
            ? "rgba(56, 189, 248, 0.85)"
            : "rgba(245, 158, 11, 0.85)";
          ctx.fill();
        } else {
          ctx.strokeStyle = "#F43F5E";
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(target.x - 3, target.y - 3);
          ctx.lineTo(target.x + 3, target.y + 3);
          ctx.moveTo(target.x + 3, target.y - 3);
          ctx.lineTo(target.x - 3, target.y + 3);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // User crafted Bezier curve — segment-by-segment coloring
    if (anchors.length >= 2) {
      const segCount = closed ? anchors.length : anchors.length - 1;
      ctx.save();
      ctx.lineWidth = 2.75;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i < segCount; i++) {
        const a = anchors[i];
        const b = anchors[(i + 1) % anchors.length];
        const validSeg = isSegmentInsideCorridor(a, b, targetPolyline);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.bezierCurveTo(a.outX, a.outY, b.inX, b.inY, b.x, b.y);
        ctx.strokeStyle = validSeg ? "#38BDF8" : "#F43F5E";
        ctx.stroke();
      }
      ctx.restore();
    }

    // User Bezier handles & circular anchor nodes
    anchors.forEach((a, i) => {
      if (showHandles) {
        const hasIn = Math.hypot(a.inX - a.x, a.inY - a.y) > 2;
        const hasOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 2;
        ctx.strokeStyle = "rgba(245, 158, 11, 0.8)";
        ctx.lineWidth = 1.4;
        if (hasIn) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.inX, a.inY);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(a.inX, a.inY, 4, 0, Math.PI * 2);
          ctx.fillStyle = "#F59E0B";
          ctx.fill();
          ctx.strokeStyle = "#0C0E12";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.strokeStyle = "rgba(245, 158, 11, 0.8)";
          ctx.lineWidth = 1.4;
        }
        if (hasOut) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.outX, a.outY);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(a.outX, a.outY, 4, 0, Math.PI * 2);
          ctx.fillStyle = "#F59E0B";
          ctx.fill();
          ctx.strokeStyle = "#0C0E12";
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      const isFirstCloseTarget =
        !closed &&
        i === 0 &&
        anchors.length >= 2 &&
        pointer.inside &&
        Math.hypot(pointer.x - a.x, pointer.y - a.y) <= 14;

      if (isFirstCloseTarget) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, 12.5, 0, Math.PI * 2);
        ctx.strokeStyle = "#10B981";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Clear circular node ring + filled anchor dot for every user node
      ctx.beginPath();
      ctx.arc(a.x, a.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? "#10B981" : "#F8FAFC";
      ctx.fill();
      ctx.strokeStyle = a.broken ? "#F59E0B" : "#0C0E12";
      ctx.lineWidth = 2;
      ctx.stroke();

      if (a.broken) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, 2, 0, Math.PI * 2);
        ctx.fillStyle = "#0C0E12";
        ctx.fill();
      }

      // Subtle node index number right beside each placed anchor
      ctx.save();
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = i === 0 ? "#6EE7B7" : "#BAE6FD";
      ctx.fillText(String(i + 1), a.x + 9, a.y - 8);
      ctx.restore();
    });

    // Rejection X pulse
    const pulse = rejectPulseRef.current;
    if (pulse && performance.now() < pulse.until) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, 12, 0, Math.PI * 2);
      ctx.strokeStyle = "#F43F5E";
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pulse.x - 4.5, pulse.y - 4.5);
      ctx.lineTo(pulse.x + 4.5, pulse.y + 4.5);
      ctx.moveTo(pulse.x + 4.5, pulse.y - 4.5);
      ctx.lineTo(pulse.x - 4.5, pulse.y + 4.5);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [
    anchors,
    closed,
    getNextPoint,
    hitTest,
    isNodeAllowed,
    level,
    showHandles,
    showHints,
    targetPolyline
  ]);

  const drawRef = useRef(draw);
  drawRef.current = draw;
  const onTutorialFinishRef = useRef(onTutorialFinish);
  onTutorialFinishRef.current = onTutorialFinish;

  // Drive one-time per-level tutorial animation loop without restarting on UI toggles
  useEffect(() => {
    if (!tutorialPlaying) {
      tutorialFrameRef.current = null;
      drawRef.current();
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const frame = computeTutorialFrame(level, now - startTime);
      if (!frame) {
        tutorialFrameRef.current = null;
        drawRef.current();
        onTutorialFinishRef.current(true);
        return;
      }
      tutorialFrameRef.current = frame;
      drawRef.current();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      tutorialFrameRef.current = null;
    };
  }, [tutorialPlaying, tutorialRunId, level]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      draw();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [draw]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        keysRef.current.shift = true;
        setActiveModifiers((m) => (m.shift ? m : { ...m, shift: true }));
        draw();
      }
      if (e.key === "Alt") {
        keysRef.current.alt = true;
        setActiveModifiers((m) => (m.alt ? m : { ...m, alt: true }));
      }
      if (e.code === "Space") {
        keysRef.current.space = true;
        setActiveModifiers((m) => (m.space ? m : { ...m, space: true }));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        keysRef.current.shift = false;
        setActiveModifiers((m) => (!m.shift ? m : { ...m, shift: false }));
        draw();
      }
      if (e.key === "Alt") {
        keysRef.current.alt = false;
        setActiveModifiers((m) => (!m.alt ? m : { ...m, alt: false }));
      }
      if (e.code === "Space") {
        keysRef.current.space = false;
        setActiveModifiers((m) => (!m.space ? m : { ...m, space: false }));
      }
    };
    const onBlur = () => {
      keysRef.current = { shift: false, alt: false, space: false };
      setActiveModifiers({ shift: false, alt: false, space: false });
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [draw]);

  const getCanvasPoint = (e: React.PointerEvent | React.MouseEvent): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const scale = Math.min(rect.width / VW, rect.height / VH);
    const ox = (rect.width - VW * scale) / 2;
    const oy = (rect.height - VH * scale) / 2;
    return {
      x: (e.clientX - rect.left - ox) / scale,
      y: (e.clientY - rect.top - oy) / scale
    };
  };

  const triggerReject = (pt: Point, message: string) => {
    studioAudio.playReject();
    rejectPulseRef.current = { x: pt.x, y: pt.y, until: performance.now() + 420 };
    setCanvasNotice(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setCanvasNotice(null), 1900);
    draw();
    window.setTimeout(draw, 440);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;

    // Immediately stop tutorial animation when the player clicks to begin drawing
    if (tutorialPlaying) {
      tutorialFrameRef.current = null;
      onTutorialFinish(false);
    }

    keysRef.current.shift = e.shiftKey;
    keysRef.current.alt = e.altKey;

    const rawPt = getCanvasPoint(e);
    pointerRef.current = { ...rawPt, inside: isInsideCanvas(rawPt) };
    if (!isInsideCanvas(rawPt)) {
      draw();
      return;
    }

    const preSnapshot = {
      anchors: anchors.map((a) => ({ ...a })),
      closed
    };

    // 1. Clicking first anchor to close open path
    if (!closed && anchors.length >= 2) {
      const first = anchors[0];
      if (Math.hypot(rawPt.x - first.x, rawPt.y - first.y) <= 14) {
        e.currentTarget.setPointerCapture(e.pointerId);
        const hadHandles = Math.hypot(first.outX - first.x, first.outY - first.y) > 2;
        preStrokeRef.current = preSnapshot;
        dragRef.current = {
          mode: "close",
          index: 0,
          startPt: rawPt,
          prevPt: rawPt,
          moved: false,
          hadHandles
        };
        const nextAnchors = anchors.map((a) => ({ ...a }));
        latestStateRef.current = { anchors: nextAnchors, closed: true };
        studioAudio.playClose();
        onChange(nextAnchors, true, true);
        return;
      }
    }

    // 2. Clicking existing anchor or handle
    const hit = hitTest(rawPt);
    if (hit) {
      e.currentTarget.setPointerCapture(e.pointerId);
      preStrokeRef.current = preSnapshot;
      dragRef.current = {
        mode: hit.type === "anchor" && e.altKey ? "convertAnchor" : hit.type,
        index: hit.index,
        startPt: rawPt,
        prevPt: rawPt,
        moved: false
      };
      const nextAnchors = anchors.map((a) => ({ ...a }));
      latestStateRef.current = { anchors: nextAnchors, closed };
      onChange(nextAnchors, closed, true);
      return;
    }

    // Closed paths stay in direct-edit mode
    if (closed) return;

    // 3. Enforce strict level node count limit
    const targetPt = getNextPoint(rawPt, e.shiftKey);
    if (anchors.length >= level.parNodes) {
      const msg = level.closed
        ? `Node limit reached (${level.parNodes}/${level.parNodes}) — click the emerald node to close or undo`
        : `Node limit reached (${level.parNodes}/${level.parNodes}) — edit handles or undo`;
      triggerReject(targetPt, msg);
      return;
    }

    // 4. Anchor itself must be placed inside the guide corridor
    if (!isNodeAllowed(targetPt)) {
      triggerReject(targetPt, "Stay inside the guide corridor to place a node");
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    studioAudio.playPlace();
    preStrokeRef.current = preSnapshot;
    const nextAnchors = [...anchors.map((a) => ({ ...a })), node(targetPt.x, targetPt.y)];
    latestStateRef.current = { anchors: nextAnchors, closed: false };
    dragRef.current = {
      mode: "new",
      index: nextAnchors.length - 1,
      startPt: targetPt,
      prevPt: rawPt,
      moved: false
    };
    onChange(nextAnchors, false, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    keysRef.current.shift = e.shiftKey;
    keysRef.current.alt = e.altKey;
    const rawPt = getCanvasPoint(e);
    const inside = isInsideCanvas(rawPt);
    pointerRef.current = { ...rawPt, inside };
    setCursorCoords(inside ? { x: Math.round(rawPt.x), y: Math.round(rawPt.y) } : null);

    const drag = dragRef.current;
    if (!drag) {
      draw();
      return;
    }

    const current = latestStateRef.current;
    const next = current.anchors.map((a) => ({ ...a }));
    const a = next[drag.index];
    if (!a) return;

    if (Math.hypot(rawPt.x - drag.startPt.x, rawPt.y - drag.startPt.y) > 2.5) {
      drag.moved = true;
    }

    // Illustrator Spacebar reposition while placing (clamped inside guide corridor)
    if (keysRef.current.space && (drag.mode === "new" || drag.mode === "close")) {
      const dx = rawPt.x - drag.prevPt.x;
      const dy = rawPt.y - drag.prevPt.y;
      const candidate = clampToCanvas({ x: a.x + dx, y: a.y + dy });
      if (isNodeAllowed(candidate)) {
        const cdx = candidate.x - a.x;
        const cdy = candidate.y - a.y;
        a.x += cdx;
        a.y += cdy;
        a.inX += cdx;
        a.inY += cdy;
        a.outX += cdx;
        a.outY += cdy;
        latestStateRef.current = { anchors: next, closed: current.closed };
        onChange(next, current.closed, false);
      }
      drag.prevPt = rawPt;
      return;
    }

    if (drag.mode === "new") {
      const h = e.shiftKey ? snap45(a, rawPt) : rawPt;
      a.outX = h.x;
      a.outY = h.y;
      if (!e.altKey && !a.broken) {
        a.inX = 2 * a.x - h.x;
        a.inY = 2 * a.y - h.y;
      } else {
        a.broken = true;
      }
    } else if (drag.mode === "close") {
      // Closing the loop ONLY shapes the closing incoming handle (a.in) and never alters the first path (a.out).
      // Dragging forward along the stroke mirrors a.in cleanly just like Adobe Illustrator.
      const h = e.shiftKey ? snap45(a, rawPt) : rawPt;
      a.inX = 2 * a.x - h.x;
      a.inY = 2 * a.y - h.y;
      const mirrorOutX = 2 * a.x - a.inX;
      const mirrorOutY = 2 * a.y - a.inY;
      if (Math.hypot(a.outX - mirrorOutX, a.outY - mirrorOutY) > 3) {
        a.broken = true;
      }
    } else if (drag.mode === "convertAnchor") {
      const h = e.shiftKey ? snap45(a, rawPt) : rawPt;
      a.broken = false;
      a.outX = h.x;
      a.outY = h.y;
      a.inX = 2 * a.x - h.x;
      a.inY = 2 * a.y - h.y;
    } else if (drag.mode === "anchor") {
      const target = e.shiftKey ? snap45(drag.startPt, rawPt) : rawPt;
      const candidate = clampToCanvas(target);
      if (isNodeAllowed(candidate)) {
        const dx = candidate.x - a.x;
        const dy = candidate.y - a.y;
        a.x = candidate.x;
        a.y = candidate.y;
        a.inX += dx;
        a.inY += dy;
        a.outX += dx;
        a.outY += dy;
      }
    } else if (drag.mode === "out") {
      const h = e.shiftKey ? snap45(a, rawPt) : rawPt;
      a.outX = h.x;
      a.outY = h.y;
      if (!current.closed && drag.index === next.length - 1) {
        // Aiming the trailing outgoing handle prepares the next segment without disturbing the already-drawn incoming segment.
        const mirrorInX = 2 * a.x - a.outX;
        const mirrorInY = 2 * a.y - a.outY;
        if (Math.hypot(a.inX - mirrorInX, a.inY - mirrorInY) > 3) {
          a.broken = true;
        }
      } else {
        if (e.altKey) a.broken = true;
        if (!a.broken && !e.altKey) {
          a.inX = 2 * a.x - h.x;
          a.inY = 2 * a.y - h.y;
        }
      }
    } else if (drag.mode === "in") {
      const h = e.shiftKey ? snap45(a, rawPt) : rawPt;
      a.inX = h.x;
      a.inY = h.y;
      if (drag.index === 0 && current.closed) {
        const mirrorOutX = 2 * a.x - a.inX;
        const mirrorOutY = 2 * a.y - a.inY;
        if (Math.hypot(a.outX - mirrorOutX, a.outY - mirrorOutY) > 3) {
          a.broken = true;
        }
      } else {
        if (e.altKey) a.broken = true;
        if (!a.broken && !e.altKey) {
          a.outX = 2 * a.x - h.x;
          a.outY = 2 * a.y - h.y;
        }
      }
    }

    drag.prevPt = rawPt;
    latestStateRef.current = { anchors: next, closed: current.closed };
    onChange(next, current.closed, false);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const current = latestStateRef.current;
    const finalAnchors = current.anchors.map((a) => ({ ...a }));
    const finalClosed = current.closed;

    if (!drag.moved) {
      const a = finalAnchors[drag.index];
      if (a) {
        if (drag.mode === "convertAnchor") {
          a.inX = a.x;
          a.inY = a.y;
          a.outX = a.x;
          a.outY = a.y;
          a.broken = false;
          latestStateRef.current = { anchors: finalAnchors, closed: finalClosed };
          onChange(finalAnchors, finalClosed, false);
        } else if (
          drag.mode === "anchor" &&
          !finalClosed &&
          drag.index === finalAnchors.length - 1
        ) {
          if (Math.hypot(a.outX - a.x, a.outY - a.y) > 2) {
            a.outX = a.x;
            a.outY = a.y;
            a.broken = true;
            latestStateRef.current = { anchors: finalAnchors, closed: finalClosed };
            onChange(finalAnchors, finalClosed, false);
          }
        }
      }
    }

    const pre = preStrokeRef.current;
    dragRef.current = null;
    preStrokeRef.current = null;

    if (finalAnchors.length >= 2 && !isPathInsideCorridor(finalAnchors, finalClosed, targetPolyline)) {
      const rejectPt = finalAnchors[drag.index] ?? drag.startPt;
      if (pre) {
        latestStateRef.current = pre;
        onRevert(pre.anchors, pre.closed);
      }
      const msg =
        drag.mode === "new" && !drag.moved
          ? "Path went outside the guide corridor — stay along the path or Click + Drag to curve"
          : "Drawing went outside the guide corridor — keep the curve inside the guide";
      triggerReject(rejectPt, msg);
      return;
    }

    onStrokeEnd(finalAnchors, finalClosed);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const hit = hitTest(getCanvasPoint(e));
    if (hit && hit.type === "anchor") {
      const next = anchors.filter((_, i) => i !== hit.index).map((a) => ({ ...a }));
      const nextClosed = next.length < 2 ? false : closed;
      latestStateRef.current = { anchors: next, closed: nextClosed };
      onChange(next, nextClosed, true);
    }
  };

  const noticeText = canvasNotice ?? externalNotice;

  return (
    <div
      ref={wrapRef}
      className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/10 bg-[#0A0C10] select-none touch-none lg:aspect-auto lg:h-full lg:min-h-[260px]"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          pointerRef.current.inside = false;
          setCursorCoords(null);
          if (!dragRef.current) draw();
        }}
        onContextMenu={handleContextMenu}
      />

      {/* In-canvas live Accuracy % and Node Count HUD */}
      <div className="pointer-events-none absolute top-2 left-2.5 flex items-center gap-2.5 font-mono text-[11px] tabular-nums sm:top-3 sm:left-3.5 sm:gap-4 sm:text-xs">
        <div className="flex items-baseline gap-1 sm:gap-1.5">
          <span className="font-sans text-[10px] text-slate-500 sm:text-[11px]">Accuracy</span>
          <span
            className={`font-semibold ${
              accuracy >= 92
                ? "text-emerald-400"
                : accuracy >= 85
                  ? "text-amber-400"
                  : "text-slate-200"
            }`}
          >
            {accuracy.toFixed(1)}%
          </span>
        </div>
        <span className="text-white/15" aria-hidden="true">
          ·
        </span>
        <div className="flex items-baseline gap-1 sm:gap-1.5">
          <span className="font-sans text-[10px] text-slate-500 sm:text-[11px]">Nodes</span>
          <span
            className={`font-semibold ${
              anchors.length > level.parNodes
                ? "text-rose-400"
                : anchors.length === level.parNodes
                  ? "text-amber-400"
                  : "text-emerald-400"
            }`}
          >
            {anchors.length} / {level.parNodes}
          </span>
        </div>
      </div>

      {tutorialPlaying && !noticeText && (
        <div
          role="status"
          className="pointer-events-none absolute top-2 right-2.5 rounded-lg border border-sky-500/35 bg-[#0D1622]/95 px-2.5 py-1 text-[11px] font-medium text-sky-200 shadow-lg backdrop-blur-sm whitespace-nowrap sm:top-3.5 sm:right-3.5 sm:px-3 sm:text-xs"
        >
          Tutorial · Click to draw
        </div>
      )}

      {noticeText && (
        <div
          role="status"
          className="pointer-events-none absolute top-9 left-1/2 max-w-[92%] -translate-x-1/2 rounded-lg border border-rose-500/40 bg-[#1B1015]/95 px-3 py-1.5 text-center text-[11px] font-medium text-rose-200 shadow-lg backdrop-blur-sm sm:top-11 sm:px-3.5 sm:text-xs"
        >
          {noticeText}
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-2.5 font-mono text-[10px] text-slate-500 tabular-nums sm:bottom-3 sm:left-3.5 sm:gap-3 sm:text-[11px]">
        <span>
          {cursorCoords ? `X ${cursorCoords.x}  Y ${cursorCoords.y}` : "800 × 500"}
        </span>
        {activeModifiers.shift && <span className="text-sky-400">Shift · 45° Snap</span>}
        {activeModifiers.alt && <span className="text-amber-400">Alt · Cusp / Convert</span>}
        {activeModifiers.space && <span className="text-emerald-400">Space · Move Node</span>}
      </div>
    </div>
  );
}
