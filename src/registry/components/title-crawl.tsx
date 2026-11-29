"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { hostTransport, play } from "@/lib/sound";
import { Knob } from "@/registry/components/knob";

/* ───────────────────────────────────────────────────────────────────────────
 * Perspective Chamber & Morphable Ellipsoid Orb Engine
 *
 * Designed in the Slab player's material language: frosted glass ground,
 * whisper-fine drafting hairlines, a refined amber-gold optical focus plane,
 * and crisp monochrome ink that adapts seamlessly to light and dark themes
 * (with Blueprint yellow+red still selectable in the full-page studio).
 *
 * Three spatial playgrounds sharing one live 3D projection model:
 *   1. Box  — looking inside a gridded 1-point/2-point perspective room with
 *             a draggable optical focus back wall; letters lie directly on the
 *             real 3D receding walls (Right, Floor, Left, Ceiling, or All 4).
 *   2. Wrap — one seamless stream entering huge on the Left wall, folding 90°
 *             across the tiny focus Back wall, and expanding huge out Right.
 *   3. Orb  — a gridded wireframe sphere morphing continuously into an
 *             eclipse / ovoid / disk; letters curve directly onto the surface
 *             via per-glyph orthonormal tangent matrix3d (Outside or Inside).
 * ─────────────────────────────────────────────────────────────────────────── */

export type SpaceMode = "box" | "wrap" | "orb";
export type WallFace = "right" | "floor" | "left" | "ceiling" | "tunnel";
export type OrbView = "outside" | "inside";
export type StudioTheme = "slab" | "dark" | "blueprint";

export interface PlaygroundState {
  text: string;
  space: SpaceMode;
  wall: WallFace;
  orbView: OrbView;
  theme: StudioTheme;
  /** Focus vanishing anchor / perspective-origin (0.14..0.86) */
  focusX: number;
  focusY: number;
  /** Room depth multiplier (0.45..2.8) */
  depth: number;
  /** Camera focal length multiplier — lower = wider dramatic lens (0.48..2.2) */
  lens: number;
  /** Chamber pan / orb yaw (degrees) */
  pan: number;
  /** Chamber tilt / orb pitch (degrees) */
  tilt: number;
  /** Ellipsoid horizontal morph (0.45..1.85) */
  ellipseX: number;
  /** Ellipsoid vertical morph (0.35..1.45) */
  ellipseY: number;
  /** Scroll speed (-2.2..3.0, 0 = freeze) */
  speed: number;
  /** Letter scale (0.55..1.65) */
  size: number;
  /** Letter spacing in em (-0.04..0.26) */
  track: number;
  /** Parallel text rows / latitude bands (1..3) */
  bands: number;
  /** Depth fog intensity (0..1) */
  fog: number;
  /** Guideline divisions (2..8) */
  gridDivs: number;
  /** Show perspective wall / meridian guidelines */
  showGrid: boolean;
  /** Highlight optical focus back wall / horizon ring */
  showFocus: boolean;
  /** Playback state */
  playing: boolean;
}

export const INITIAL_STATE: PlaygroundState = {
  text: "WE ARE OUTSIDE RIGHT NOW",
  space: "box",
  wall: "right",
  orbView: "outside",
  theme: "slab",
  focusX: 0.36,
  focusY: 0.49,
  depth: 1.35,
  lens: 0.9,
  pan: 0,
  tilt: 0,
  ellipseX: 1.38,
  ellipseY: 0.78,
  speed: 0.82,
  size: 1.0,
  track: 0.04,
  bands: 1,
  fog: 0.56,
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
  fogBase: string;
  needleColor: string;
  consoleBg: string;
  consoleBorder: string;
  consoleInk: string;
  consoleMuted: string;
  keyFace: string;
  keyShadow: string;
  inputBg: string;
}

