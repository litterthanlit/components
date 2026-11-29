"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { play } from "@/lib/sound";
import { Knob } from "@/registry/components/knob";

/* ───────────────────────────────────────────────────────────────────────────
 * Perspective Chamber & Morphable Ellipsoid Orb Engine
 *
 * Three spatial playgrounds sharing one live 3D projection model:
 *   1. Box  — looking inside a gridded 1-point/2-point perspective room with
 *             a draggable yellow focal back wall; letters lie directly on the
 *             real 3D receding walls (Right, Floor, Left, Ceiling, or Tunnel).
 *   2. Wrap — one seamless stream entering huge on the Left wall, folding 90°
 *             across the tiny yellow focal Back wall, and expanding huge back
 *             out the Right wall.
 *   3. Orb  — a gridded wireframe sphere that morphs continuously into an
 *             eclipse / ellipsoid / tall ovoid / disk; letters curve directly
 *             onto the surface via per-glyph orthonormal tangent matrix3d,
 *             in either Outside (convex) or Inside (concave dome) view.
 * ─────────────────────────────────────────────────────────────────────────── */

export type SpaceMode = "box" | "wrap" | "orb";
export type WallFace = "right" | "floor" | "left" | "ceiling" | "tunnel";
export type OrbView = "outside" | "inside";
export type StudioTheme = "blueprint" | "obsidian" | "slate";

export interface PlaygroundState {
  text: string;
  space: SpaceMode;
  wall: WallFace;
  orbView: OrbView;
  theme: StudioTheme;
  /** Yellow focal point / perspective-origin (0.14..0.86) */
  focusX: number;
  focusY: number;
  /** Room depth multiplier (0.45..2.8) */
  depth: number;
  /** Camera focal length multiplier — lower = wider dramatic lens (0.48..2.4) */
  lens: number;
  /** Chamber pan / orb yaw (degrees) */
  pan: number;
  /** Chamber tilt / orb pitch (degrees) */
  tilt: number;
  /** Ellipsoid horizontal morph (0.45..1.85) */
  ellipseX: number;
  /** Ellipsoid vertical morph (0.35..1.45) */
  ellipseY: number;
  /** Scroll speed (-2..3, 0 = frozen) */
  speed: number;
  /** Letter scale (0.55..1.65) */
  size: number;
  /** Letter spacing in em (-0.04..0.28) */
  track: number;
  /** Parallel text rows / latitude bands (1..3) */
  bands: number;
  /** Depth fog intensity (0..1) */
  fog: number;
  /** Guideline divisions (2..8) */
  gridDivs: number;
  /** Show perspective wall / meridian guidelines */
  showGrid: boolean;
  /** Highlight yellow focal back wall / horizon ring */
  showFocus: boolean;
  /** Playback state */
  playing: boolean;
}

export const INITIAL_STATE: PlaygroundState = {
  text: "WE ARE OUTSIDE RIGHT NOW",
  space: "box",
  wall: "right",
  orbView: "outside",
  theme: "blueprint",
  focusX: 0.35,
  focusY: 0.48,
  depth: 1.35,
  lens: 0.88,
  pan: 0,
  tilt: 0,
  ellipseX: 1.38,
  ellipseY: 0.78,
  speed: 0.85,
  size: 1.0,
  track: 0.04,
  bands: 1,
  fog: 0.52,
  gridDivs: 4,
  showGrid: true,
  showFocus: true,
  playing: true,
};

interface ThemeTokens {
  label: string;
  stageBg: string;
  wallFloor: string;
  wallCeiling: string;
  wallSide: string;
  frameStroke: string;
  gridStroke: string;
  gridBackStroke: string;
  focusStroke: string;
  focusFill: string;
  focusGlow: string;
  textInk: string;
  bandWash: string;
  fogRgb: string;
  uiBg: string;
  uiBorder: string;
  uiInk: string;
  uiMuted: string;
  uiPillActiveBg: string;
  uiPillActiveInk: string;
}

const THEMES: Record<StudioTheme, ThemeTokens> = {
  blueprint: {
    label: "Blueprint",
    stageBg: "#f3f2ee",
    wallFloor: "rgba(20, 20, 22, 0.055)",
    wallCeiling: "rgba(20, 20, 22, 0.02)",
    wallSide: "rgba(20, 20, 22, 0.032)",
    frameStroke: "rgba(20, 20, 22, 0.78)",
    gridStroke: "rgba(20, 20, 22, 0.28)",
    gridBackStroke: "rgba(20, 20, 22, 0.14)",
    focusStroke: "#eab308",
    focusFill: "rgba(234, 179, 8, 0.11)",
    focusGlow: "0 0 28px rgba(234, 179, 8, 0.24)",
    textInk: "#dc2626",
    bandWash: "rgba(220, 38, 38, 0.05)",
    fogRgb: "243, 242, 238",
    uiBg: "rgba(255, 255, 255, 0.86)",
    uiBorder: "rgba(20, 20, 22, 0.12)",
    uiInk: "#141416",
    uiMuted: "#626269",
    uiPillActiveBg: "#141416",
    uiPillActiveInk: "#f7f7f5",
  },
  obsidian: {
    label: "Obsidian",
    stageBg: "#0b0b0e",
    wallFloor: "rgba(255, 255, 255, 0.05)",
    wallCeiling: "rgba(255, 255, 255, 0.018)",
    wallSide: "rgba(255, 255, 255, 0.03)",
    frameStroke: "rgba(244, 244, 246, 0.65)",
    gridStroke: "rgba(244, 244, 246, 0.22)",
    gridBackStroke: "rgba(244, 244, 246, 0.10)",
    focusStroke: "#facc15",
    focusFill: "rgba(250, 204, 21, 0.09)",
    focusGlow: "0 0 38px rgba(250, 204, 21, 0.30)",
    textInk: "#f43f5e",
    bandWash: "rgba(244, 63, 94, 0.07)",
    fogRgb: "11, 11, 14",
    uiBg: "rgba(18, 18, 22, 0.86)",
    uiBorder: "rgba(255, 255, 255, 0.12)",
    uiInk: "#f4f4f6",
    uiMuted: "#9898a2",
    uiPillActiveBg: "#f4f4f6",
    uiPillActiveInk: "#0b0b0e",
  },
  slate: {
    label: "Slate",
    stageBg: "#e7e6e2",
    wallFloor: "rgba(20, 20, 22, 0.055)",
    wallCeiling: "rgba(20, 20, 22, 0.02)",
    wallSide: "rgba(20, 20, 22, 0.032)",
    frameStroke: "rgba(20, 20, 22, 0.72)",
    gridStroke: "rgba(20, 20, 22, 0.24)",
    gridBackStroke: "rgba(20, 20, 22, 0.12)",
    focusStroke: "#eab308",
    focusFill: "rgba(234, 179, 8, 0.09)",
    focusGlow: "0 0 22px rgba(234, 179, 8, 0.20)",
    textInk: "#161618",
    bandWash: "rgba(20, 20, 22, 0.03)",
    fogRgb: "231, 230, 226",
    uiBg: "rgba(248, 248, 246, 0.88)",
    uiBorder: "rgba(20, 20, 22, 0.12)",
    uiInk: "#141416",
    uiMuted: "#5e5e65",
    uiPillActiveBg: "#141416",
    uiPillActiveInk: "#f8f8f6",
  },
};

const ORB_PRESETS = [
  { id: "sphere", label: "Sphere", ellipseX: 1.0, ellipseY: 1.0 },
  { id: "eclipse", label: "Eclipse", ellipseX: 1.56, ellipseY: 0.72 },
  { id: "tall", label: "Ovoid", ellipseX: 0.72, ellipseY: 1.28 },
  { id: "disk", label: "Disk", ellipseX: 1.72, ellipseY: 0.42 },
] as const;