const THEMES: Record<StudioTheme, ThemeTokens> = {
  slab: {
    label: "Glass",
    stageBg: "var(--device-pane-panel)",
    wallFloor: "color-mix(in oklab, var(--ink) 3.4%, transparent)",
    wallCeiling: "color-mix(in oklab, var(--ink) 1.2%, transparent)",
    wallSide: "color-mix(in oklab, var(--ink) 2.1%, transparent)",
    frameStroke: "color-mix(in oklab, var(--ink) 34%, transparent)",
    gridStroke: "color-mix(in oklab, var(--ink) 14%, transparent)",
    gridBackStroke: "color-mix(in oklab, var(--ink) 8%, transparent)",
    focusStroke: "#d99b06",
    focusFill: "color-mix(in oklab, #eab308 6.5%, transparent)",
    focusGlow: "0 0 22px color-mix(in oklab, #eab308 16%, transparent)",
    textInk: "var(--ink)",
    bandWash: "transparent",
    fogBase: "var(--device-pane-panel)",
    needleColor: "var(--device-rec)",
    consoleBg: "color-mix(in oklab, var(--device-pane-panel) 88%, transparent)",
    consoleBorder: "var(--line-strong)",
    consoleInk: "var(--ink)",
    consoleMuted: "color-mix(in oklab, var(--ink) 48%, transparent)",
    keyFace: "var(--device-key-face)",
    keyShadow: "var(--device-key-shadow)",
    inputBg: "color-mix(in oklab, var(--ink) 4%, transparent)",
  },
  dark: {
    label: "Dark",
    stageBg: "#0c0d0f",
    wallFloor: "rgba(255, 255, 255, 0.04)",
    wallCeiling: "rgba(255, 255, 255, 0.015)",
    wallSide: "rgba(255, 255, 255, 0.025)",
    frameStroke: "rgba(244, 244, 246, 0.36)",
    gridStroke: "rgba(244, 244, 246, 0.14)",
    gridBackStroke: "rgba(244, 244, 246, 0.08)",
    focusStroke: "#eab308",
    focusFill: "rgba(234, 179, 8, 0.07)",
    focusGlow: "0 0 32px rgba(234, 179, 8, 0.22)",
    textInk: "#f3f4f6",
    bandWash: "transparent",
    fogBase: "#0c0d0f",
    needleColor: "#e5484d",
    consoleBg: "rgba(15, 16, 19, 0.86)",
    consoleBorder: "rgba(255, 255, 255, 0.11)",
    consoleInk: "#f3f4f6",
    consoleMuted: "rgba(243, 244, 246, 0.46)",
    keyFace: "linear-gradient(180deg, #1d1f24 0%, #15171b 100%)",
    keyShadow: "inset 0 1px 0 rgba(255,255,255,0.08), 0 0 0 1px rgba(0,0,0,0.6), 0 2px 0 0 #070809",
    inputBg: "rgba(255, 255, 255, 0.05)",
  },
  blueprint: {
    label: "Blueprint",
    stageBg: "#f3f2ee",
    wallFloor: "rgba(20, 20, 22, 0.045)",
    wallCeiling: "rgba(20, 20, 22, 0.018)",
    wallSide: "rgba(20, 20, 22, 0.026)",
    frameStroke: "rgba(20, 20, 22, 0.62)",
    gridStroke: "rgba(20, 20, 22, 0.22)",
    gridBackStroke: "rgba(20, 20, 22, 0.12)",
    focusStroke: "#eab308",
    focusFill: "rgba(234, 179, 8, 0.11)",
    focusGlow: "0 0 24px rgba(234, 179, 8, 0.22)",
    textInk: "#dc2626",
    bandWash: "rgba(220, 38, 38, 0.04)",
    fogBase: "#f3f2ee",
    needleColor: "#dc2626",
    consoleBg: "rgba(247, 246, 242, 0.88)",
    consoleBorder: "rgba(20, 20, 22, 0.12)",
    consoleInk: "#141416",
    consoleMuted: "rgba(20, 20, 22, 0.50)",
    keyFace: "linear-gradient(180deg, #ffffff 0%, #efeee9 100%)",
    keyShadow: "inset 0 1px 0 #ffffff, 0 0 0 1px rgba(0,0,0,0.12), 0 2px 0 0 #c6c4bc",
    inputBg: "rgba(20, 20, 22, 0.045)",
  },
};

const ORB_PRESETS = [
  { id: "sphere", label: "Sphere", ellipseX: 1.0, ellipseY: 1.0 },
  { id: "eclipse", label: "Eclipse", ellipseX: 1.56, ellipseY: 0.72 },
  { id: "tall", label: "Ovoid", ellipseX: 0.72, ellipseY: 1.28 },
  { id: "disk", label: "Disk", ellipseX: 1.72, ellipseY: 0.42 },
] as const;