const WALL_FOCUS_DEFAULTS: Record<WallFace, [number, number]> = {
  right: [0.35, 0.48],
  left: [0.65, 0.48],
  floor: [0.5, 0.34],
  ceiling: [0.5, 0.66],
  tunnel: [0.5, 0.5],
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mod(n: number, m: number): number {
  if (m <= 0) return 0;
  return ((n % m) + m) % m;
}

/* ── 3D Vector & Rotation Helpers for the Morphable Ellipsoid Orb ───────── */

type Vec3 = [number, number, number];

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/** Build 3×3 rotation matrix from yaw (Y), pitch (X), roll (Z) in radians. */
function makeRotMatrix(rx: number, ry: number, rz: number): number[] {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rz * Rx * Ry
  return [
    cz * cy - sz * sx * sy, -sz * cx, cz * sy + sz * sx * cy,
    sz * cy + cz * sx * sy,  cz * cx, sz * sy - cz * sx * cy,
    -cx * sy,                sx,      cx * cy,
  ];
}

function mulMat3(m: number[], v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

/**
 * Cumulative arc-length lookup table around an ellipse of radii (a, b)
 * so glyphs stay evenly spaced even on extreme eclipse/disk morphs.
 */
function buildEllipseArcTable(a: number, b: number, steps = 128) {
  const cum = new Float64Array(steps + 1);
  let total = 0;
  for (let i = 1; i <= steps; i++) {
    const t0 = ((i - 1) / steps) * Math.PI * 2;
    const t1 = (i / steps) * Math.PI * 2;
    const tm = (t0 + t1) * 0.5;
    const ds = Math.hypot(a * Math.cos(tm), b * Math.sin(tm)) * (t1 - t0);
    total += ds;
    cum[i] = total;
  }
  return { cum, total, steps };
}

function thetaForArcFraction(
  table: { cum: Float64Array; total: number; steps: number },
  frac: number,
): number {
  const f = mod(frac, 1);
  const target = f * table.total;
  let lo = 0;
  let hi = table.steps;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (table.cum[mid] <= target) lo = mid;
    else hi = mid;
  }
  const s0 = table.cum[lo];
  const s1 = table.cum[hi];
  const local = s1 > s0 ? (target - s0) / (s1 - s0) : 0;
  return ((lo + local) / table.steps) * Math.PI * 2;
}

/* ── SVG Wall Grid Component (Rendered directly on each 3D wall plane) ──── */

function WallGridSvg({
  divs,
  stroke,
  frameStroke,
  showGrid,
  isBack = false,
}: {
  divs: number;
  stroke: string;
  frameStroke: string;
  showGrid: boolean;
  isBack?: boolean;
}) {
  const lines = useMemo(() => {
    const arr: number[] = [];
    for (let i = 1; i < divs; i++) arr.push((i / divs) * 100);
    return arr;
  }, [divs]);

  if (!showGrid && !isBack) return null;

  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {showGrid &&
        lines.map((p) => (
          <g key={p}>
            <line
              x1={p}
              y1={0}
              x2={p}
              y2={100}
              stroke={stroke}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={0}
              y1={p}
              x2={100}
              y2={p}
              stroke={stroke}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      {showGrid && !isBack && (
        <rect
          x={0}
          y={0}
          width={100}
          height={100}
          fill="none"
          stroke={frameStroke}
          strokeWidth={1.1}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

function WallMarquee({
  wall,
  bands,
  unitCopy,
  wallFontSize,
  track,
  fog,
  fogDirection,
  textInk,
  bandWash,
  fogRgb,
  onTrackRef,
}: {
  wall: "left" | "back" | "right";
  bands: number;
  unitCopy: string;
  wallFontSize: number;
  track: number;
  fog: number;
  fogDirection: "to right" | "to left" | "none";
  textInk: string;
  bandWash: string;
  fogRgb: string;
  onTrackRef: (wall: "left" | "back" | "right", band: number, node: HTMLDivElement | null) => void;
}) {
  const repeatCount = 10;
  return (
    <>
      <div
        className="pointer-events-none absolute inset-0 flex flex-col justify-center"
        style={{ background: bandWash }}
      >
        {Array.from({ length: bands }, (_, b) => (
          <div
            key={b}
            className="relative flex w-full items-center overflow-hidden"
            style={{ height: `${Math.round(78 / bands)}%` }}
          >
            <div
              ref={(node) => onTrackRef(wall, b, node)}
              className="flex whitespace-nowrap will-change-transform"
              style={{
                color: textInk,
                fontSize: `${wallFontSize}px`,
                fontWeight: 700,
                letterSpacing: `${track}em`,
                lineHeight: 0.94,
              }}
            >
              {Array.from({ length: repeatCount }, (_, k) => (
                <span key={k} className="inline-block shrink-0 whitespace-pre">
                  {unitCopy}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      {fogDirection !== "none" && fog > 0.01 && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(${fogDirection}, rgba(${fogRgb}, ${(fog * 0.72).toFixed(2)}) 0%, rgba(${fogRgb}, 0) 68%)`,
          }}
        />
      )}
    </>
  );
}

/* ── Shared 3D Stage: Gridded Perspective Chamber + Morphable Orb ───────── */

interface PerspectiveStageProps {
  state: PlaygroundState;
  onPatch: (patch: Partial<PlaygroundState>) => void;
  fullscreen?: boolean;
  hudOffsetY?: number;
  className?: string;
}

export function PerspectiveStage({
  state,
  onPatch,
  fullscreen = false,
  hudOffsetY = 0,
  className = "",
}: PerspectiveStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState({ w: 800, h: 500 });
  const [dragging, setDragging] = useState(false);

  // Refs for 60fps imperative animation without React re-render overhead
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const sizeRef = useRef(boxSize);
  useEffect(() => {
    sizeRef.current = boxSize;
  }, [boxSize]);

  const hudOffsetRef = useRef(hudOffsetY);
  useEffect(() => {
    hudOffsetRef.current = hudOffsetY;
  }, [hudOffsetY]);

  // Wall marquee track refs (for zero-jank 60fps translate3d)
  const rightTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const leftTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const backTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const floorTrackRef = useRef<HTMLDivElement | null>(null);
  const ceilingTrackRef = useRef<HTMLDivElement | null>(null);
  const measureHorizontalRef = useRef<HTMLSpanElement | null>(null);
  const measureVerticalRef = useRef<HTMLDivElement | null>(null);

  // Orb DOM refs (SVG wireframe paths + curved 3D glyph spans)
  const orbBackGridRef = useRef<SVGPathElement | null>(null);
  const orbFrontGridRef = useRef<SVGPathElement | null>(null);
  const orbFocusRingRef = useRef<SVGPathElement | null>(null);
  const orbRimRef = useRef<SVGPathElement | null>(null);
  const orbGlyphRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // Live animation phase + orb spin inertia
  const phaseRef = useRef(0);
  const orbSpinRef = useRef({ yaw: 0.25, pitch: -0.26, vyaw: 0, vpitch: 0 });
  const pointerRef = useRef<{
    active: boolean;
    id: number;
    lastX: number;
    lastY: number;
  }>({ active: false, id: -1, lastX: 0, lastY: 0 });

  // Measure stage cleanly via ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setBoxSize({ w: r.width, h: r.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const theme = THEMES[state.theme];
  const cleanText = state.text.trim() || "WE ARE OUTSIDE";
  const unitCopy = `${cleanText}   ·   `;

  // Chamber geometry derived directly from measured stage
  const roomW = Math.max(160, Math.round(boxSize.w * (fullscreen ? 0.84 : 0.88)));
  const roomH = Math.max(
    90,
    Math.round(boxSize.h * (fullscreen ? (hudOffsetY !== 0 ? 0.66 : 0.82) : 0.84)),
  );
  const baseUnit = Math.min(roomW, roomH);
  const depthPx = Math.max(120, Math.round(baseUnit * state.depth));
  const lensPx = Math.max(140, Math.round(baseUnit * state.lens));

  // Font sizing for crisp high-res wall typography
  const wallFontSize = Math.round(
    (roomH / Math.max(1, state.bands * 1.15)) * 0.44 * state.size,
  );
  const verticalFontSize = Math.round(roomW * 0.088 * state.size);

  // Build orb character slots (1–3 latitude bands wrapping around the ellipsoid)
  const orbSlots = useMemo(() => {
    const basePhrase = `${cleanText} · `;
    // Target ~22–34 glyphs per latitude ring so the text wraps smoothly around 360°
    let ring = basePhrase;
    while (ring.length < 22) ring += basePhrase;
    if (ring.length > 40) ring = ring.slice(0, 40);
    const chars = Array.from(ring);

    const bandLats =
      state.bands === 1
        ? [0]
        : state.bands === 2
          ? [-0.34, 0.34]
          : [-0.52, 0, 0.52];

    const list: { key: string; ch: string; bandIdx: number; lat: number; charIdx: number; ringLen: number }[] = [];
    bandLats.forEach((lat, bandIdx) => {
      chars.forEach((ch, charIdx) => {
        list.push({
          key: `${bandIdx}-${charIdx}`,
          ch,
          bandIdx,
          lat,
          charIdx,
          ringLen: chars.length,
        });
      });
    });
    return list;
  }, [cleanText, state.bands]);

  // Unified 60fps rAF loop driving both Chamber marquee walls and Orb curving glyphs + wireframe SVG
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const { w, h } = sizeRef.current;
      const rW = Math.max(160, Math.round(w * (fullscreen ? 0.84 : 0.88)));
      const rH = Math.max(110, Math.round(h * (fullscreen ? 0.78 : 0.84)));
      const unit = Math.min(rW, rH);
      const dPx = Math.max(120, Math.round(unit * st.depth));

      if (st.playing) {
        phaseRef.current += dt * st.speed;
      }

      /* ── 1. CHAMBER WALL MARQUEES (BOX & 3-WALL WRAP) ── */
      if (st.space === "box" || st.space === "wrap") {
        const cycleW = Math.max(80, measureHorizontalRef.current?.offsetWidth ?? 320);
        const pxPhase = phaseRef.current * 145;

        const setRow = (el: HTMLDivElement | null, shiftPx: number) => {
          if (!el) return;
          const wrapped = mod(shiftPx, cycleW);
          el.style.transform = `translate3d(${(wrapped - cycleW).toFixed(2)}px, 0, 0)`;
        };

        for (let b = 0; b < st.bands; b++) {
          const dir = st.bands > 1 && b % 2 === 1 ? -0.82 : 1;
          const p = pxPhase * dir + b * (cycleW * 0.37);

          if (st.space === "wrap") {
            // Exact seam-locked 3-wall belt: Left (0..dPx) → Back (dPx..dPx+rW) → Right (dPx+rW..2*dPx+rW)
            setRow(leftTrackRefs.current[b], p);
            setRow(backTrackRefs.current[b], p - dPx);
            setRow(rightTrackRefs.current[b], p - dPx - rW);
          } else {
            // Single / tunnel walls: Right streams back→front (+p), Left streams front→back (-p)
            setRow(rightTrackRefs.current[b], p);
            setRow(leftTrackRefs.current[b], -p);
          }
        }

        // Floor & Ceiling vertical crawl
        const cycleH = Math.max(60, measureVerticalRef.current?.offsetHeight ?? 200);
        const vPhase = mod(-phaseRef.current * 95, cycleH);
        if (floorTrackRef.current) {
          floorTrackRef.current.style.transform = `translate3d(0, ${(vPhase - cycleH).toFixed(2)}px, 0)`;
        }
        if (ceilingTrackRef.current) {
          const cPhase = mod(phaseRef.current * 95, cycleH);
          ceilingTrackRef.current.style.transform = `translate3d(0, ${(cPhase - cycleH).toFixed(2)}px, 0)`;
        }
      }

      /* ── 2. MORPHABLE GRIDDED ELLIPSOID ORB (OUTSIDE & INSIDE) ── */
      if (st.space === "orb") {
        const spin = orbSpinRef.current;
        if (!pointerRef.current.active) {
          spin.yaw += spin.vyaw * dt;
          spin.pitch = clamp(spin.pitch + spin.vpitch * dt, -1.22, 1.22);
          spin.vyaw *= Math.exp(-3.8 * dt);
          spin.vpitch *= Math.exp(-3.8 * dt);
        }

        const isInside = st.orbView === "inside";
        const yOff = hudOffsetRef.current;
        const baseR = Math.min(w, h) * (isInside ? 0.56 : yOff !== 0 ? 0.30 : 0.33);
        const Rx = baseR * st.ellipseX;
        const Ry = baseR * st.ellipseY;
        const Rz = baseR * Math.sqrt(st.ellipseX * 0.8 + 0.2);

        // Camera projection synced identically to the CSS stage perspective & perspective-origin
        const fov = Math.max(Rz * (isInside ? 1.52 : 1.65), unit * st.lens);
        const zCenter = isInside ? Rz * 0.14 : -baseR * (st.depth - 1.0) * 0.55;
        const cx = w * 0.5;
        const cy = h * 0.5 + yOff;
        const ox = w * st.focusX;
        const oy = h * st.focusY + yOff;

        const rotX = spin.pitch + (st.tilt * Math.PI) / 180;
        const rotY = spin.yaw + (st.pan * Math.PI) / 180;
        const rotZ = -0.09;
        const Rmat = makeRotMatrix(rotX, rotY, rotZ);

        const project = (p: Vec3) => {
          const pz = p[2] + zCenter;
          const denom = Math.max(36, fov - pz);
          const s = fov / denom;
          return {
            x: ox + (cx + p[0] - ox) * s,
            y: oy + (cy + p[1] - oy) * s,
            z: pz,
            s,
          };
        };

        // Draw synchronized 3D wireframe latitude & longitude guidelines + yellow focal ring
        let backD = "";
        let frontD = "";
        let focusD = "";
        let rimD = "";

        if (st.showGrid) {
          const latCount = Math.max(3, st.gridDivs + 1);
          const lonCount = Math.max(4, st.gridDivs * 2);
          const STEPS = 52;

          // Latitude parallels
          for (let li = 1; li < latCount; li++) {
            const lat = ((li / latCount) - 0.5) * Math.PI * 0.88;
            const cLat = Math.cos(lat);
            const sLat = Math.sin(lat);
            const isEquator = Math.abs(lat) < 0.08;
            for (let i = 0; i < STEPS; i++) {
              const t0 = (i / STEPS) * Math.PI * 2;
              const t1 = ((i + 1) / STEPS) * Math.PI * 2;
              const a = mulMat3(Rmat, [Rx * Math.sin(t0) * cLat, Ry * sLat, Rz * Math.cos(t0) * cLat]);
              const b = mulMat3(Rmat, [Rx * Math.sin(t1) * cLat, Ry * sLat, Rz * Math.cos(t1) * cLat]);
              const midZ = (a[2] + b[2]) * 0.5;
              const pa = project(a);
              const pb = project(b);
              if (pa.z > fov - 55 || pb.z > fov - 55) continue;
              const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
              if (isEquator && st.showFocus && !isInside) {
                focusD += seg;
              } else if (midZ >= 0) {
                frontD += seg;
              } else {
                backD += seg;
              }
            }
          }

          // Longitude meridians
          for (let mi = 0; mi < lonCount; mi++) {
            const lon = (mi / lonCount) * Math.PI;
            const cLon = Math.cos(lon);
            const sLon = Math.sin(lon);
            for (let i = 0; i < STEPS; i++) {
              const ph0 = (i / STEPS) * Math.PI * 2;
              const ph1 = ((i + 1) / STEPS) * Math.PI * 2;
              const a = mulMat3(Rmat, [Rx * Math.sin(ph0) * cLon, Ry * Math.cos(ph0), Rz * Math.sin(ph0) * sLon]);
              const b = mulMat3(Rmat, [Rx * Math.sin(ph1) * cLon, Ry * Math.cos(ph1), Rz * Math.sin(ph1) * sLon]);
              const midZ = (a[2] + b[2]) * 0.5;
              const pa = project(a);
              const pb = project(b);
              if (pa.z > fov - 55 || pb.z > fov - 55) continue;
              const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
              if (midZ >= 0) frontD += seg;
              else backD += seg;
            }
          }
        }

        // Yellow Focus Ring: in Inside mode, a glowing inner focal horizon ring at the deep back pole;
        // in Outside mode, an inner focal core ring (echoing the yellow focus back wall of the Box!)
        if (st.showFocus) {
          const STEPS = 56;
          if (isInside) {
            const ringZ = -Rz * 0.72;
            const rScale = Math.sqrt(Math.max(0.05, 1 - 0.72 * 0.72));
            for (let i = 0; i < STEPS; i++) {
              const t0 = (i / STEPS) * Math.PI * 2;
              const t1 = ((i + 1) / STEPS) * Math.PI * 2;
              const a = mulMat3(Rmat, [Rx * rScale * Math.cos(t0), Ry * rScale * Math.sin(t0), ringZ]);
              const b = mulMat3(Rmat, [Rx * rScale * Math.cos(t1), Ry * rScale * Math.sin(t1), ringZ]);
              const pa = project(a);
              const pb = project(b);
              focusD += `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
            }
          } else {
            // Subtle inner core focal circle centered in the ellipsoid
            const coreR = Math.min(Rx, Ry) * 0.34;
            for (let i = 0; i < STEPS; i++) {
              const t0 = (i / STEPS) * Math.PI * 2;
              const t1 = ((i + 1) / STEPS) * Math.PI * 2;
              const pa = project([coreR * Math.cos(t0), coreR * Math.sin(t0), -Rz * 0.15]);
              const pb = project([coreR * Math.cos(t1), coreR * Math.sin(t1), -Rz * 0.15]);
              rimD += `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
            }
          }
        }

        if (orbBackGridRef.current) orbBackGridRef.current.setAttribute("d", backD);
        if (orbFrontGridRef.current) orbFrontGridRef.current.setAttribute("d", frontD);
        if (orbFocusRingRef.current) orbFocusRingRef.current.setAttribute("d", focusD);
        if (orbRimRef.current) orbRimRef.current.setAttribute("d", rimD);

        // Position every single letter on the curved 3D ellipsoid surface via exact orthonormal tangent matrix3d!
        const arcTables = new Map<number, ReturnType<typeof buildEllipseArcTable>>();
        const getArcTable = (lat: number) => {
          let t = arcTables.get(lat);
          if (!t) {
            const c = Math.cos(lat);
            t = buildEllipseArcTable(Rx * c, Rz * c, 128);
            arcTables.set(lat, t);
          }
          return t;
        };

        // Pre-compute tracking density spread around the ring
        const angularScale = 1 + st.track * 1.4;
        const surfaceLift = isInside ? 0.985 : 1.018;

        for (let idx = 0; idx < orbGlyphRefs.current.length; idx++) {
          const span = orbGlyphRefs.current[idx];
          if (!span) continue;
          const slot = orbSlots[idx];
          if (!slot) {
            span.style.opacity = "0";
            continue;
          }
          if (slot.ch === " ") {
            span.style.opacity = "0";
            continue;
          }

          const lat = slot.lat;
          const cLat = Math.cos(lat);
          const sLat = Math.sin(lat);
          const table = getArcTable(lat);

          // Alternate counter-rotation subtly for multi-band rings; reverse progression on Inside concave back wall so copy reads left-to-right
          const bandSpeedMul = slot.bandIdx % 2 === 1 ? -0.72 : 1;
          const baseFrac =
            (slot.charIdx / slot.ringLen) * clamp(angularScale, 0.72, 1.0) +
            phaseRef.current * 0.11 * bandSpeedMul +
            slot.bandIdx * 0.21;
          const th = thetaForArcFraction(table, isInside ? 0.5 - baseFrac : baseFrac);

          const sTh = Math.sin(th);
          const cTh = Math.cos(th);

          // Exact ellipsoid point
          const p0: Vec3 = [
            Rx * surfaceLift * sTh * cLat,
            Ry * surfaceLift * sLat,
            Rz * surfaceLift * cTh * cLat,
          ];

          // Exact partial derivatives along longitude (dθ) and latitude (dφ)
          const dTheta: Vec3 = [Rx * cTh * cLat, 0, -Rz * sTh * cLat];
          const dPhi: Vec3 = [-Rx * sTh * sLat, Ry * cLat, -Rz * cTh * sLat];

          let T0 = normalize3(dTheta);
          let N0 = normalize3(cross3(T0, dPhi));
          const B0 = normalize3(cross3(N0, T0));

          // Inside mode faces inward toward the viewer so concave back-wall text reads left-to-right!
          if (isInside) {
            T0 = [-T0[0], -T0[1], -T0[2]];
            N0 = [-N0[0], -N0[1], -N0[2]];
          }

          const p = mulMat3(Rmat, p0);
          const T = mulMat3(Rmat, T0);
          const B = mulMat3(Rmat, B0);
          const N = mulMat3(Rmat, N0);
          const pz = p[2] + zCenter;

          // Cull glyphs behind camera in Inside mode
          if (pz > fov - 65) {
            span.style.opacity = "0";
            continue;
          }

          // Compute depth visibility & atmospheric fog
          const frontness = clamp((p[2] + Rz) / (2 * Rz), 0, 1);
          let op = 1;
          if (isInside) {
            // In Inside mode, view vector points toward +z, so concave back-wall normals have N[2] > 0!
            const facing = N[2];
            if (facing <= -0.08) {
              op = 0;
            } else {
              const edgeFade = clamp((facing + 0.08) / 0.32, 0, 1);
              // Deeper concave back wall softens with fog; close curved periphery shines bold
              const depthFade = 1 - st.fog * (1 - frontness) * 0.72;
              op = edgeFade * depthFade;
            }
          } else {
            // In Outside mode, front hemisphere crisp, far hemisphere visible & attenuated through wireframe!
            const backFloor = Math.max(0.08, 0.36 * (1 - st.fog * 0.78));
            op = backFloor + Math.pow(frontness, 1.6) * (1 - backFloor);
          }

          // High-DPI glyph sharpness: rendered at 2x font-size, scaled down by 0.5x in the tangent plane
          const glyphScale = 0.5;
          const m = [
            T[0] * glyphScale, T[1] * glyphScale, T[2] * glyphScale, 0,
            B[0] * glyphScale, B[1] * glyphScale, B[2] * glyphScale, 0,
            N[0],              N[1],              N[2],              0,
            p[0],              p[1],              pz,                1,
          ];

          span.style.transform = `translate(-50%, -50%) matrix3d(${m.map((v) => v.toFixed(4)).join(",")})`;
          span.style.opacity = op.toFixed(3);
          span.style.zIndex = String(Math.round(500 + pz));
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fullscreen, orbSlots]);

  /* ── Direct Stage Pointer Manipulation (Drag Yellow Focus / Spin Orb) ─── */

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = {
        active: true,
        id: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
      };
      setDragging(true);
      if (stateRef.current.space !== "orb") {
        const rect = e.currentTarget.getBoundingClientRect();
        const fx = clamp((e.clientX - rect.left) / rect.width, 0.14, 0.86);
        const fy = clamp((e.clientY - rect.top) / rect.height, 0.14, 0.86);
        onPatch({ focusX: fx, focusY: fy });
      }
    },
    [onPatch],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const p = pointerRef.current;
      if (!p.active || p.id !== e.pointerId) return;
      const dx = e.clientX - p.lastX;
      const dy = e.clientY - p.lastY;
      p.lastX = e.clientX;
      p.lastY = e.clientY;

      if (stateRef.current.space === "orb") {
        const spin = orbSpinRef.current;
        const mul = stateRef.current.orbView === "inside" ? -0.0065 : 0.0075;
        spin.yaw += dx * mul;
        spin.pitch = clamp(spin.pitch + dy * mul, -1.22, 1.22);
        spin.vyaw = dx * mul * 18;
        spin.vpitch = dy * mul * 18;
      } else {
        const rect = e.currentTarget.getBoundingClientRect();
        const fx = clamp((e.clientX - rect.left) / rect.width, 0.14, 0.86);
        const fy = clamp((e.clientY - rect.top) / rect.height, 0.14, 0.86);
        onPatch({ focusX: fx, focusY: fy });
      }
    },
    [onPatch],
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerRef.current.id === e.pointerId) {
      pointerRef.current.active = false;
      setDragging(false);
    }
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!fullscreen) return;
      e.preventDefault();
      const nextLens = clamp(stateRef.current.lens + e.deltaY * 0.0012, 0.48, 2.4);
      onPatch({ lens: Number(nextLens.toFixed(2)) });
    },
    [fullscreen, onPatch],
  );

  // Determine which walls show text in Box / Wrap mode
  const showRightText =
    state.space === "wrap" ||
    (state.space === "box" && (state.wall === "right" || state.wall === "tunnel"));
  const showLeftText =
    state.space === "wrap" ||
    (state.space === "box" && (state.wall === "left" || state.wall === "tunnel"));
  const showBackText = state.space === "wrap";
  const showFloorText =
    state.space === "box" && (state.wall === "floor" || state.wall === "tunnel");
  const showCeilingText =
    state.space === "box" && (state.wall === "ceiling" || state.wall === "tunnel");

  const handleTrackRef = useCallback(
    (wall: "left" | "back" | "right", b: number, node: HTMLDivElement | null) => {
      if (wall === "right") rightTrackRefs.current[b] = node;
      else if (wall === "left") leftTrackRefs.current[b] = node;
      else backTrackRefs.current[b] = node;
    },
    [],
  );

  const orbBaseR =
    Math.min(boxSize.w, boxSize.h) *
    (state.orbView === "inside" ? 0.56 : hudOffsetY !== 0 ? 0.30 : 0.33);
  const orbFov = Math.max(
    orbBaseR * Math.sqrt(state.ellipseX * 0.8 + 0.2) * (state.orbView === "inside" ? 1.52 : 1.65),
    baseUnit * state.lens,
  );
  // Rendered at 2× native font-size and scaled down 0.5× in matrix3d for razor-sharp close-up glyphs
  const orbGlyphFontSize = Math.round(
    orbBaseR * 0.27 * state.size * 2 * (state.bands === 3 ? 0.78 : state.bands === 2 ? 0.88 : 1),
  );

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      className={`relative select-none overflow-hidden touch-none ${dragging ? "cursor-grabbing" : "cursor-grab"} ${className}`}
      style={{
        backgroundColor: theme.stageBg,
        perspective: `${state.space === "orb" ? Math.round(orbFov) : lensPx}px`,
        perspectiveOrigin: `${(state.focusX * 100).toFixed(2)}% calc(${(state.focusY * 100).toFixed(2)}% + ${hudOffsetY}px)`,
      }}
    >
      {/* Hidden offscreen rulers for exact sub-pixel seamless marquee loop lengths */}
      <span
        ref={measureHorizontalRef}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-pre"
        style={{
          fontSize: `${wallFontSize}px`,
          fontWeight: 700,
          letterSpacing: `${state.track}em`,
          lineHeight: 0.94,
        }}
      >
        {unitCopy}
      </span>
      <div
        ref={measureVerticalRef}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 text-center uppercase"
        style={{
          width: `${roomW * 0.88}px`,
          fontSize: `${verticalFontSize}px`,
          fontWeight: 700,
          letterSpacing: `${state.track}em`,
          lineHeight: 1.15,
          paddingBottom: `${Math.round(verticalFontSize * 0.55)}px`,
        }}
      >
        {cleanText}
      </div>

      {/* ── SPACE 1 & 2: REAL CSS PRESERVE-3D GRIDDED PERSPECTIVE CHAMBER ── */}
      {(state.space === "box" || state.space === "wrap") && (
        <div
          className="pointer-events-none absolute left-1/2 h-0 w-0"
          style={{
            top: `calc(50% + ${hudOffsetY}px)`,
            transformStyle: "preserve-3d",
            transform: `rotateX(${state.tilt.toFixed(1)}deg) rotateY(${state.pan.toFixed(1)}deg)`,
          }}
        >
          {/* BACK WALL — YELLOW FOCUS PLANE (z = -depthPx) */}
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: `${roomW}px`,
              height: `${roomH}px`,
              marginLeft: `${-roomW / 2}px`,
              marginTop: `${-roomH / 2}px`,
              transform: `translate3d(0, 0, ${-depthPx}px)`,
              backgroundColor: state.showFocus ? theme.focusFill : "transparent",
              boxShadow: state.showFocus
                ? `inset 0 0 0 2.5px ${theme.focusStroke}, ${theme.focusGlow}`
                : state.showGrid
                  ? `inset 0 0 0 1.25px ${theme.frameStroke}`
                  : "none",
            }}
          >
            <WallGridSvg
              divs={state.gridDivs}
              stroke={state.showFocus ? "rgba(234, 179, 8, 0.22)" : theme.gridBackStroke}
              frameStroke={theme.frameStroke}
              showGrid={state.showGrid}
              isBack
            />
            {/* Focus reticle ticks in the corners of the yellow focal wall */}
            {state.showFocus && (
              <svg
                aria-hidden
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <line
                  x1={47}
                  y1={50}
                  x2={53}
                  y2={50}
                  stroke={theme.focusStroke}
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                  opacity={0.7}
                />
                <line
                  x1={50}
                  y1={46}
                  x2={50}
                  y2={54}
                  stroke={theme.focusStroke}
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                  opacity={0.7}
                />
              </svg>
            )}
            {showBackText && (
              <WallMarquee
                wall="back"
                bands={state.bands}
                unitCopy={unitCopy}
                wallFontSize={wallFontSize}
                track={state.track}
                fog={state.fog}
                fogDirection="none"
                textInk={theme.textInk}
                bandWash={theme.bandWash}
                fogRgb={theme.fogRgb}
                onTrackRef={handleTrackRef}
              />
            )}
          </div>

          {/* RIGHT RECEDING WALL (exact IMG_1184.png wall: tiny at back → huge at front) */}
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: `${depthPx}px`,
              height: `${roomH}px`,
              marginLeft: `${-depthPx / 2}px`,
              marginTop: `${-roomH / 2}px`,
              transform: `translate3d(${roomW / 2}px, 0, ${-depthPx / 2}px) rotateY(-90deg)`,
              backgroundColor: theme.wallSide,
              backfaceVisibility: "hidden",
            }}
          >
            <WallGridSvg
              divs={state.gridDivs}
              stroke={theme.gridStroke}
              frameStroke={theme.frameStroke}
              showGrid={state.showGrid}
            />
            {showRightText && (
              <WallMarquee
                wall="right"
                bands={state.bands}
                unitCopy={unitCopy}
                wallFontSize={wallFontSize}
                track={state.track}
                fog={state.fog}
                fogDirection="to right"
                textInk={theme.textInk}
                bandWash={theme.bandWash}
                fogRgb={theme.fogRgb}
                onTrackRef={handleTrackRef}
              />
            )}
          </div>

          {/* LEFT RECEDING WALL (huge at front → tiny at back) */}
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: `${depthPx}px`,
              height: `${roomH}px`,
              marginLeft: `${-depthPx / 2}px`,
              marginTop: `${-roomH / 2}px`,
              transform: `translate3d(${-roomW / 2}px, 0, ${-depthPx / 2}px) rotateY(90deg)`,
              backgroundColor: theme.wallSide,
              backfaceVisibility: "hidden",
            }}
          >
            <WallGridSvg
              divs={state.gridDivs}
              stroke={theme.gridStroke}
              frameStroke={theme.frameStroke}
              showGrid={state.showGrid}
            />
            {showLeftText && (
              <WallMarquee
                wall="left"
                bands={state.bands}
                unitCopy={unitCopy}
                wallFontSize={wallFontSize}
                track={state.track}
                fog={state.fog}
                fogDirection="to left"
                textInk={theme.textInk}
                bandWash={theme.bandWash}
                fogRgb={theme.fogRgb}
                onTrackRef={handleTrackRef}
              />
            )}
          </div>

          {/* FLOOR WALL (Star Wars crawl inside the gridded box!) */}
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: `${roomW}px`,
              height: `${depthPx}px`,
              marginLeft: `${-roomW / 2}px`,
              marginTop: `${-depthPx / 2}px`,
              transform: `translate3d(0, ${roomH / 2}px, ${-depthPx / 2}px) rotateX(90deg)`,
              backgroundColor: theme.wallFloor,
              backfaceVisibility: "hidden",
            }}
          >
            <WallGridSvg
              divs={state.gridDivs}
              stroke={theme.gridStroke}
              frameStroke={theme.frameStroke}
              showGrid={state.showGrid}
            />
            {showFloorText && (
              <>
                <div
                  className="pointer-events-none absolute inset-0 flex justify-center overflow-hidden"
                  style={{ background: theme.bandWash }}
                >
                  <div
                    ref={floorTrackRef}
                    className="flex flex-col items-center will-change-transform"
                    style={{
                      width: `${roomW * 0.88}px`,
                      color: theme.textInk,
                      fontSize: `${verticalFontSize}px`,
                      fontWeight: 700,
                      letterSpacing: `${state.track}em`,
                      lineHeight: 1.15,
                    }}
                  >
                    {Array.from({ length: 14 }, (_, k) => (
                      <div
                        key={k}
                        className="w-full text-center uppercase"
                        style={{ paddingBottom: `${Math.round(verticalFontSize * 0.55)}px` }}
                      >
                        {cleanText}
                      </div>
                    ))}
                  </div>
                </div>
                {state.fog > 0.01 && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `linear-gradient(to bottom, rgba(${theme.fogRgb}, ${(state.fog * 0.78).toFixed(2)}) 0%, rgba(${theme.fogRgb}, 0) 64%)`,
                    }}
                  />
                )}
              </>
            )}
          </div>

          {/* CEILING WALL */}
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: `${roomW}px`,
              height: `${depthPx}px`,
              marginLeft: `${-roomW / 2}px`,
              marginTop: `${-depthPx / 2}px`,
              transform: `translate3d(0, ${-roomH / 2}px, ${-depthPx / 2}px) rotateX(-90deg)`,
              backgroundColor: theme.wallCeiling,
              backfaceVisibility: "hidden",
            }}
          >
            <WallGridSvg
              divs={state.gridDivs}
              stroke={theme.gridStroke}
              frameStroke={theme.frameStroke}
              showGrid={state.showGrid}
            />
            {showCeilingText && (
              <>
                <div
                  className="pointer-events-none absolute inset-0 flex justify-center overflow-hidden"
                  style={{ background: theme.bandWash }}
                >
                  <div
                    ref={ceilingTrackRef}
                    className="flex flex-col items-center will-change-transform"
                    style={{
                      width: `${roomW * 0.88}px`,
                      color: theme.textInk,
                      fontSize: `${verticalFontSize}px`,
                      fontWeight: 700,
                      letterSpacing: `${state.track}em`,
                      lineHeight: 1.15,
                    }}
                  >
                    {Array.from({ length: 14 }, (_, k) => (
                      <div
                        key={k}
                        className="w-full text-center uppercase"
                        style={{ paddingBottom: `${Math.round(verticalFontSize * 0.55)}px` }}
                      >
                        {cleanText}
                      </div>
                    ))}
                  </div>
                </div>
                {state.fog > 0.01 && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `linear-gradient(to top, rgba(${theme.fogRgb}, ${(state.fog * 0.78).toFixed(2)}) 0%, rgba(${theme.fogRgb}, 0) 64%)`,
                    }}
                  />
                )}
              </>
            )}
          </div>

          {/* OUTER FRONT FRAME OUTLINE (z = 0) */}
          {state.showGrid && (
            <div
              className="pointer-events-none absolute left-1/2 top-1/2"
              style={{
                width: `${roomW}px`,
                height: `${roomH}px`,
                marginLeft: `${-roomW / 2}px`,
                marginTop: `${-roomH / 2}px`,
                transform: "translate3d(0, 0, 0)",
                boxShadow: `inset 0 0 0 1.5px ${theme.frameStroke}`,
              }}
            />
          )}
        </div>
      )}

      {/* ── SPACE 3: MORPHABLE GRIDDED ELLIPSOID ORB (OUTSIDE & INSIDE) ── */}
      {state.space === "orb" && (
        <>
          {/* Synchronized 3D-projected SVG wireframe guidelines + yellow focus horizon */}
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{ zIndex: 2 }}
          >
            <path
              ref={orbBackGridRef}
              fill="none"
              stroke={theme.gridBackStroke}
              strokeWidth={1}
              strokeDasharray="3 3.5"
            />
            <path
              ref={orbRimRef}
              fill={theme.focusFill}
              stroke={theme.focusStroke}
              strokeWidth={1.6}
              strokeDasharray="4 3"
            />
            <path
              ref={orbFrontGridRef}
              fill="none"
              stroke={theme.gridStroke}
              strokeWidth={1.15}
            />
            <path
              ref={orbFocusRingRef}
              fill="none"
              stroke={theme.focusStroke}
              strokeWidth={2.2}
            />
          </svg>

          {/* True 3D per-character tangent-plane glyphs curving directly onto the ellipsoid */}
          <div
            className="pointer-events-none absolute left-1/2 h-0 w-0"
            style={{ top: `calc(50% + ${hudOffsetY}px)`, transformStyle: "preserve-3d", zIndex: 4 }}
          >
            {orbSlots.map((slot, i) => (
              <span
                key={slot.key}
                ref={(node) => {
                  orbGlyphRefs.current[i] = node;
                }}
                className="absolute left-0 top-0 inline-block whitespace-pre will-change-transform"
                style={{
                  color: theme.textInk,
                  fontSize: `${orbGlyphFontSize}px`,
                  fontWeight: 700,
                  lineHeight: 1,
                  backfaceVisibility: state.orbView === "inside" ? "hidden" : "visible",
                }}
              >
                {slot.ch}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
 * FULL-PAGE STANDALONE PLAYGROUND (/title-crawl)
 *
 * Breaks out of the player plate: full-viewport 3D stage, direct yellow focus
 * drag, morphable eclipse orb (outside & inside), live palette switching,
 * collapsible tactile dock, and keyboard shortcuts (Space, H, R).
 * ─────────────────────────────────────────────────────────────────────────── */

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  theme,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
  theme: ThemeTokens;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider">
        <span style={{ color: theme.uiMuted }}>{label}</span>
        <span className="tabular-nums font-medium" style={{ color: theme.uiInk }}>
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full"
        style={{
          background: theme.uiBorder,
          accentColor: theme.focusStroke,
        }}
      />
    </label>
  );
}

export function TitleCrawlFullscreen() {
  const [state, setState] = useState<PlaygroundState>(INITIAL_STATE);
  const [dockTab, setDockTab] = useState<"space" | "type">("space");
  const [showHud, setShowHud] = useState(true);
  const inputId = useId();

  const patch = useCallback((p: Partial<PlaygroundState>) => {
    setState((prev) => ({ ...prev, ...p }));
  }, []);

  const selectSpace = useCallback((space: SpaceMode) => {
    play("press");
    setState((prev) => {
      if (space === "wrap") {
        return { ...prev, space, focusX: 0.5, focusY: 0.5, pan: 0, tilt: 0 };
      }
      if (space === "box") {
        const [fx, fy] = WALL_FOCUS_DEFAULTS[prev.wall];
        return { ...prev, space, focusX: fx, focusY: fy };
      }
      return { ...prev, space, focusX: 0.5, focusY: 0.5 };
    });
  }, []);

  const selectWall = useCallback((wall: WallFace) => {
    play("press");
    const [fx, fy] = WALL_FOCUS_DEFAULTS[wall];
    setState((prev) => ({ ...prev, space: "box", wall, focusX: fx, focusY: fy }));
  }, []);

  // Keyboard shortcuts: Space (play/pause), H (hide/show HUD), R (reset)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.code === "Space") {
        e.preventDefault();
        play("press");
        setState((prev) => ({ ...prev, playing: !prev.playing }));
      } else if (e.key === "h" || e.key === "H") {
        setShowHud((v) => !v);
      } else if (e.key === "r" || e.key === "R") {
        play("press");
        setState((prev) => ({ ...INITIAL_STATE, text: prev.text, theme: prev.theme }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const theme = THEMES[state.theme];

  const pillClass =
    "cursor-pointer rounded-md px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide transition-opacity hover:opacity-90";

  const pillStyle = (active: boolean) => ({
    background: active ? theme.uiPillActiveBg : "transparent",
    color: active ? theme.uiPillActiveInk : theme.uiMuted,
    border: `1px solid ${active ? theme.uiPillActiveBg : theme.uiBorder}`,
  });

  const modeCaption =
    state.space === "box"
      ? `Box · ${state.wall} wall · drag yellow focus`
      : state.space === "wrap"
        ? "Wrap · left → back → right · drag yellow focus"
        : `Orb · ${state.orbView} · drag to spin`;

  return (
    <main
      className="fixed inset-0 overflow-hidden"
      style={{ backgroundColor: theme.stageBg, color: theme.uiInk }}
    >
      {/* Full-bleed 3D Stage */}
      <PerspectiveStage
        state={state}
        onPatch={patch}
        fullscreen
        hudOffsetY={showHud ? -46 : 0}
        className="h-full w-full"
      />

      {/* Top Floating Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-wrap items-center justify-between gap-2 p-4 sm:p-5">
        <div
          className="pointer-events-auto flex items-center gap-3 rounded-xl px-3.5 py-2 backdrop-blur-md"
          style={{ background: theme.uiBg, border: `1px solid ${theme.uiBorder}` }}
        >
          <Link
            href="/c/title-crawl"
            className="font-mono text-xs transition-opacity hover:opacity-70"
            style={{ color: theme.uiMuted }}
          >
            ← Study
          </Link>
          <span aria-hidden className="h-3.5 w-px" style={{ background: theme.uiBorder }} />
          <div className="flex items-center gap-2">
            <span
              aria-hidden
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: theme.focusStroke }}
            />
            <span className="text-xs font-medium tracking-tight" style={{ color: theme.uiInk }}>
              Perspective Playground
            </span>
          </div>
          <span
            className="hidden font-mono text-[10px] uppercase tracking-wider sm:inline"
            style={{ color: theme.uiMuted }}
          >
            {modeCaption}
          </span>
        </div>

        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl p-1.5 backdrop-blur-md"
          style={{ background: theme.uiBg, border: `1px solid ${theme.uiBorder}` }}
        >
          {(["blueprint", "obsidian", "slate"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                play("tick");
                patch({ theme: t });
              }}
              className={pillClass}
              style={pillStyle(state.theme === t)}
            >
              {THEMES[t].label}
            </button>
          ))}
          <span aria-hidden className="mx-0.5 h-4 w-px" style={{ background: theme.uiBorder }} />
          <button
            type="button"
            onClick={() => {
              play("press");
              patch({ showGrid: !state.showGrid });
            }}
            className={pillClass}
            style={pillStyle(state.showGrid)}
          >
            Grid
          </button>
          <button
            type="button"
            onClick={() => {
              play("press");
              patch({ showFocus: !state.showFocus });
            }}
            className={pillClass}
            style={{
              background: state.showFocus ? theme.focusStroke : "transparent",
              color: state.showFocus ? "#141416" : theme.uiMuted,
              border: `1px solid ${state.showFocus ? theme.focusStroke : theme.uiBorder}`,
            }}
          >
            Focus
          </button>
          <button
            type="button"
            onClick={() => {
              play("press");
              setState((prev) => ({ ...INITIAL_STATE, text: prev.text, theme: prev.theme }));
            }}
            className={pillClass}
            style={pillStyle(false)}
            title="Reset view (R)"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => setShowHud((v) => !v)}
            className={pillClass}
            style={pillStyle(!showHud)}
            title="Toggle controls (H)"
          >
            {showHud ? "Hide" : "Controls"}
          </button>
        </div>
      </header>

      {/* Bottom Floating Tactile Studio Dock */}
      {showHud && (
        <section
          aria-label="Perspective controls"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center p-3 sm:p-5"
        >
          <div
            className="pointer-events-auto w-full max-w-4xl space-y-3 rounded-2xl p-3.5 shadow-xl backdrop-blur-md sm:p-4"
            style={{ background: theme.uiBg, border: `1px solid ${theme.uiBorder}` }}
          >
            {/* Row 1: Live Text Input + Space Switcher + Contextual Mode Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5"
                style={{
                  background: state.theme === "obsidian" ? "rgba(255,255,255,0.06)" : "rgba(20,20,22,0.05)",
                  border: `1px solid ${theme.uiBorder}`,
                }}
              >
                <span
                  aria-hidden
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ background: theme.textInk }}
                />
                <label htmlFor={inputId} className="sr-only">
                  Stage text
                </label>
                <input
                  id={inputId}
                  type="text"
                  value={state.text}
                  onChange={(e) => patch({ text: e.target.value })}
                  placeholder="Type anything..."
                  maxLength={64}
                  className="w-full bg-transparent font-mono text-xs uppercase tracking-wider outline-none"
                  style={{ color: theme.uiInk }}
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  play("press");
                  patch({ playing: !state.playing });
                }}
                className={pillClass}
                style={pillStyle(!state.playing)}
                title="Play / Pause (Space)"
              >
                {state.playing ? "Pause" : "Play"}
              </button>

              {/* Space Selector */}
              <div className="flex items-center gap-1">
                {(
                  [
                    ["box", "Box"],
                    ["wrap", "3-Wall Wrap"],
                    ["orb", "Orb"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectSpace(id)}
                    className={pillClass}
                    style={pillStyle(state.space === id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Contextual Sub-Bar: Wall Face OR Orb Outside/Inside + Morph Presets + Tab Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-y py-2" style={{ borderColor: theme.uiBorder }}>
              <div className="flex flex-wrap items-center gap-1.5">
                {state.space === "box" && (
                  <>
                    <span className="mr-1 font-mono text-[10px] uppercase tracking-wider" style={{ color: theme.uiMuted }}>
                      Wall
                    </span>
                    {(
                      [
                        ["right", "Right"],
                        ["floor", "Floor"],
                        ["left", "Left"],
                        ["ceiling", "Ceiling"],
                        ["tunnel", "All 4"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => selectWall(id)}
                        className={pillClass}
                        style={pillStyle(state.wall === id)}
                      >
                        {label}
                      </button>
                    ))}
                  </>
                )}

                {state.space === "wrap" && (
                  <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: theme.uiMuted }}>
                    Continuous 3-wall belt · Left wall → 90° yellow focus back wall → Right wall
                  </span>
                )}

                {state.space === "orb" && (
                  <>
                    <span className="mr-1 font-mono text-[10px] uppercase tracking-wider" style={{ color: theme.uiMuted }}>
                      View
                    </span>
                    {(["outside", "inside"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          play("press");
                          patch({ orbView: v });
                        }}
                        className={pillClass}
                        style={pillStyle(state.orbView === v)}
                      >
                        {v}
                      </button>
                    ))}
                    <span aria-hidden className="mx-1 h-4 w-px" style={{ background: theme.uiBorder }} />
                    <span className="mr-1 font-mono text-[10px] uppercase tracking-wider" style={{ color: theme.uiMuted }}>
                      Morph
                    </span>
                    {ORB_PRESETS.map((p) => {
                      const active =
                        Math.abs(state.ellipseX - p.ellipseX) < 0.06 &&
                        Math.abs(state.ellipseY - p.ellipseY) < 0.06;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            play("tick");
                            patch({ ellipseX: p.ellipseX, ellipseY: p.ellipseY });
                          }}
                          className={pillClass}
                          style={pillStyle(active)}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    play("tick");
                    setDockTab("space");
                  }}
                  className={pillClass}
                  style={pillStyle(dockTab === "space")}
                >
                  Space &amp; Morph
                </button>
                <button
                  type="button"
                  onClick={() => {
                    play("tick");
                    setDockTab("type");
                  }}
                  className={pillClass}
                  style={pillStyle(dockTab === "type")}
                >
                  Type &amp; Motion
                </button>
              </div>
            </div>

            {/* Row 2: Live Parameter Sliders */}
            {dockTab === "space" ? (
              <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-5">
                <SliderControl
                  label="Depth"
                  value={state.depth}
                  min={0.45}
                  max={2.8}
                  step={0.05}
                  display={`${state.depth.toFixed(2)}×`}
                  onChange={(depth) => patch({ depth })}
                  theme={theme}
                />
                <SliderControl
                  label="Lens"
                  value={state.lens}
                  min={0.48}
                  max={2.2}
                  step={0.02}
                  display={`${Math.round(state.lens * 35)} mm`}
                  onChange={(lens) => patch({ lens })}
                  theme={theme}
                />
                {state.space === "orb" ? (
                  <>
                    <SliderControl
                      label="Ellipse X"
                      value={state.ellipseX}
                      min={0.45}
                      max={1.85}
                      step={0.02}
                      display={`${state.ellipseX.toFixed(2)}×`}
                      onChange={(ellipseX) => patch({ ellipseX })}
                      theme={theme}
                    />
                    <SliderControl
                      label="Ellipse Y"
                      value={state.ellipseY}
                      min={0.35}
                      max={1.45}
                      step={0.02}
                      display={`${state.ellipseY.toFixed(2)}×`}
                      onChange={(ellipseY) => patch({ ellipseY })}
                      theme={theme}
                    />
                  </>
                ) : (
                  <>
                    <SliderControl
                      label="Pan"
                      value={state.pan}
                      min={-35}
                      max={35}
                      step={1}
                      display={`${state.pan > 0 ? "+" : ""}${state.pan}°`}
                      onChange={(pan) => patch({ pan })}
                      theme={theme}
                    />
                    <SliderControl
                      label="Tilt"
                      value={state.tilt}
                      min={-30}
                      max={30}
                      step={1}
                      display={`${state.tilt > 0 ? "+" : ""}${state.tilt}°`}
                      onChange={(tilt) => patch({ tilt })}
                      theme={theme}
                    />
                  </>
                )}
                <SliderControl
                  label="Grid"
                  value={state.gridDivs}
                  min={2}
                  max={8}
                  step={1}
                  display={`${state.gridDivs}×${state.gridDivs}`}
                  onChange={(gridDivs) => patch({ gridDivs })}
                  theme={theme}
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-5">
                <SliderControl
                  label="Speed"
                  value={state.speed}
                  min={-2.2}
                  max={3.0}
                  step={0.05}
                  display={
                    Math.abs(state.speed) < 0.04
                      ? "Freeze"
                      : `${state.speed < 0 ? "−" : "+"}${Math.abs(state.speed).toFixed(2)}×`
                  }
                  onChange={(speed) => patch({ speed })}
                  theme={theme}
                />
                <SliderControl
                  label="Size"
                  value={state.size}
                  min={0.55}
                  max={1.65}
                  step={0.02}
                  display={`${Math.round(state.size * 100)}%`}
                  onChange={(size) => patch({ size })}
                  theme={theme}
                />
                <SliderControl
                  label="Tracking"
                  value={state.track}
                  min={-0.04}
                  max={0.26}
                  step={0.01}
                  display={`${state.track >= 0 ? "+" : "−"}${Math.abs(state.track).toFixed(2)}em`}
                  onChange={(track) => patch({ track })}
                  theme={theme}
                />
                <SliderControl
                  label="Bands"
                  value={state.bands}
                  min={1}
                  max={3}
                  step={1}
                  display={`${state.bands} ${state.bands === 1 ? "row" : "rows"}`}
                  onChange={(bands) => patch({ bands })}
                  theme={theme}
                />
                <SliderControl
                  label="Depth Fog"
                  value={state.fog}
                  min={0}
                  max={1}
                  step={0.02}
                  display={`${Math.round(state.fog * 100)}%`}
                  onChange={(fog) => patch({ fog })}
                  theme={theme}
                />
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
 * COMPACT STUDY VIEW (Rendered inside Slab Player & /c/title-crawl)
 *
 * Keeps the study plate clean, passes anatomy/fit checks, shares the exact
 * same 3D PerspectiveStage engine (gridded chamber, yellow focus, wall text,
 * morphable orb), and links directly to the full-page studio at /title-crawl.
 * ─────────────────────────────────────────────────────────────────────────── */

export default function TitleCrawlDemo() {
  const [state, setState] = useState<PlaygroundState>(INITIAL_STATE);
  const [bank, setBank] = useState<"space" | "type">("space");
  const inputId = useId();

  const patch = useCallback((p: Partial<PlaygroundState>) => {
    setState((prev) => ({ ...prev, ...p }));
  }, []);

  const selectSpace = (space: SpaceMode) => {
    play("press");
    if (space === "box") {
      const [fx, fy] = WALL_FOCUS_DEFAULTS[state.wall];
      patch({ space, focusX: fx, focusY: fy });
    } else {
      patch({ space, focusX: 0.5, focusY: 0.5 });
    }
  };

  return (
    <div
      data-part="plate"
      className="relative mx-auto w-full max-w-[490px] rounded-[16px] bg-[image:var(--device-body)] p-2.5 shadow-[var(--device-body-edge)] sm:p-3"
    >
      <div className="device-grain pointer-events-none absolute inset-0 rounded-[inherit]" />

      {/* 3D Perspective Chamber / Morphable Orb Stage */}
      <div
        data-part="bezel"
        className="relative overflow-hidden rounded-[10px] bg-[var(--device-rim)] p-1 shadow-[var(--device-rim-edge)]"
      >
        <div
          data-part="screen"
          className="relative h-[132px] w-full overflow-hidden rounded-[7px] sm:h-[140px]"
        >
          <PerspectiveStage state={state} onPatch={patch} className="h-full w-full" />
        </div>
        <div
          data-part="glass"
          aria-hidden
          className="pointer-events-none absolute inset-1 rounded-[7px] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
        />
      </div>

      {/* Live Text LCD + Space / Bank / Full-Page Keys (one tight row) */}
      <div className="relative z-10 mt-2 flex flex-wrap items-center gap-1">
        <div
          data-part="lcd"
          className="flex min-w-[110px] flex-1 items-center gap-1.5 rounded-[6px] bg-[image:var(--device-lcd)] px-2 py-1 shadow-[var(--device-lcd-edge)] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-[var(--focus)]"
        >
          <span
            data-part="light"
            aria-hidden
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{
              backgroundColor: state.playing ? "var(--device-rec)" : "var(--device-meter-off)",
            }}
          />
          <label htmlFor={inputId} className="sr-only">
            Crawl text
          </label>
          <input
            id={inputId}
            data-quiet
            type="text"
            value={state.text}
            onChange={(e) => patch({ text: e.target.value })}
            maxLength={56}
            className="w-full bg-transparent font-mono text-[10px] uppercase tracking-wider text-[var(--device-lcd-ink)] outline-none placeholder:opacity-40"
            placeholder="TYPE TEXT"
          />
        </div>

        {(
          [
            ["box", "Box"],
            ["wrap", "Wrap"],
            ["orb", "Orb"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            data-part="key"
            type="button"
            onClick={() => selectSpace(id)}
            aria-pressed={state.space === id}
            className="cursor-pointer rounded-[5px] bg-[image:var(--device-key-face)] px-2 py-1 font-mono text-[9.5px] uppercase tracking-wider text-[var(--device-key-ink)] shadow-[var(--device-key-shadow)] active:translate-y-px active:shadow-[var(--device-key-shadow-pressed)]"
          >
            <span className="flex items-center gap-1">
              <span
                data-part="light"
                aria-hidden
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor:
                    state.space === id ? "var(--device-hold)" : "var(--device-meter-off)",
                }}
              />
              {label}
            </span>
          </button>
        ))}

        <button
          data-part="key"
          type="button"
          onClick={() => {
            play("press");
            setBank((b) => (b === "space" ? "type" : "space"));
          }}
          className="cursor-pointer rounded-[5px] bg-[image:var(--device-key-face)] px-2 py-1 font-mono text-[9.5px] uppercase tracking-wider text-[var(--device-key-ink)] shadow-[var(--device-key-shadow)] active:translate-y-px active:shadow-[var(--device-key-shadow-pressed)]"
          title="Switch knob bank between Space & Type"
        >
          {bank === "space" ? "Type" : "Space"}
        </button>

        <Link
          href="/title-crawl"
          data-part="key"
          className="rounded-[5px] bg-[image:var(--device-key-face)] px-2 py-1 font-mono text-[9.5px] uppercase tracking-wider text-[var(--device-key-ink)] shadow-[var(--device-key-shadow)] active:translate-y-px active:shadow-[var(--device-key-shadow-pressed)]"
          title="Open full-page playground"
        >
          Full ↗
        </Link>
      </div>

      {/* 4 Motorized Knobs (automatically spring-motor when switching banks!) */}
      <div className="relative z-10 mt-2 grid grid-cols-4 gap-1.5">
        {bank === "space" ? (
          <>
            <Knob
              label="Depth"
              value={state.depth}
              min={0.45}
              max={2.8}
              detents={24}
              format={(v) => `${v.toFixed(1)}×`}
              onChange={(depth) => patch({ depth: Number(depth.toFixed(2)) })}
            />
            <Knob
              label="Lens"
              value={state.lens}
              min={0.48}
              max={2.2}
              detents={24}
              format={(v) => `${Math.round(v * 35)}mm`}
              onChange={(lens) => patch({ lens: Number(lens.toFixed(2)) })}
            />
            {state.space === "orb" ? (
              <>
                <Knob
                  label="Morph X"
                  value={state.ellipseX}
                  min={0.45}
                  max={1.85}
                  detents={24}
                  format={(v) => `${v.toFixed(2)}×`}
                  onChange={(ellipseX) => patch({ ellipseX: Number(ellipseX.toFixed(2)) })}
                />
                <Knob
                  label="Morph Y"
                  value={state.ellipseY}
                  min={0.35}
                  max={1.45}
                  detents={24}
                  format={(v) => `${v.toFixed(2)}×`}
                  onChange={(ellipseY) => patch({ ellipseY: Number(ellipseY.toFixed(2)) })}
                />
              </>
            ) : (
              <>
                <Knob
                  label="Pan"
                  value={state.pan}
                  min={-35}
                  max={35}
                  detents={24}
                  bipolar
                  format={(v) => `${Math.round(v)}°`}
                  onChange={(pan) => patch({ pan: Math.round(pan) })}
                />
                <Knob
                  label="Tilt"
                  value={state.tilt}
                  min={-30}
                  max={30}
                  detents={24}
                  bipolar
                  format={(v) => `${Math.round(v)}°`}
                  onChange={(tilt) => patch({ tilt: Math.round(tilt) })}
                />
              </>
            )}
          </>
        ) : (
          <>
            <Knob
              label="Size"
              value={state.size}
              min={0.55}
              max={1.65}
              detents={24}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(size) => patch({ size: Number(size.toFixed(2)) })}
            />
            <Knob
              label="Speed"
              value={state.speed}
              min={-2.0}
              max={3.0}
              detents={24}
              bipolar
              format={(v) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}×`}
              onChange={(speed) => patch({ speed: Number(speed.toFixed(2)) })}
            />
            <Knob
              label="Track"
              value={state.track}
              min={-0.04}
              max={0.26}
              detents={20}
              format={(v) => `${v.toFixed(2)}`}
              onChange={(track) => patch({ track: Number(track.toFixed(2)) })}
            />
            <Knob
              label="Fog"
              value={state.fog}
              min={0}
              max={1}
              detents={20}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(fog) => patch({ fog: Number(fog.toFixed(2)) })}
            />
          </>
        )}
      </div>
    </div>
  );
}