const WALL_FOCUS_DEFAULTS: Record<WallFace, [number, number]> = {
  right: [0.36, 0.49],
  left: [0.64, 0.49],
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

function makeRotMatrix(rx: number, ry: number, rz: number): number[] {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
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

/* ── Wall Drafting Grid SVG & Marquee Strip ─────────────────────────────── */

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
          strokeWidth={1}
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
  fogBase,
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
  fogBase: string;
  onTrackRef: (wall: "left" | "back" | "right", band: number, node: HTMLDivElement | null) => void;
}) {
  const repeatCount = 10;
  const fogPct = Math.round(fog * 74);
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
                fontWeight: 600,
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
      {fogDirection !== "none" && fogPct > 1 && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(${fogDirection}, color-mix(in oklab, ${fogBase} ${fogPct}%, transparent) 0%, transparent 68%)`,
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
  transparentBg?: boolean;
  hudOffsetY?: number;
  className?: string;
}

export function PerspectiveStage({
  state,
  onPatch,
  fullscreen = false,
  transparentBg = false,
  hudOffsetY = 0,
  className = "",
}: PerspectiveStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState({ w: 800, h: 480 });
  const [dragging, setDragging] = useState(false);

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

  const rightTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const leftTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const backTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const floorTrackRef = useRef<HTMLDivElement | null>(null);
  const ceilingTrackRef = useRef<HTMLDivElement | null>(null);
  const measureHorizontalRef = useRef<HTMLSpanElement | null>(null);
  const measureVerticalRef = useRef<HTMLDivElement | null>(null);

  const orbBackGridRef = useRef<SVGPathElement | null>(null);
  const orbFrontGridRef = useRef<SVGPathElement | null>(null);
  const orbFocusRingRef = useRef<SVGPathElement | null>(null);
  const orbRimRef = useRef<SVGPathElement | null>(null);
  const orbGlyphRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const phaseRef = useRef(0);
  const orbSpinRef = useRef({ yaw: 0.25, pitch: -0.26, vyaw: 0, vpitch: 0 });
  const pointerRef = useRef<{
    active: boolean;
    id: number;
    lastX: number;
    lastY: number;
  }>({ active: false, id: -1, lastX: 0, lastY: 0 });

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

  const roomW = Math.max(160, Math.round(boxSize.w * (fullscreen ? 0.84 : 0.92)));
  const roomH = Math.max(
    90,
    Math.round(boxSize.h * (fullscreen ? (hudOffsetY !== 0 ? 0.64 : 0.82) : 0.88)),
  );
  const baseUnit = Math.min(roomW, roomH);
  const depthPx = Math.max(120, Math.round(baseUnit * state.depth));
  const lensPx = Math.max(140, Math.round(baseUnit * state.lens));

  const wallFontSize = Math.round(
    (roomH / Math.max(1, state.bands * 1.15)) * 0.44 * state.size,
  );
  const verticalFontSize = Math.round(roomW * 0.086 * state.size);

  const orbSlots = useMemo(() => {
    const basePhrase = `${cleanText} · `;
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

  // Unified 60fps loop driving both Chamber marquee walls and Orb curving glyphs + wireframe SVG
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const { w, h } = sizeRef.current;
      const yOff = hudOffsetRef.current;
      const rW = Math.max(160, Math.round(w * (fullscreen ? 0.84 : 0.92)));
      const rH = Math.max(90, Math.round(h * (fullscreen ? (yOff !== 0 ? 0.64 : 0.82) : 0.88)));
      const unit = Math.min(rW, rH);
      const dPx = Math.max(120, Math.round(unit * st.depth));

      if (st.playing) {
        phaseRef.current += dt * st.speed;
      }

      if (st.space === "box" || st.space === "wrap") {
        const cycleW = Math.max(80, measureHorizontalRef.current?.offsetWidth ?? 320);
        const pxPhase = phaseRef.current * 140;

        const setRow = (el: HTMLDivElement | null, shiftPx: number) => {
          if (!el) return;
          const wrapped = mod(shiftPx, cycleW);
          el.style.transform = `translate3d(${(wrapped - cycleW).toFixed(2)}px, 0, 0)`;
        };

        for (let b = 0; b < st.bands; b++) {
          const dir = st.bands > 1 && b % 2 === 1 ? -0.82 : 1;
          const p = pxPhase * dir + b * (cycleW * 0.37);
          if (st.space === "wrap") {
            setRow(leftTrackRefs.current[b], p);
            setRow(backTrackRefs.current[b], p - dPx);
            setRow(rightTrackRefs.current[b], p - dPx - rW);
          } else {
            setRow(rightTrackRefs.current[b], p);
            setRow(leftTrackRefs.current[b], -p);
          }
        }

        const cycleH = Math.max(60, measureVerticalRef.current?.offsetHeight ?? 200);
        if (floorTrackRef.current) {
          const vPhase = mod(-phaseRef.current * 92, cycleH);
          floorTrackRef.current.style.transform = `translate3d(0, ${(vPhase - cycleH).toFixed(2)}px, 0)`;
        }
        if (ceilingTrackRef.current) {
          const cPhase = mod(phaseRef.current * 92, cycleH);
          ceilingTrackRef.current.style.transform = `translate3d(0, ${(cPhase - cycleH).toFixed(2)}px, 0)`;
        }
      }

      if (st.space === "orb") {
        const spin = orbSpinRef.current;
        if (!pointerRef.current.active) {
          spin.yaw += spin.vyaw * dt;
          spin.pitch = clamp(spin.pitch + spin.vpitch * dt, -1.22, 1.22);
          spin.vyaw *= Math.exp(-3.8 * dt);
          spin.vpitch *= Math.exp(-3.8 * dt);
        }

        const isInside = st.orbView === "inside";
        const baseR = Math.min(w, h) * (isInside ? 0.56 : yOff !== 0 ? 0.3 : 0.35);
        const Rx = baseR * st.ellipseX;
        const Ry = baseR * st.ellipseY;
        const Rz = baseR * Math.sqrt(st.ellipseX * 0.8 + 0.2);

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

        let backD = "";
        let frontD = "";
        let focusD = "";
        let rimD = "";

        if (st.showGrid) {
          const latCount = Math.max(3, st.gridDivs + 1);
          const lonCount = Math.max(4, st.gridDivs * 2);
          const STEPS = 52;

          for (let li = 1; li < latCount; li++) {
            const lat = (li / latCount - 0.5) * Math.PI * 0.88;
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

        const angularScale = clamp(1 + st.track * 1.4, 0.72, 1.0);
        const surfaceLift = isInside ? 0.985 : 1.018;

        for (let idx = 0; idx < orbGlyphRefs.current.length; idx++) {
          const span = orbGlyphRefs.current[idx];
          if (!span) continue;
          const slot = orbSlots[idx];
          if (!slot || slot.ch === " ") {
            span.style.opacity = "0";
            continue;
          }

          const lat = slot.lat;
          const cLat = Math.cos(lat);
          const sLat = Math.sin(lat);
          const table = getArcTable(lat);

          const bandSpeedMul = slot.bandIdx % 2 === 1 ? -0.72 : 1;
          const baseFrac =
            (slot.charIdx / slot.ringLen) * angularScale +
            phaseRef.current * 0.11 * bandSpeedMul +
            slot.bandIdx * 0.21;
          const th = thetaForArcFraction(table, isInside ? 0.5 - baseFrac : baseFrac);

          const sTh = Math.sin(th);
          const cTh = Math.cos(th);

          const p0: Vec3 = [
            Rx * surfaceLift * sTh * cLat,
            Ry * surfaceLift * sLat,
            Rz * surfaceLift * cTh * cLat,
          ];

          const dTheta: Vec3 = [Rx * cTh * cLat, 0, -Rz * sTh * cLat];
          const dPhi: Vec3 = [-Rx * sTh * sLat, Ry * cLat, -Rz * cTh * sLat];

          let T0 = normalize3(dTheta);
          let N0 = normalize3(cross3(T0, dPhi));
          const B0 = normalize3(cross3(N0, T0));

          if (isInside) {
            T0 = [-T0[0], -T0[1], -T0[2]];
            N0 = [-N0[0], -N0[1], -N0[2]];
          }

          const p = mulMat3(Rmat, p0);
          const T = mulMat3(Rmat, T0);
          const B = mulMat3(Rmat, B0);
          const N = mulMat3(Rmat, N0);
          const pz = p[2] + zCenter;

          if (pz > fov - 65) {
            span.style.opacity = "0";
            continue;
          }

          const frontness = clamp((p[2] + Rz) / (2 * Rz), 0, 1);
          let op = 1;
          if (isInside) {
            const facing = N[2];
            if (facing <= -0.08) {
              op = 0;
            } else {
              const edgeFade = clamp((facing + 0.08) / 0.32, 0, 1);
              const depthFade = 1 - st.fog * (1 - frontness) * 0.72;
              op = edgeFade * depthFade;
            }
          } else {
            const backFloor = Math.max(0.08, 0.34 * (1 - st.fog * 0.78));
            op = backFloor + Math.pow(frontness, 1.65) * (1 - backFloor);
          }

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
      const nextLens = clamp(stateRef.current.lens + e.deltaY * 0.0012, 0.48, 2.2);
      onPatch({ lens: Number(nextLens.toFixed(2)) });
    },
    [fullscreen, onPatch],
  );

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
    (state.orbView === "inside" ? 0.56 : hudOffsetY !== 0 ? 0.3 : 0.35);
  const orbFov = Math.max(
    orbBaseR * Math.sqrt(state.ellipseX * 0.8 + 0.2) * (state.orbView === "inside" ? 1.52 : 1.65),
    baseUnit * state.lens,
  );
  const orbGlyphFontSize = Math.round(
    orbBaseR * 0.27 * state.size * 2 * (state.bands === 3 ? 0.78 : state.bands === 2 ? 0.88 : 1),
  );
  const vertFogPct = Math.round(state.fog * 78);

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
        background: transparentBg ? "transparent" : theme.stageBg,
        perspective: `${state.space === "orb" ? Math.round(orbFov) : lensPx}px`,
        perspectiveOrigin: `${(state.focusX * 100).toFixed(2)}% calc(${(state.focusY * 100).toFixed(2)}% + ${hudOffsetY}px)`,
      }}
    >
      {/* Hidden offscreen rulers for sub-pixel seamless marquee loops */}
      <span
        ref={measureHorizontalRef}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-pre"
        style={{
          fontSize: `${wallFontSize}px`,
          fontWeight: 600,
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
          fontWeight: 600,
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
          {/* BACK WALL — OPTICAL FOCUS PLANE (z = -depthPx) */}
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
                ? `inset 0 0 0 1.75px ${theme.focusStroke}, ${theme.focusGlow}`
                : state.showGrid
                  ? `inset 0 0 0 1px ${theme.frameStroke}`
                  : "none",
            }}
          >
            <WallGridSvg
              divs={state.gridDivs}
              stroke={
                state.showFocus
                  ? "color-mix(in oklab, #eab308 20%, transparent)"
                  : theme.gridBackStroke
              }
              frameStroke={theme.frameStroke}
              showGrid={state.showGrid}
              isBack
            />
            {state.showFocus && (
              <svg
                aria-hidden
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <line
                  x1={47.5}
                  y1={50}
                  x2={52.5}
                  y2={50}
                  stroke={theme.focusStroke}
                  strokeWidth={1.1}
                  vectorEffect="non-scaling-stroke"
                  opacity={0.75}
                />
                <line
                  x1={50}
                  y1={46.5}
                  x2={50}
                  y2={53.5}
                  stroke={theme.focusStroke}
                  strokeWidth={1.1}
                  vectorEffect="non-scaling-stroke"
                  opacity={0.75}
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
                fogBase={theme.fogBase}
                onTrackRef={handleTrackRef}
              />
            )}
          </div>

          {/* RIGHT RECEDING WALL */}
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
                fogBase={theme.fogBase}
                onTrackRef={handleTrackRef}
              />
            )}
          </div>

          {/* LEFT RECEDING WALL */}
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
                fogBase={theme.fogBase}
                onTrackRef={handleTrackRef}
              />
            )}
          </div>

          {/* FLOOR WALL */}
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
                      fontWeight: 600,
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
                {vertFogPct > 1 && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `linear-gradient(to bottom, color-mix(in oklab, ${theme.fogBase} ${vertFogPct}%, transparent) 0%, transparent 64%)`,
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
                      fontWeight: 600,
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
                {vertFogPct > 1 && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `linear-gradient(to top, color-mix(in oklab, ${theme.fogBase} ${vertFogPct}%, transparent) 0%, transparent 64%)`,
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
                boxShadow: `inset 0 0 0 1px ${theme.frameStroke}`,
              }}
            />
          )}
        </div>
      )}

      {/* ── SPACE 3: MORPHABLE GRIDDED ELLIPSOID ORB (OUTSIDE & INSIDE) ── */}
      {state.space === "orb" && (
        <>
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
              strokeDasharray="2.5 3.5"
            />
            <path
              ref={orbRimRef}
              fill={theme.focusFill}
              stroke={theme.focusStroke}
              strokeWidth={1.3}
              strokeDasharray="3.5 3"
            />
            <path
              ref={orbFrontGridRef}
              fill="none"
              stroke={theme.gridStroke}
              strokeWidth={1}
            />
            <path
              ref={orbFocusRingRef}
              fill="none"
              stroke={theme.focusStroke}
              strokeWidth={1.75}
            />
          </svg>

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
                  fontWeight: 600,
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
 * BESPOKE SLAB TAPE-RULER SLIDER
 *
 * Matches the Slab player's red-needle tape ruler: hairline baseline, subtle
 * graduated tick marks, crisp 2px vertical needle, and tabular-nums readout.
 * ─────────────────────────────────────────────────────────────────────────── */

function RulerSlider({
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
  const pct = clamp(((value - min) / (max - min)) * 100, 0, 100);
  const lastStepRef = useRef(value);

  const handleChange = (next: number) => {
    if (Math.abs(next - lastStepRef.current) >= step * 1.5) {
      lastStepRef.current = next;
      play("tick");
    }
    onChange(next);
  };

  return (
    <label className="group flex cursor-pointer flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span
          className="font-mono text-[9.5px] uppercase tracking-[0.09em]"
          style={{ color: theme.consoleMuted }}
        >
          {label}
        </span>
        <span
          className="font-mono text-[10.5px] font-medium tabular-nums"
          style={{ color: theme.consoleInk }}
        >
          {display}
        </span>
      </div>

      {/* Slab-style graduated ruler with vertical needle playhead */}
      <div className="relative flex h-5 items-center">
        {/* Baseline hairline */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2"
          style={{ background: theme.consoleBorder }}
        />
        {/* Graduated ticks */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-between"
        >
          {Array.from({ length: 13 }, (_, i) => (
            <span
              key={i}
              className="w-px"
              style={{
                height: i % 4 === 0 ? "7px" : "3.5px",
                background: theme.consoleBorder,
              }}
            />
          ))}
        </div>
        {/* Crisp vertical playhead needle (matches Slab tape playhead) */}
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 h-4 w-[1.5px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: `${pct}%`,
            background: theme.needleColor,
          }}
        >
          <span
            className="absolute -top-[2px] left-1/2 h-[3.5px] w-[3.5px] -translate-x-1/2 rounded-full"
            style={{ background: theme.needleColor }}
          />
        </div>
        {/* Accessible native range overlay */}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => handleChange(parseFloat(e.target.value))}
          className="relative z-10 h-5 w-full cursor-pointer opacity-0"
        />
      </div>
    </label>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
 * FULL-PAGE STANDALONE STUDIO (/title-crawl)
 *
 * Styled as the Slab expanded to fill the viewport: frosted glass stage,
 * quiet top gallery header, hairline bottom instrument tray with tape-ruler
 * needle faders, and live Glass / Dark / Blueprint finish switching.
 * ─────────────────────────────────────────────────────────────────────────── */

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

  const textBtn = (active: boolean) => ({
    color: active ? theme.consoleInk : theme.consoleMuted,
    fontWeight: active ? 500 : 400,
  });

  const modeCaption =
    state.space === "box"
      ? `${state.wall} wall`
      : state.space === "wrap"
        ? "3-wall wrap"
        : `orb · ${state.orbView}`;

  return (
    <main
      className="fixed inset-0 overflow-hidden"
      style={{ background: theme.stageBg, color: theme.consoleInk }}
    >
      {/* Full-bleed 3D Glass Stage */}
      <PerspectiveStage
        state={state}
        onPatch={patch}
        fullscreen
        hudOffsetY={showHud ? -52 : 0}
        className="h-full w-full"
      />

      {/* Quiet Top Gallery Header (matches the Slab site header) */}
      <header
        className="fixed inset-x-0 top-0 z-30 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 backdrop-blur-md sm:px-7"
        style={{
          background: theme.consoleBg,
          borderBottom: `1px solid ${theme.consoleBorder}`,
        }}
      >
        <div className="flex items-center gap-3 text-xs">
          <Link
            href="/"
            className="transition-opacity hover:opacity-70"
            style={{ color: theme.consoleMuted }}
          >
            ← Player
          </Link>
          <span aria-hidden className="h-3 w-px" style={{ background: theme.consoleBorder }} />
          <Link
            href="/c/title-crawl"
            className="font-medium tracking-tight transition-opacity hover:opacity-75"
            style={{ color: theme.consoleInk }}
          >
            Title Crawl
          </Link>
          <span
            className="hidden font-mono text-[10px] uppercase tracking-[0.08em] sm:inline"
            style={{ color: theme.consoleMuted }}
          >
            {modeCaption}
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-3.5 text-xs">
          {/* Studio Finish */}
          <div className="flex items-center gap-2.5">
            {(["slab", "dark", "blueprint"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  play("tick");
                  patch({ theme: t });
                }}
                className="cursor-pointer flex items-center gap-1.5 transition-opacity hover:opacity-80"
                style={textBtn(state.theme === t)}
              >
                {state.theme === t && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: theme.needleColor }}
                  />
                )}
                {THEMES[t].label}
              </button>
            ))}
          </div>

          <span aria-hidden className="h-3 w-px" style={{ background: theme.consoleBorder }} />

          <button
            type="button"
            onClick={() => {
              play("press");
              patch({ showGrid: !state.showGrid });
            }}
            className="cursor-pointer flex items-center gap-1.5 transition-opacity hover:opacity-80"
            style={textBtn(state.showGrid)}
          >
            <span
              aria-hidden
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: state.showGrid ? theme.consoleInk : theme.consoleBorder }}
            />
            Grid
          </button>

          <button
            type="button"
            onClick={() => {
              play("press");
              patch({ showFocus: !state.showFocus });
            }}
            className="cursor-pointer flex items-center gap-1.5 transition-opacity hover:opacity-80"
            style={textBtn(state.showFocus)}
          >
            <span
              aria-hidden
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: state.showFocus ? theme.focusStroke : theme.consoleBorder }}
            />
            Focus
          </button>

          <button
            type="button"
            onClick={() => {
              play("press");
              setState((prev) => ({ ...INITIAL_STATE, text: prev.text, theme: prev.theme }));
            }}
            className="cursor-pointer transition-opacity hover:opacity-80"
            style={{ color: theme.consoleMuted }}
            title="Reset view (R)"
          >
            Reset
          </button>

          <button
            type="button"
            onClick={() => setShowHud((v) => !v)}
            className="cursor-pointer transition-opacity hover:opacity-80"
            style={textBtn(!showHud)}
            title="Hide or show console (H)"
          >
            {showHud ? "Hide" : "Controls"}
          </button>
        </nav>
      </header>

      {/* Bottom Slab Glass Instrument Console */}
      {showHud && (
        <section
          aria-label="Perspective studio controls"
          className="fixed inset-x-0 bottom-0 z-30 backdrop-blur-md"
          style={{
            background: theme.consoleBg,
            borderTop: `1px solid ${theme.consoleBorder}`,
          }}
        >
          <div className="mx-auto max-w-5xl space-y-3 px-5 py-3.5 sm:px-7 sm:py-4">
            {/* Row 1: Hairline Copy Input + Transport + Space Switcher + Contextual Sub-mode */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex min-w-[200px] flex-1 items-center gap-2 rounded-md px-2.5 py-1.5"
                style={{
                  background: theme.inputBg,
                  border: `1px solid ${theme.consoleBorder}`,
                }}
              >
                <span
                  aria-hidden
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{
                    background: state.playing ? theme.needleColor : theme.consoleMuted,
                  }}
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
                  className="w-full bg-transparent font-mono text-[11px] uppercase tracking-[0.08em] outline-none"
                  style={{ color: theme.consoleInk }}
                />
                <button
                  type="button"
                  onClick={() => {
                    play("press");
                    patch({ playing: !state.playing });
                  }}
                  className="shrink-0 cursor-pointer font-mono text-[10px] uppercase tracking-wider transition-opacity hover:opacity-75"
                  style={{ color: theme.consoleMuted }}
                  title="Play / Pause (Space)"
                >
                  {state.playing ? "Pause" : "Play"}
                </button>
              </div>

              {/* Space Selector */}
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ["box", "Box"],
                    ["wrap", "Wrap"],
                    ["orb", "Orb"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectSpace(id)}
                    className="cursor-pointer flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.07em] transition-transform active:translate-y-px"
                    style={{
                      backgroundImage: theme.keyFace,
                      boxShadow: theme.keyShadow,
                      color: theme.consoleInk,
                    }}
                  >
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        background:
                          state.space === id ? theme.focusStroke : theme.consoleBorder,
                      }}
                    />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Row 2: Contextual Wall / Orb Morph Controls + Bank Selector */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-y py-2 text-[11px]"
              style={{ borderColor: theme.consoleBorder }}
            >
              <div className="flex flex-wrap items-center gap-3">
                {state.space === "box" && (
                  <>
                    <span
                      className="font-mono text-[9.5px] uppercase tracking-[0.1em]"
                      style={{ color: theme.consoleMuted }}
                    >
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
                        className="cursor-pointer flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider transition-opacity hover:opacity-80"
                        style={textBtn(state.wall === id)}
                      >
                        {state.wall === id && (
                          <span
                            aria-hidden
                            className="h-1 w-1 rounded-full"
                            style={{ background: theme.focusStroke }}
                          />
                        )}
                        {label}
                      </button>
                    ))}
                  </>
                )}

                {state.space === "wrap" && (
                  <span
                    className="font-mono text-[10px] uppercase tracking-[0.07em]"
                    style={{ color: theme.consoleMuted }}
                  >
                    Continuous 3-wall belt · drag anywhere to shift optical focus
                  </span>
                )}

                {state.space === "orb" && (
                  <>
                    <span
                      className="font-mono text-[9.5px] uppercase tracking-[0.1em]"
                      style={{ color: theme.consoleMuted }}
                    >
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
                        className="cursor-pointer flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider transition-opacity hover:opacity-80"
                        style={textBtn(state.orbView === v)}
                      >
                        {state.orbView === v && (
                          <span
                            aria-hidden
                            className="h-1 w-1 rounded-full"
                            style={{ background: theme.focusStroke }}
                          />
                        )}
                        {v}
                      </button>
                    ))}
                    <span aria-hidden className="h-3 w-px" style={{ background: theme.consoleBorder }} />
                    <span
                      className="font-mono text-[9.5px] uppercase tracking-[0.1em]"
                      style={{ color: theme.consoleMuted }}
                    >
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
                          className="cursor-pointer flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider transition-opacity hover:opacity-80"
                          style={textBtn(active)}
                        >
                          {active && (
                            <span
                              aria-hidden
                              className="h-1 w-1 rounded-full"
                              style={{ background: theme.needleColor }}
                            />
                          )}
                          {p.label}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>

              <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.08em]">
                <button
                  type="button"
                  onClick={() => {
                    play("tick");
                    setDockTab("space");
                  }}
                  className="cursor-pointer transition-opacity hover:opacity-80"
                  style={textBtn(dockTab === "space")}
                >
                  01 Space
                </button>
                <button
                  type="button"
                  onClick={() => {
                    play("tick");
                    setDockTab("type");
                  }}
                  className="cursor-pointer transition-opacity hover:opacity-80"
                  style={textBtn(dockTab === "type")}
                >
                  02 Type
                </button>
              </div>
            </div>

            {/* Row 3: Slab Tape-Ruler Needle Sliders */}
            {dockTab === "space" ? (
              <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-5">
                <RulerSlider
                  label="Depth"
                  value={state.depth}
                  min={0.45}
                  max={2.8}
                  step={0.05}
                  display={`${state.depth.toFixed(2)}×`}
                  onChange={(depth) => patch({ depth })}
                  theme={theme}
                />
                <RulerSlider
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
                    <RulerSlider
                      label="Ellipse X"
                      value={state.ellipseX}
                      min={0.45}
                      max={1.85}
                      step={0.02}
                      display={`${state.ellipseX.toFixed(2)}×`}
                      onChange={(ellipseX) => patch({ ellipseX })}
                      theme={theme}
                    />
                    <RulerSlider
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
                    <RulerSlider
                      label="Pan"
                      value={state.pan}
                      min={-35}
                      max={35}
                      step={1}
                      display={`${state.pan > 0 ? "+" : ""}${state.pan}°`}
                      onChange={(pan) => patch({ pan })}
                      theme={theme}
                    />
                    <RulerSlider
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
                <RulerSlider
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
              <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-5">
                <RulerSlider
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
                <RulerSlider
                  label="Size"
                  value={state.size}
                  min={0.55}
                  max={1.65}
                  step={0.02}
                  display={`${Math.round(state.size * 100)}%`}
                  onChange={(size) => patch({ size })}
                  theme={theme}
                />
                <RulerSlider
                  label="Tracking"
                  value={state.track}
                  min={-0.04}
                  max={0.26}
                  step={0.01}
                  display={`${state.track >= 0 ? "+" : "−"}${Math.abs(state.track).toFixed(2)}em`}
                  onChange={(track) => patch({ track })}
                  theme={theme}
                />
                <RulerSlider
                  label="Bands"
                  value={state.bands}
                  min={1}
                  max={3}
                  step={1}
                  display={`${state.bands} ${state.bands === 1 ? "row" : "rows"}`}
                  onChange={(bands) => patch({ bands })}
                  theme={theme}
                />
                <RulerSlider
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
 * COMPACT STUDY & SLAB-NATIVE DISPLAY (Rendered on / Slab Player & /c/title-crawl)
 *
 * Inside the Slab player (player: variant):
 *   - Plate, bezel, and knob deck dissolve cleanly so the 3D gridded chamber
 *     and morphable orb float directly across the entire frosted Slab glass
 *     just like Visualizer — with one whisper-quiet hairline control bar
 *     along the bottom and full sync with the Slab's hardware Play/Pause dial.
 *
 * Outside the Slab player (/c/title-crawl & Anatomy):
 *   - Machined aluminum plate, recessed bezel, live text LCD, space/bank keys,
 *     and four real knurled motorized Knob controls.
 * ─────────────────────────────────────────────────────────────────────────── */

export default function TitleCrawlDemo() {
  const [state, setState] = useState<PlaygroundState>(INITIAL_STATE);
  const [bank, setBank] = useState<"space" | "type">("space");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const slabInputId = useId();

  const patch = useCallback((p: Partial<PlaygroundState>) => {
    setState((prev) => ({ ...prev, ...p }));
  }, []);

  // Follow the Slab player's central Play / Pause hardware dial seamlessly
  useEffect(() => {
    const root = rootRef.current;
    const host = root?.closest("[data-transport]");
    if (!host) return;
    const sync = () => {
      const tr = hostTransport(root);
      setState((prev) => ({ ...prev, playing: tr !== "pause" && tr !== "stop" }));
    };
    const observer = new MutationObserver(sync);
    observer.observe(host, { attributes: true, attributeFilter: ["data-transport"] });
    return () => observer.disconnect();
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
      ref={rootRef}
      className="@container mx-auto w-full max-w-[490px] select-none player:absolute player:inset-5 player:flex player:w-auto player:max-w-none player:flex-col"
    >
      <div
        data-part="plate"
        className="relative flex w-full flex-col rounded-[16px] bg-[image:var(--device-body)] p-2.5 shadow-[var(--device-body-edge)] sm:p-3 player:h-full player:flex-1 player:p-0"
      >
        <div className="device-grain pointer-events-none absolute inset-0 rounded-[inherit]" />

        {/* 3D Perspective Chamber / Morphable Orb Stage */}
        <div
          data-part="bezel"
          className="relative overflow-hidden rounded-[10px] bg-[var(--device-rim)] p-1 shadow-[var(--device-rim-edge)] player:flex player:min-h-0 player:flex-1 player:flex-col player:rounded-none player:p-0"
        >
          <div
            data-part="screen"
            className="relative h-[132px] w-full overflow-hidden rounded-[7px] bg-[var(--device-pane-panel)] sm:h-[140px] player:h-auto player:min-h-0 player:flex-1 player:rounded-none player:bg-transparent"
          >
            <PerspectiveStage
              state={state}
              onPatch={patch}
              transparentBg
              className="h-full w-full"
            />
          </div>
          <div
            data-part="glass"
            aria-hidden
            className="pointer-events-none absolute inset-1 rounded-[7px] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] player:hidden"
          />
        </div>

        {/* SLAB-ONLY WHISPER-QUIET GLASS STRIP (sits seamlessly above the Slab's red tape ruler) */}
        <div className="hidden items-center justify-between gap-3 pt-2.5 text-ink player:flex">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              aria-hidden
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{
                backgroundColor: state.playing ? "var(--device-rec)" : "var(--device-meter-off)",
              }}
            />
            <label htmlFor={slabInputId} className="sr-only">
              Crawl text
            </label>
            <input
              id={slabInputId}
              data-quiet
              type="text"
              value={state.text}
              onChange={(e) => patch({ text: e.target.value })}
              maxLength={56}
              placeholder="TYPE TEXT"
              className="w-full max-w-[260px] truncate bg-transparent font-mono text-[10.5px] uppercase tracking-[0.09em] text-ink/70 outline-none transition-colors focus:text-ink"
            />
          </div>

          <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] uppercase tracking-[0.08em]">
            {(
              [
                ["box", "Box"],
                ["wrap", "Wrap"],
                ["orb", "Orb"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => selectSpace(id)}
                aria-pressed={state.space === id}
                className={`cursor-pointer flex items-center gap-1.5 transition-colors ${
                  state.space === id ? "text-ink" : "text-ink/40 hover:text-ink/75"
                }`}
              >
                {state.space === id && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: "#d99b06" }}
                  />
                )}
                {label}
              </button>
            ))}

            {state.space === "orb" && (
              <button
                type="button"
                onClick={() => {
                  play("press");
                  patch({ orbView: state.orbView === "outside" ? "inside" : "outside" });
                }}
                className="cursor-pointer text-ink/55 transition-colors hover:text-ink"
              >
                {state.orbView === "outside" ? "Inside" : "Outside"}
              </button>
            )}

            <span aria-hidden className="h-2.5 w-px bg-(--line-strong)" />

            <Link
              href="/title-crawl"
              className="text-ink/55 transition-colors hover:text-ink"
              title="Open full-page Perspective Studio"
            >
              Studio ↗
            </Link>
          </div>
        </div>

        {/* DETAIL-PAGE HARDWARE DECK (hidden inside Slab player so the glass breathes edge-to-edge) */}
        <div className="relative z-10 mt-2 flex flex-wrap items-center gap-1 player:hidden">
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
            title="Open full-page studio"
          >
            Studio ↗
          </Link>
        </div>

        {/* 4 Motorized Knobs (detail page & anatomy) */}
        <div className="relative z-10 mt-2 grid grid-cols-4 gap-1.5 player:hidden">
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
    </div>
  );
}
