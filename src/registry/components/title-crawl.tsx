"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createSpring, focusQuietly, springs, type Spring } from "@/design-system";
import { hostTransport, play } from "@/lib/sound";

/* ───────────────────────────────────────────────────────────────────────────
 * Title Crawl — Six 3D Spatial Typography Playgrounds
 *
 * Regions of one Slab glass ground parted by 1px hairlines:
 *   - Top path bar: breadcrumb + live copy input
 *   - Left flush 3D stage:
 *       1. Box    — real CSS preserve-3d gridded chamber + Leica focus brackets
 *       2. 3-Wall — continuous 90° miter belt (Left → Back → Right)
 *       3. Orb    — morphable wireframe ellipsoid (Outside & Inside)
 *       4. Helix  — 3D spiral corkscrew tunnel with tapering vortex coils
 *       5. Drum   — curved architectural rotunda / spinning column (Out & In)
 *       6. Wave   — undulating 3D sinusoidal perspective terrain (Floor/Wall/Ribbon)
 *   - Right control rail: spring-gliding blue accent bar (`springs.snappy`)
 *   - Bottom footer: tactile physical keycaps (`↑ ↓ ← → space`) + red readout
 * ─────────────────────────────────────────────────────────────────────────── */

export type SpaceMode = "box" | "wrap" | "orb" | "helix" | "drum" | "wave";
export type WallFace = "right" | "floor" | "left" | "ceiling" | "tunnel";
export type OrbView = "outside" | "inside";
export type WaveOrient = "floor" | "wall" | "ribbon";
export type StudioTheme = "slab" | "dark" | "blueprint";

export interface PlaygroundState {
  text: string;
  space: SpaceMode;
  wall: WallFace;
  orbView: OrbView;
  waveOrient: WaveOrient;
  theme: StudioTheme;
  /** Focus vanishing anchor / perspective-origin (0.14..0.86) */
  focusX: number;
  focusY: number;
  /** Room / tunnel depth multiplier (0.45..2.8) */
  depth: number;
  /** Camera focal length multiplier — lower = wider dramatic lens (0.48..2.2) */
  lens: number;
  /** Chamber pan / 3D yaw (degrees) */
  pan: number;
  /** Chamber tilt / 3D pitch (degrees) */
  tilt: number;
  /** Ellipsoid / drum horizontal morph (0.45..1.85) */
  ellipseX: number;
  /** Ellipsoid vertical morph (0.35..1.45) */
  ellipseY: number;
  /** Helix spiral turns (1.2..4.5) */
  helixTurns: number;
  /** Helix conical vortex taper (0..0.78) */
  helixTaper: number;
  /** Wave amplitude (0..1) */
  waveAmp: number;
  /** Wave ripples / frequency (1..4) */
  waveFreq: number;
  /** Scroll speed (-2.2..3.0, 0 = freeze) */
  speed: number;
  /** Letter scale (0.55..1.65) */
  size: number;
  /** Letter spacing in em (-0.04..0.26) */
  track: number;
  /** Parallel text rows / coils / tiers (1..3) */
  bands: number;
  /** Depth fog intensity (0..1) */
  fog: number;
  /** Guideline divisions (2..8) */
  gridDivs: number;
  /** Show perspective wall / wireframe guidelines */
  showGrid: boolean;
  /** Highlight optical focus plane / horizon reticle */
  showFocus: boolean;
  /** Playback state */
  playing: boolean;
}

export const INITIAL_STATE: PlaygroundState = {
  text: "WE ARE OUTSIDE RIGHT NOW",
  space: "box",
  wall: "right",
  orbView: "outside",
  waveOrient: "floor",
  theme: "slab",
  focusX: 0.36,
  focusY: 0.49,
  depth: 1.35,
  lens: 0.9,
  pan: 0,
  tilt: 0,
  ellipseX: 1.38,
  ellipseY: 0.78,
  helixTurns: 2.6,
  helixTaper: 0.46,
  waveAmp: 0.56,
  waveFreq: 2.0,
  speed: 0.82,
  size: 1.0,
  track: 0.04,
  bands: 1,
  fog: 0.54,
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
}

const THEMES: Record<StudioTheme, ThemeTokens> = {
  slab: {
    label: "Glass",
    stageBg: "var(--device-pane-panel)",
    wallFloor: "color-mix(in oklab, var(--ink) 2.8%, transparent)",
    wallCeiling: "color-mix(in oklab, var(--ink) 0.9%, transparent)",
    wallSide: "color-mix(in oklab, var(--ink) 1.7%, transparent)",
    frameStroke: "color-mix(in oklab, var(--ink) 17%, transparent)",
    gridStroke: "color-mix(in oklab, var(--ink) 9%, transparent)",
    gridBackStroke: "color-mix(in oklab, var(--ink) 6%, transparent)",
    focusStroke: "var(--device-rec)",
    focusFill: "transparent",
    focusGlow: "none",
    textInk: "var(--ink)",
    bandWash: "transparent",
    fogBase: "var(--device-pane-panel)",
  },
  dark: {
    label: "Dark",
    stageBg: "#0c0d0f",
    wallFloor: "rgba(255, 255, 255, 0.032)",
    wallCeiling: "rgba(255, 255, 255, 0.01)",
    wallSide: "rgba(255, 255, 255, 0.02)",
    frameStroke: "rgba(244, 244, 246, 0.20)",
    gridStroke: "rgba(244, 244, 246, 0.095)",
    gridBackStroke: "rgba(244, 244, 246, 0.06)",
    focusStroke: "#e5484d",
    focusFill: "transparent",
    focusGlow: "none",
    textInk: "#f3f4f6",
    bandWash: "transparent",
    fogBase: "#0c0d0f",
  },
  blueprint: {
    label: "Blueprint",
    stageBg: "#f3f2ee",
    wallFloor: "rgba(20, 20, 22, 0.045)",
    wallCeiling: "rgba(20, 20, 22, 0.018)",
    wallSide: "rgba(20, 20, 22, 0.026)",
    frameStroke: "rgba(20, 20, 22, 0.55)",
    gridStroke: "rgba(20, 20, 22, 0.20)",
    gridBackStroke: "rgba(20, 20, 22, 0.11)",
    focusStroke: "#eab308",
    focusFill: "rgba(234, 179, 8, 0.11)",
    focusGlow: "0 0 24px rgba(234, 179, 8, 0.22)",
    textInk: "#dc2626",
    bandWash: "rgba(220, 38, 38, 0.04)",
    fogBase: "#f3f2ee",
  },
};

const ORB_PRESETS = [
  { id: "sphere", label: "Sphere", ellipseX: 1.0, ellipseY: 1.0 },
  { id: "eclipse", label: "Eclipse", ellipseX: 1.56, ellipseY: 0.72 },
  { id: "ovoid", label: "Ovoid", ellipseX: 0.72, ellipseY: 1.28 },
  { id: "disk", label: "Disk", ellipseX: 1.72, ellipseY: 0.42 },
] as const;

const SPACES: readonly SpaceMode[] = ["box", "wrap", "orb", "helix", "drum", "wave"];
const WALLS: readonly WallFace[] = ["right", "floor", "left", "ceiling", "tunnel"];
const WAVE_ORIENTS: readonly WaveOrient[] = ["floor", "wall", "ribbon"];

const SPACE_LABELS: Record<SpaceMode, string> = {
  box: "Box",
  wrap: "3-Wall",
  orb: "Orb",
  helix: "Helix",
  drum: "Drum",
  wave: "Wave",
};

const WALL_LABELS: Record<WallFace, string> = {
  right: "Right",
  floor: "Floor",
  left: "Left",
  ceiling: "Ceiling",
  tunnel: "All 4",
};

const WAVE_LABELS: Record<WaveOrient, string> = {
  floor: "Floor",
  wall: "Wall",
  ribbon: "Ribbon",
};

const WALL_FOCUS_DEFAULTS: Record<WallFace, [number, number]> = {
  right: [0.36, 0.49],
  left: [0.64, 0.49],
  floor: [0.5, 0.34],
  ceiling: [0.5, 0.66],
  tunnel: [0.5, 0.5],
};

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mod = (n: number, m: number) => (m <= 0 ? 0 : ((n % m) + m) % m);
const detent = () => 0.97 + Math.random() * 0.06;
const reducedMotion = () =>
  typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ── 3D Vector & Parametric Surface Helpers ─────────────────────────────── */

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
  const cxr = Math.cos(rx), sxr = Math.sin(rx);
  const cyr = Math.cos(ry), syr = Math.sin(ry);
  const czr = Math.cos(rz), szr = Math.sin(rz);
  return [
    czr * cyr - szr * sxr * syr, -szr * cxr, czr * syr + szr * sxr * cyr,
    szr * cyr + czr * sxr * syr,  czr * cxr, szr * syr - czr * sxr * cyr,
    -cxr * syr,                   sxr,       cxr * cyr,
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

function isParametricSpace(space: SpaceMode): boolean {
  return space === "orb" || space === "helix" || space === "drum" || space === "wave";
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
                fontWeight: 500,
                letterSpacing: `${(track - 0.02).toFixed(3)}em`,
                lineHeight: 0.96,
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
            background: `linear-gradient(${fogDirection}, color-mix(in oklab, ${fogBase} ${fogPct}%, transparent) 0%, transparent 72%)`,
          }}
        />
      )}
    </>
  );
}

/* ── Shared 3D Stage: Chamber + Parametric Orb / Helix / Drum / Wave ────── */

interface PerspectiveStageProps {
  state: PlaygroundState;
  onPatch: (patch: Partial<PlaygroundState>) => void;
  fullscreen?: boolean;
  transparentBg?: boolean;
  className?: string;
}

export function PerspectiveStage({
  state,
  onPatch,
  fullscreen = false,
  transparentBg = false,
  className = "",
}: PerspectiveStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState({ w: 600, h: 360 });
  const [dragging, setDragging] = useState(false);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const sizeRef = useRef(boxSize);
  useEffect(() => {
    sizeRef.current = boxSize;
  }, [boxSize]);

  const rightTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const leftTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const backTrackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const floorTrackRef = useRef<HTMLDivElement | null>(null);
  const ceilingTrackRef = useRef<HTMLDivElement | null>(null);
  const measureHorizontalRef = useRef<HTMLSpanElement | null>(null);
  const measureVerticalRef = useRef<HTMLDivElement | null>(null);

  // Shared parametric SVG wireframe + matrix3d glyph refs (Orb, Helix, Drum, Wave)
  const wireBackRef = useRef<SVGPathElement | null>(null);
  const wireFrontRef = useRef<SVGPathElement | null>(null);
  const wireFocusRef = useRef<SVGPathElement | null>(null);
  const wireRimRef = useRef<SVGPathElement | null>(null);
  const glyphRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const phaseRef = useRef(0);
  const spinRef = useRef({ yaw: 0.24, pitch: -0.24, vyaw: 0, vpitch: 0 });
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
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) setBoxSize({ w, h });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const theme = THEMES[state.theme];
  const cleanText = state.text.trim() || "WE ARE OUTSIDE";
  const unitCopy = `${cleanText}   ·   `;

  const isBlueprint = state.theme === "blueprint";
  const roomW = Math.max(140, Math.round(boxSize.w * (isBlueprint ? 0.88 : 1)));
  const roomH = Math.max(96, Math.round(boxSize.h * (isBlueprint ? 0.82 : 1)));
  const baseUnit = Math.min(roomW, roomH);
  const depthPx = Math.max(110, Math.round(baseUnit * state.depth));
  const lensPx = Math.max(130, Math.round(baseUnit * state.lens));

  const wallFontSize = Math.round(
    (roomH / Math.max(1, state.bands * 1.15)) * 0.29 * state.size,
  );
  const verticalFontSize = Math.round(roomW * 0.078 * state.size);

  // Build glyph slots for parametric 3D spaces (Orb, Helix, Drum, Wave)
  const glyphSlots = useMemo(() => {
    const basePhrase = `${cleanText} · `;
    let ring = basePhrase;

    if (state.space === "helix") {
      while (ring.length < 34) ring += basePhrase;
      if (ring.length > 52) ring = ring.slice(0, 52);
    } else if (state.space === "wave") {
      if (state.waveOrient === "floor") {
        // One crisp phrase per surfing row
        ring = cleanText.length > 26 ? cleanText.slice(0, 26) : cleanText;
      } else {
        // Wrapping wall / ribbon track needs clear breathing room between loops
        const trimmed = cleanText.length > 24 ? cleanText.slice(0, 24) : cleanText;
        ring = `${trimmed}  ·  `;
      }
    } else {
      // Orb & Drum rings
      while (ring.length < 22) ring += basePhrase;
      if (ring.length > 40) ring = ring.slice(0, 40);
    }

    const chars = Array.from(ring);
    const bandCount =
      state.space === "wave" && state.waveOrient === "floor"
        ? Math.max(2, state.bands + 1)
        : state.bands;

    const list: {
      key: string;
      ch: string;
      bandIdx: number;
      bandCount: number;
      charIdx: number;
      ringLen: number;
    }[] = [];

    for (let b = 0; b < bandCount; b++) {
      chars.forEach((ch, ci) => {
        list.push({
          key: `${state.space}-${b}-${ci}`,
          ch,
          bandIdx: b,
          bandCount,
          charIdx: ci,
          ringLen: chars.length,
        });
      });
    }
    return list;
  }, [cleanText, state.bands, state.space, state.waveOrient]);

  // Compute CSS perspective FOV synced identically with our SVG projection math
  const computeParametricFov = useCallback(
    (w: number, h: number, st: PlaygroundState) => {
      const unit = Math.min(w, h);
      if (st.space === "orb") {
        const isIn = st.orbView === "inside";
        const baseR = unit * (isIn ? 0.56 : 0.34);
        const Rz = baseR * Math.sqrt(st.ellipseX * 0.8 + 0.2);
        return Math.max(Rz * (isIn ? 1.52 : 1.65), unit * st.lens);
      }
      if (st.space === "drum") {
        const isIn = st.orbView === "inside";
        const baseR = unit * (isIn ? 0.54 : 0.34);
        const Rz = baseR * Math.sqrt(st.ellipseX * 0.7 + 0.3);
        return Math.max(Rz * (isIn ? 1.48 : 1.68), unit * st.lens);
      }
      if (st.space === "helix") {
        return Math.max(220, unit * st.lens * 1.05);
      }
      // Wave
      return Math.max(210, unit * st.lens * 1.05);
    },
    [],
  );

  // Unified 60fps loop driving Chamber marquees AND all 4 parametric 3D spaces
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const { w, h } = sizeRef.current;
      const bp = st.theme === "blueprint";
      const rW = Math.max(140, Math.round(w * (bp ? 0.88 : 1)));
      const rH = Math.max(96, Math.round(h * (bp ? 0.82 : 1)));
      const unit = Math.min(rW, rH);
      const dPx = Math.max(110, Math.round(unit * st.depth));

      if (st.playing) {
        phaseRef.current += dt * st.speed;
      }

      /* ── A. BOX & 3-WALL WRAP ── */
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

      /* ── B. PARAMETRIC 3D SPACES (ORB, HELIX, DRUM, WAVE) ── */
      if (isParametricSpace(st.space)) {
        const spin = spinRef.current;
        if (!pointerRef.current.active) {
          spin.yaw += spin.vyaw * dt;
          spin.pitch = clamp(spin.pitch + spin.vpitch * dt, -1.22, 1.22);
          spin.vyaw *= Math.exp(-3.8 * dt);
          spin.vpitch *= Math.exp(-3.8 * dt);
        }

        const fov = computeParametricFov(w, h, st);
        const cxp = w * 0.5;
        const cyp = h * 0.5;
        const ox = w * st.focusX;
        const oy = h * st.focusY;

        const project = (p: Vec3, zOffset: number) => {
          const pz = p[2] + zOffset;
          const denom = Math.max(36, fov - pz);
          const s = fov / denom;
          return {
            x: ox + (cxp + p[0] - ox) * s,
            y: oy + (cyp + p[1] - oy) * s,
            z: pz,
          };
        };

        const placeGlyph = (
          span: HTMLSpanElement,
          T: Vec3,
          B: Vec3,
          N: Vec3,
          p: Vec3,
          pz: number,
          op: number,
          scale = 0.5,
        ) => {
          const m = [
            T[0] * scale, T[1] * scale, T[2] * scale, 0,
            B[0] * scale, B[1] * scale, B[2] * scale, 0,
            N[0],         N[1],         N[2],         0,
            p[0],         p[1],         pz,           1,
          ];
          span.style.transform = `translate(-50%, -50%) matrix3d(${m.map((v) => v.toFixed(4)).join(",")})`;
          span.style.opacity = clamp(op, 0, 1).toFixed(3);
          span.style.zIndex = String(Math.round(500 + pz));
        };

        let backD = "";
        let frontD = "";
        let focusD = "";
        let rimD = "";

        /* ── 1. ORB (Morphable Ellipsoid, Outside & Inside) ── */
        if (st.space === "orb") {
          const isInside = st.orbView === "inside";
          const baseR = Math.min(w, h) * (isInside ? 0.56 : 0.34);
          const Rx = baseR * st.ellipseX;
          const Ry = baseR * st.ellipseY;
          const Rz = baseR * Math.sqrt(st.ellipseX * 0.8 + 0.2);
          const zCenter = isInside ? Rz * 0.14 : -baseR * (st.depth - 1.0) * 0.55;
          const Rmat = makeRotMatrix(
            spin.pitch + (st.tilt * Math.PI) / 180,
            spin.yaw + (st.pan * Math.PI) / 180,
            -0.09,
          );

          if (st.showGrid) {
            const latCount = Math.max(3, st.gridDivs + 1);
            const lonCount = Math.max(4, st.gridDivs * 2);
            const STEPS = 50;

            for (let li = 1; li < latCount; li++) {
              const lat = (li / latCount - 0.5) * Math.PI * 0.88;
              const cLat = Math.cos(lat), sLat = Math.sin(lat);
              const isEq = Math.abs(lat) < 0.08;
              for (let i = 0; i < STEPS; i++) {
                const t0 = (i / STEPS) * Math.PI * 2, t1 = ((i + 1) / STEPS) * Math.PI * 2;
                const a = mulMat3(Rmat, [Rx * Math.sin(t0) * cLat, Ry * sLat, Rz * Math.cos(t0) * cLat]);
                const b = mulMat3(Rmat, [Rx * Math.sin(t1) * cLat, Ry * sLat, Rz * Math.cos(t1) * cLat]);
                const pa = project(a, zCenter), pb = project(b, zCenter);
                if (pa.z > fov - 55 || pb.z > fov - 55) continue;
                const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
                if (isEq && st.showFocus && !isInside) focusD += seg;
                else if ((a[2] + b[2]) * 0.5 >= 0) frontD += seg;
                else backD += seg;
              }
            }
            for (let mi = 0; mi < lonCount; mi++) {
              const lon = (mi / lonCount) * Math.PI, cLon = Math.cos(lon), sLon = Math.sin(lon);
              for (let i = 0; i < STEPS; i++) {
                const ph0 = (i / STEPS) * Math.PI * 2, ph1 = ((i + 1) / STEPS) * Math.PI * 2;
                const a = mulMat3(Rmat, [Rx * Math.sin(ph0) * cLon, Ry * Math.cos(ph0), Rz * Math.sin(ph0) * sLon]);
                const b = mulMat3(Rmat, [Rx * Math.sin(ph1) * cLon, Ry * Math.cos(ph1), Rz * Math.sin(ph1) * sLon]);
                const pa = project(a, zCenter), pb = project(b, zCenter);
                if (pa.z > fov - 55 || pb.z > fov - 55) continue;
                const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
                if ((a[2] + b[2]) * 0.5 >= 0) frontD += seg;
                else backD += seg;
              }
            }
          }

          if (st.showFocus) {
            const STEPS = 54;
            if (isInside) {
              const ringZ = -Rz * 0.72, rScale = Math.sqrt(Math.max(0.05, 1 - 0.72 * 0.72));
              for (let i = 0; i < STEPS; i++) {
                const t0 = (i / STEPS) * Math.PI * 2, t1 = ((i + 1) / STEPS) * Math.PI * 2;
                const pa = project(mulMat3(Rmat, [Rx * rScale * Math.cos(t0), Ry * rScale * Math.sin(t0), ringZ]), zCenter);
                const pb = project(mulMat3(Rmat, [Rx * rScale * Math.cos(t1), Ry * rScale * Math.sin(t1), ringZ]), zCenter);
                focusD += `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
              }
            } else if (st.theme === "blueprint") {
              const coreR = Math.min(Rx, Ry) * 0.34;
              for (let i = 0; i < STEPS; i++) {
                const t0 = (i / STEPS) * Math.PI * 2, t1 = ((i + 1) / STEPS) * Math.PI * 2;
                const pa = project([coreR * Math.cos(t0), coreR * Math.sin(t0), -Rz * 0.15], zCenter);
                const pb = project([coreR * Math.cos(t1), coreR * Math.sin(t1), -Rz * 0.15], zCenter);
                rimD += `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
              }
            }
          }

          const arcTables = new Map<number, ReturnType<typeof buildEllipseArcTable>>();
          const bandLats = st.bands === 1 ? [0] : st.bands === 2 ? [-0.34, 0.34] : [-0.52, 0, 0.52];
          const angularScale = clamp(1 + st.track * 1.4, 0.72, 1.0);
          const surfaceLift = isInside ? 0.985 : 1.018;

          for (let idx = 0; idx < glyphRefs.current.length; idx++) {
            const span = glyphRefs.current[idx];
            if (!span) continue;
            const slot = glyphSlots[idx];
            if (!slot || slot.ch === " ") {
              span.style.opacity = "0";
              continue;
            }
            const lat = bandLats[slot.bandIdx] ?? 0;
            const cLat = Math.cos(lat), sLat = Math.sin(lat);
            let tab = arcTables.get(lat);
            if (!tab) {
              tab = buildEllipseArcTable(Rx * cLat, Rz * cLat, 128);
              arcTables.set(lat, tab);
            }
            const bandMul = slot.bandIdx % 2 === 1 ? -0.72 : 1;
            const baseFrac = (slot.charIdx / slot.ringLen) * angularScale + phaseRef.current * 0.11 * bandMul + slot.bandIdx * 0.21;
            const th = thetaForArcFraction(tab, isInside ? 0.5 - baseFrac : baseFrac);
            const sTh = Math.sin(th), cTh = Math.cos(th);

            const p0: Vec3 = [Rx * surfaceLift * sTh * cLat, Ry * surfaceLift * sLat, Rz * surfaceLift * cTh * cLat];
            let T0 = normalize3([Rx * cTh * cLat, 0, -Rz * sTh * cLat]);
            let N0 = normalize3(cross3(T0, [-Rx * sTh * sLat, Ry * cLat, -Rz * cTh * sLat]));
            const B0 = normalize3(cross3(N0, T0));
            if (isInside) {
              T0 = [-T0[0], -T0[1], -T0[2]];
              N0 = [-N0[0], -N0[1], -N0[2]];
            }

            const p = mulMat3(Rmat, p0), T = mulMat3(Rmat, T0), B = mulMat3(Rmat, B0), N = mulMat3(Rmat, N0);
            const pz = p[2] + zCenter;
            if (pz > fov - 65) { span.style.opacity = "0"; continue; }

            const frontness = clamp((p[2] + Rz) / (2 * Rz), 0, 1);
            let op = 1;
            if (isInside) {
              op = N[2] <= -0.08 ? 0 : clamp((N[2] + 0.08) / 0.32, 0, 1) * (1 - st.fog * (1 - frontness) * 0.72);
            } else {
              const floor = Math.max(0.04, 0.16 * (1 - st.fog * 0.75));
              op = floor + Math.pow(frontness, 2.2) * (1 - floor);
            }
            placeGlyph(span, T, B, N, p, pz, op);
          }
        }

        /* ── 2. HELIX (3D Spiral Corkscrew Vortex Tunnel) ── */
        if (st.space === "helix") {
          const baseR = Math.min(w, h) * 0.44;
          const tunnelDepth = Math.min(w, h) * (1.2 + st.depth * 1.25);
          const nearZ = Math.min(fov * 0.24, baseR * 0.32);
          const taper = st.helixTaper;
          const turns = st.helixTurns;
          const aspectX = clamp(st.ellipseX * 0.85, 0.55, 1.45);
          const aspectY = clamp(st.ellipseY * 1.15, 0.55, 1.35);
          const Rmat = makeRotMatrix((st.tilt * Math.PI) / 180, (st.pan * Math.PI) / 180, 0);

          const helixPoint = (u: number, th: number): Vec3 => {
            const rad = baseR * (1 - taper * (1 - u));
            const z = -tunnelDepth * (1 - u) + nearZ;
            return [rad * aspectX * Math.sin(th), rad * aspectY * Math.cos(th), z];
          };

          if (st.showGrid) {
            const ringCount = Math.max(4, st.gridDivs + 2);
            const railCount = Math.max(6, st.gridDivs * 2);
            const STEPS = 44;

            // Concentric receding vortex rings
            for (let ri = 0; ri <= ringCount; ri++) {
              const u = ri / ringCount;
              for (let i = 0; i < STEPS; i++) {
                const t0 = (i / STEPS) * Math.PI * 2, t1 = ((i + 1) / STEPS) * Math.PI * 2;
                const pa = project(mulMat3(Rmat, helixPoint(u, t0)), 0);
                const pb = project(mulMat3(Rmat, helixPoint(u, t1)), 0);
                if (pa.z > fov - 45 || pb.z > fov - 45) continue;
                const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
                if (ri === 0 && st.showFocus) focusD += seg;
                else if (u < 0.4) backD += seg;
                else frontD += seg;
              }
            }

            // Straight perspective ribs + gently twisting spiral guide rails
            for (let mi = 0; mi < railCount; mi++) {
              const baseTh = (mi / railCount) * Math.PI * 2;
              const twist = mi % 2 === 0 ? 0 : turns * Math.PI * 2 * 0.35;
              const RSTEPS = 20;
              for (let s = 0; s < RSTEPS; s++) {
                const u0 = s / RSTEPS, u1 = (s + 1) / RSTEPS;
                const pa = project(mulMat3(Rmat, helixPoint(u0, baseTh + u0 * twist)), 0);
                const pb = project(mulMat3(Rmat, helixPoint(u1, baseTh + u1 * twist)), 0);
                if (pa.z > fov - 45 || pb.z > fov - 45) continue;
                const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
                if (mi % 2 === 0) backD += seg;
                else frontD += seg;
              }
            }
          }

          // Deep Leica optical focus ring + centre crosshair at u = 0
          if (st.showFocus) {
            const c = project(mulMat3(Rmat, [0, 0, -tunnelDepth + nearZ]), 0);
            focusD += `M${(c.x - 6).toFixed(1)},${c.y.toFixed(1)}L${(c.x + 6).toFixed(1)},${c.y.toFixed(1)}`;
            focusD += `M${c.x.toFixed(1)},${(c.y - 6).toFixed(1)}L${c.x.toFixed(1)},${(c.y + 6).toFixed(1)}`;
            if (!st.showGrid) {
              const STEPS = 44;
              for (let i = 0; i < STEPS; i++) {
                const t0 = (i / STEPS) * Math.PI * 2, t1 = ((i + 1) / STEPS) * Math.PI * 2;
                const pa = project(mulMat3(Rmat, helixPoint(0, t0)), 0);
                const pb = project(mulMat3(Rmat, helixPoint(0, t1)), 0);
                focusD += `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
              }
            }
          }

          // Place letters spiraling continuously along 1–3 intertwined helices
          for (let idx = 0; idx < glyphRefs.current.length; idx++) {
            const span = glyphRefs.current[idx];
            if (!span) continue;
            const slot = glyphSlots[idx];
            if (!slot || slot.ch === " ") {
              span.style.opacity = "0";
              continue;
            }
            const u = mod(slot.charIdx / slot.ringLen + phaseRef.current * 0.14, 1);
            const bandOffset = (slot.bandIdx / slot.bandCount) * Math.PI * 2;
            const th = u * turns * Math.PI * 2 + bandOffset + phaseRef.current * 0.35;

            const p0 = helixPoint(u, th);
            const eps = 0.004;
            const p1 = helixPoint(u + eps, th + eps * turns * Math.PI * 2);
            const T0 = normalize3([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
            // Face inward toward the tunnel axis & slightly toward the camera
            const Nraw = normalize3([-Math.sin(th) / aspectX, -Math.cos(th) / aspectY, 0.38 + taper * 0.45]);
            const B0 = normalize3(cross3(Nraw, T0));
            const N0 = normalize3(cross3(T0, B0));

            const p = mulMat3(Rmat, p0), T = mulMat3(Rmat, T0), B = mulMat3(Rmat, B0), N = mulMat3(Rmat, N0);
            const pz = p[2];
            if (pz > fov - 65) { span.style.opacity = "0"; continue; }

            // Smooth entry from deep vanishing point & exit past lens rim
            const edgeIn = clamp(u / 0.12, 0, 1);
            const edgeOut = clamp((1 - u) / 0.1, 0, 1);
            const depthFog = 1 - st.fog * Math.pow(1 - u, 1.35) * 0.82;
            placeGlyph(span, T, B, N, p, pz, edgeIn * edgeOut * depthFog, 0.5);
          }
        }

        /* ── 3. DRUM (Curved Architectural Rotunda / Column, Outside & Inside) ── */
        if (st.space === "drum") {
          const isInside = st.orbView === "inside";
          const baseR = Math.min(w, h) * (isInside ? 0.54 : 0.34);
          const Rx = baseR * st.ellipseX;
          const Rz = baseR * Math.sqrt(st.ellipseX * 0.7 + 0.3);
          const drumH = Math.min(w, h) * (isInside ? 0.86 : 0.56);
          const zCenter = isInside ? Rz * 0.16 : -baseR * (st.depth - 1.0) * 0.55;
          const Rmat = makeRotMatrix(
            spin.pitch * 0.65 + (st.tilt * Math.PI) / 180,
            spin.yaw + (st.pan * Math.PI) / 180,
            0,
          );

          if (st.showGrid) {
            const ringCount = Math.max(3, st.gridDivs);
            const colCount = Math.max(8, st.gridDivs * 3);
            const STEPS = 52;

            // Horizontal architectural drum rings
            for (let ri = 0; ri <= ringCount; ri++) {
              const y = ((ri / ringCount) - 0.5) * drumH;
              const isMid = Math.abs(y) < drumH * 0.08;
              for (let i = 0; i < STEPS; i++) {
                const t0 = (i / STEPS) * Math.PI * 2, t1 = ((i + 1) / STEPS) * Math.PI * 2;
                const a = mulMat3(Rmat, [Rx * Math.sin(t0), y, Rz * Math.cos(t0)]);
                const b = mulMat3(Rmat, [Rx * Math.sin(t1), y, Rz * Math.cos(t1)]);
                const pa = project(a, zCenter), pb = project(b, zCenter);
                if (pa.z > fov - 55 || pb.z > fov - 55) continue;
                const midZ = (a[2] + b[2]) * 0.5;
                if (isInside && midZ > Rz * 0.12) continue;
                const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
                if (isMid && st.showFocus) focusD += seg;
                else if (midZ >= 0) frontD += seg;
                else backD += seg;
              }
            }

            // Vertical meridian columns
            for (let ci = 0; ci < colCount; ci++) {
              const th = (ci / colCount) * Math.PI * 2;
              const a = mulMat3(Rmat, [Rx * Math.sin(th), -drumH * 0.5, Rz * Math.cos(th)]);
              const b = mulMat3(Rmat, [Rx * Math.sin(th), drumH * 0.5, Rz * Math.cos(th)]);
              const pa = project(a, zCenter), pb = project(b, zCenter);
              if (pa.z > fov - 55 || pb.z > fov - 55) continue;
              const midZ = (a[2] + b[2]) * 0.5;
              if (isInside && midZ > Rz * 0.12) continue;
              const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
              if (midZ >= 0) frontD += seg;
              else backD += seg;
            }
          } else if (st.showFocus) {
            const STEPS = 52;
            for (let i = 0; i < STEPS; i++) {
              const t0 = (i / STEPS) * Math.PI * 2, t1 = ((i + 1) / STEPS) * Math.PI * 2;
              const a = mulMat3(Rmat, [Rx * Math.sin(t0), 0, Rz * Math.cos(t0)]);
              const b = mulMat3(Rmat, [Rx * Math.sin(t1), 0, Rz * Math.cos(t1)]);
              const pa = project(a, zCenter), pb = project(b, zCenter);
              if (pa.z > fov - 55 || pb.z > fov - 55) continue;
              if (isInside && (a[2] + b[2]) * 0.5 > Rz * 0.12) continue;
              focusD += `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
            }
          }

          const arcTab = buildEllipseArcTable(Rx, Rz, 128);
          const tierYs =
            st.bands === 1
              ? [0]
              : st.bands === 2
                ? [-drumH * 0.22, drumH * 0.22]
                : [-drumH * 0.31, 0, drumH * 0.31];
          const angularScale = clamp(1 + st.track * 1.4, 0.72, 1.0);
          const lift = isInside ? 0.985 : 1.015;

          for (let idx = 0; idx < glyphRefs.current.length; idx++) {
            const span = glyphRefs.current[idx];
            if (!span) continue;
            const slot = glyphSlots[idx];
            if (!slot || slot.ch === " ") { span.style.opacity = "0"; continue; }

            const y = tierYs[slot.bandIdx] ?? 0;
            const bandMul = slot.bandIdx % 2 === 1 ? -0.75 : 1;
            const baseFrac = (slot.charIdx / slot.ringLen) * angularScale + phaseRef.current * 0.11 * bandMul + slot.bandIdx * 0.19;
            const th = thetaForArcFraction(arcTab, isInside ? 0.5 - baseFrac : baseFrac);
            const sTh = Math.sin(th), cTh = Math.cos(th);

            const p0: Vec3 = [Rx * lift * sTh, y, Rz * lift * cTh];
            let T0 = normalize3([Rx * cTh, 0, -Rz * sTh]);
            const B0: Vec3 = [0, 1, 0];
            let N0 = normalize3(cross3(T0, B0));
            if (isInside) {
              T0 = [-T0[0], -T0[1], -T0[2]];
              N0 = [-N0[0], -N0[1], -N0[2]];
            }

            const p = mulMat3(Rmat, p0), T = mulMat3(Rmat, T0), B = mulMat3(Rmat, B0), N = mulMat3(Rmat, N0);
            const pz = p[2] + zCenter;
            if (pz > fov - 65) { span.style.opacity = "0"; continue; }

            const frontness = clamp((p[2] + Rz) / (2 * Rz), 0, 1);
            let op = 1;
            if (isInside) {
              op = N[2] <= -0.05 ? 0 : clamp((N[2] + 0.05) / 0.3, 0, 1) * (1 - st.fog * (1 - frontness) * 0.68);
            } else {
              const floor = Math.max(0.04, 0.15 * (1 - st.fog * 0.78));
              op = floor + Math.pow(frontness, 2.2) * (1 - floor);
            }
            placeGlyph(span, T, B, N, p, pz, op);
          }
        }

        /* ── 4. WAVE (Undulating 3D Sinusoidal Perspective Terrain) ── */
        if (st.space === "wave") {
          const orient = st.waveOrient;
          const waveW = w * (orient === "ribbon" ? 1.02 : 0.96);
          const waveD = Math.min(w, h) * (0.95 + st.depth * 1.15);
          const ampPx = Math.min(w, h) * 0.14 * st.waveAmp;
          const freq = st.waveFreq * Math.PI * 2;
          const waveTime = phaseRef.current * 2.1;
          const Rmat = makeRotMatrix((st.tilt * Math.PI) / 180, (st.pan * Math.PI) / 180, 0);

          // Surface evaluator p(s, u): s ∈ [-0.5, 0.5] across span, u ∈ [0, 1] deep→front
          const evalWave = (s: number, u: number): Vec3 => {
            if (orient === "floor") {
              const x = s * waveW;
              const z = -waveD * (1 - u) + waveD * 0.14;
              const y =
                h * 0.22 +
                ampPx * Math.sin(u * freq - waveTime + s * 1.8) +
                ampPx * 0.28 * Math.cos(s * Math.PI * 2 - waveTime * 0.6);
              return [x, y, z];
            }
            if (orient === "wall") {
              const z = -waveD * (1 - u) + waveD * 0.12;
              const y = s * h * 0.76;
              const x =
                w * 0.3 +
                ampPx * 0.52 * Math.sin(u * freq - waveTime + s * 1.15);
              return [x, y, z];
            }
            // Floating 3D Kinetic Ribbon — centered heroically in the viewport
            const x = s * waveW + (0.5 - st.focusX) * w * 0.22;
            const z =
              -waveD * 0.12 +
              ampPx * 1.45 * Math.sin((s + 0.5) * freq - waveTime) +
              (u - 0.5) * 36;
            const y =
              (u - 0.5) * h * 0.44 +
              ampPx * 0.62 * Math.cos((s + 0.5) * freq - waveTime);
            return [x, y, z];
          };

          if (st.showGrid) {
            const cols = Math.max(4, st.gridDivs + 2);
            const depthSteps = 28;
            // Longitudinal waving perspective rails
            for (let ci = 0; ci <= cols; ci++) {
              const s = ci / cols - 0.5;
              for (let j = 0; j < depthSteps; j++) {
                const u0 = j / depthSteps, u1 = (j + 1) / depthSteps;
                const pa = project(mulMat3(Rmat, evalWave(s, u0)), 0);
                const pb = project(mulMat3(Rmat, evalWave(s, u1)), 0);
                if (pa.z > fov - 45 || pb.z > fov - 45) continue;
                const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
                if (u0 < 0.35) backD += seg;
                else frontD += seg;
              }
            }
            // Crosswise undulating ribs
            const ribCount = Math.max(4, st.gridDivs * 2);
            const sSteps = 26;
            for (let ri = 0; ri <= ribCount; ri++) {
              const u = ri / ribCount;
              for (let j = 0; j < sSteps; j++) {
                const s0 = j / sSteps - 0.5, s1 = (j + 1) / sSteps - 0.5;
                const pa = project(mulMat3(Rmat, evalWave(s0, u)), 0);
                const pb = project(mulMat3(Rmat, evalWave(s1, u)), 0);
                if (pa.z > fov - 45 || pb.z > fov - 45) continue;
                const seg = `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
                if (ri === 0 && st.showFocus && orient !== "ribbon") focusD += seg;
                else if (u < 0.35) backD += seg;
                else frontD += seg;
              }
            }
          }

          if (st.showFocus) {
            const uFocus = orient === "ribbon" ? 0.5 : 0;
            const sSteps = 24;
            for (let j = 0; j < sSteps; j++) {
              const s0 = j / sSteps - 0.5, s1 = (j + 1) / sSteps - 0.5;
              const pa = project(mulMat3(Rmat, evalWave(s0, uFocus)), 0);
              const pb = project(mulMat3(Rmat, evalWave(s1, uFocus)), 0);
              focusD += `M${pa.x.toFixed(1)},${pa.y.toFixed(1)}L${pb.x.toFixed(1)},${pb.y.toFixed(1)}`;
            }
          }

          // Place glyphs riding the exact 3D wave surface tangents
          for (let idx = 0; idx < glyphRefs.current.length; idx++) {
            const span = glyphRefs.current[idx];
            if (!span) continue;
            const slot = glyphSlots[idx];
            if (!slot || slot.ch === " ") { span.style.opacity = "0"; continue; }

            let s = 0, u = 0;
            const eps = 0.008;
            let p0: Vec3, T0: Vec3, B0: Vec3, N0: Vec3;
            let depthMetric = 1;

            if (orient === "floor") {
              // Rows surf forward from deep horizon (u=0) to close front (u=1)
              const spread = clamp(0.68 + st.track * 1.1, 0.45, 0.88);
              s = ((slot.charIdx + 0.5) / slot.ringLen - 0.5) * spread;
              u = mod(slot.bandIdx / slot.bandCount + phaseRef.current * 0.16, 1);
              p0 = evalWave(s, u);
              const px = evalWave(s + eps, u);
              const pu = evalWave(s, u + eps);
              T0 = normalize3([px[0] - p0[0], px[1] - p0[1], px[2] - p0[2]]);
              const B_raw = normalize3([pu[0] - p0[0], pu[1] - p0[1], pu[2] - p0[2]]);
              N0 = normalize3(cross3(T0, B_raw));
              B0 = normalize3(cross3(N0, T0));
              depthMetric = u;
            } else if (orient === "wall") {
              // Streams along receding undulating right wall (deep u=0 → front u=1)
              u = mod(slot.charIdx / slot.ringLen + phaseRef.current * 0.18, 1);
              s = slot.bandCount === 1 ? 0 : (slot.bandIdx / (slot.bandCount - 1) - 0.5) * 0.56;
              p0 = evalWave(s, u);
              const pu = evalWave(s, u + eps);
              const ps = evalWave(s + eps, u);
              T0 = normalize3([pu[0] - p0[0], pu[1] - p0[1], pu[2] - p0[2]]);
              const B_raw = normalize3([ps[0] - p0[0], ps[1] - p0[1], ps[2] - p0[2]]);
              N0 = normalize3(cross3(T0, B_raw));
              B0 = normalize3(cross3(N0, T0));
              depthMetric = u;
            } else {
              // Floating 3D kinetic flag ribbon
              const frac = mod(slot.charIdx / slot.ringLen + phaseRef.current * 0.14, 1);
              s = frac - 0.5;
              u = slot.bandCount === 1 ? 0.5 : 0.2 + (slot.bandIdx / (slot.bandCount - 1)) * 0.6;
              p0 = evalWave(s, u);
              const ps = evalWave(s + eps, u);
              const pu = evalWave(s, u + eps);
              T0 = normalize3([ps[0] - p0[0], ps[1] - p0[1], ps[2] - p0[2]]);
              const B_raw = normalize3([pu[0] - p0[0], pu[1] - p0[1], pu[2] - p0[2]]);
              N0 = normalize3(cross3(T0, B_raw));
              B0 = normalize3(cross3(N0, T0));
              depthMetric = clamp(0.55 + p0[2] / Math.max(80, ampPx * 3.5), 0.15, 1);
            }

            const p = mulMat3(Rmat, p0), T = mulMat3(Rmat, T0), B = mulMat3(Rmat, B0), N = mulMat3(Rmat, N0);
            const pz = p[2];
            if (pz > fov - 65) { span.style.opacity = "0"; continue; }

            const edgeFade =
              orient === "ribbon"
                ? clamp((0.5 - Math.abs(s)) / 0.09, 0, 1)
                : clamp(u / 0.1, 0, 1) * clamp((1 - u) / 0.08, 0, 1);
            const fogFade = 1 - st.fog * Math.pow(1 - depthMetric, 1.3) * 0.78;
            placeGlyph(span, T, B, N, p, pz, edgeFade * fogFade, 0.5);
          }
        }

        if (wireBackRef.current) wireBackRef.current.setAttribute("d", backD);
        if (wireFrontRef.current) wireFrontRef.current.setAttribute("d", frontD);
        if (wireFocusRef.current) wireFocusRef.current.setAttribute("d", focusD);
        if (wireRimRef.current) wireRimRef.current.setAttribute("d", rimD);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [computeParametricFov, glyphSlots]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = {
        active: true,
        id: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
      };
      setDragging(true);
      const sp = stateRef.current.space;
      if (sp === "box" || sp === "wrap" || sp === "helix" || sp === "wave") {
        const rect = e.currentTarget.getBoundingClientRect();
        const fx = clamp((e.clientX - rect.left) / rect.width, 0.14, 0.86);
        const fy = clamp((e.clientY - rect.top) / rect.height, 0.14, 0.86);
        onPatch({ focusX: fx, focusY: fy });
      }
    },
    [onPatch],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const p = pointerRef.current;
      if (!p.active || p.id !== e.pointerId) return;
      const dx = e.clientX - p.lastX;
      const dy = e.clientY - p.lastY;
      p.lastX = e.clientX;
      p.lastY = e.clientY;

      const sp = stateRef.current.space;
      if (sp === "orb" || sp === "drum") {
        const spin = spinRef.current;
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

  const handlePointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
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

  const parametric = isParametricSpace(state.space);
  const paramFov = parametric ? computeParametricFov(boxSize.w, boxSize.h, state) : lensPx;
  const minDim = Math.min(boxSize.w, boxSize.h);
  const paramGlyphFontSize = Math.round(
    minDim *
      (state.space === "helix"
        ? 0.095
        : state.space === "wave"
          ? state.waveOrient === "floor"
            ? 0.085
            : 0.095
          : state.orbView === "inside"
            ? 0.145
            : 0.092) *
      state.size *
      2 *
      (state.bands === 3 ? 0.78 : state.bands === 2 ? 0.88 : 1),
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
      className={cx(
        "relative select-none overflow-hidden touch-none",
        dragging ? "cursor-grabbing" : "cursor-grab",
        className,
      )}
      style={{
        background: transparentBg ? "transparent" : theme.stageBg,
        perspective: `${Math.round(paramFov)}px`,
        perspectiveOrigin: `${(state.focusX * 100).toFixed(2)}% ${(state.focusY * 100).toFixed(2)}%`,
      }}
    >
      <span
        ref={measureHorizontalRef}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-pre"
        style={{
          fontSize: `${wallFontSize}px`,
          fontWeight: 500,
          letterSpacing: `${(state.track - 0.02).toFixed(3)}em`,
          lineHeight: 0.96,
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
          fontWeight: 500,
          letterSpacing: `${(state.track - 0.02).toFixed(3)}em`,
          lineHeight: 1.15,
          paddingBottom: `${Math.round(verticalFontSize * 0.55)}px`,
        }}
      >
        {cleanText}
      </div>

      {/* ── SPACE 1 & 2: REAL CSS PRESERVE-3D GRIDDED PERSPECTIVE CHAMBER ── */}
      {(state.space === "box" || state.space === "wrap") && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0"
          style={{
            transformStyle: "preserve-3d",
            transform: `rotateX(${state.tilt.toFixed(1)}deg) rotateY(${state.pan.toFixed(1)}deg)`,
          }}
        >
          {/* BACK WALL — OPTICAL FOCUS PLANE */}
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: `${roomW}px`,
              height: `${roomH}px`,
              marginLeft: `${-roomW / 2}px`,
              marginTop: `${-roomH / 2}px`,
              transform: `translate3d(0, 0, ${-depthPx}px)`,
              backgroundColor: state.showFocus ? theme.focusFill : "transparent",
              boxShadow:
                isBlueprint && state.showFocus
                  ? `inset 0 0 0 1.75px ${theme.focusStroke}, ${theme.focusGlow}`
                  : state.showGrid
                    ? `inset 0 0 0 1px ${theme.frameStroke}`
                    : "none",
            }}
          >
            <WallGridSvg
              divs={state.gridDivs}
              stroke={
                isBlueprint && state.showFocus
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
                {!isBlueprint && (
                  <g
                    fill="none"
                    stroke={dragging ? "var(--accent)" : theme.focusStroke}
                    strokeWidth={1.15}
                    vectorEffect="non-scaling-stroke"
                    opacity={dragging ? 0.9 : 0.72}
                  >
                    <path d="M0.4 9 V0.4 H8" />
                    <path d="M92 0.4 H99.6 V9" />
                    <path d="M0.4 91 V99.6 H8" />
                    <path d="M92 99.6 H99.6 V91" />
                  </g>
                )}
                <line
                  x1={47.5}
                  y1={50}
                  x2={52.5}
                  y2={50}
                  stroke={dragging && !isBlueprint ? "var(--accent)" : theme.focusStroke}
                  strokeWidth={1.1}
                  vectorEffect="non-scaling-stroke"
                  opacity={0.7}
                />
                <line
                  x1={50}
                  y1={46.5}
                  x2={50}
                  y2={53.5}
                  stroke={dragging && !isBlueprint ? "var(--accent)" : theme.focusStroke}
                  strokeWidth={1.1}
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
              backgroundColor: state.showGrid ? theme.wallSide : "transparent",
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
              backgroundColor: state.showGrid ? theme.wallSide : "transparent",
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
              backgroundColor: state.showGrid ? theme.wallFloor : "transparent",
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
                      fontWeight: 500,
                      letterSpacing: `${(state.track - 0.02).toFixed(3)}em`,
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
              backgroundColor: state.showGrid ? theme.wallCeiling : "transparent",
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
                      fontWeight: 500,
                      letterSpacing: `${(state.track - 0.02).toFixed(3)}em`,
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

          {state.showGrid && isBlueprint && (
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

      {/* ── SPACES 3–6: UNIFIED PARAMETRIC 3D SURFACE ENGINE (ORB · HELIX · DRUM · WAVE) ── */}
      {parametric && (
        <>
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{ zIndex: 2 }}
          >
            <path
              ref={wireBackRef}
              fill="none"
              stroke={theme.gridBackStroke}
              strokeWidth={1}
              strokeDasharray="2 3.5"
            />
            <path
              ref={wireRimRef}
              fill={theme.focusFill}
              stroke={theme.focusStroke}
              strokeWidth={1.2}
              strokeDasharray="3.5 3"
            />
            <path
              ref={wireFrontRef}
              fill="none"
              stroke={theme.gridStroke}
              strokeWidth={1}
            />
            <path
              ref={wireFocusRef}
              fill="none"
              stroke={dragging && !isBlueprint ? "var(--accent)" : theme.focusStroke}
              strokeWidth={1.15}
              opacity={isBlueprint ? 0.9 : 0.65}
            />
          </svg>

          <div
            className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0"
            style={{ transformStyle: "preserve-3d", zIndex: 4 }}
          >
            {glyphSlots.map((slot, i) => (
              <span
                key={slot.key}
                ref={(node) => {
                  glyphRefs.current[i] = node;
                }}
                className="absolute left-0 top-0 inline-block whitespace-pre will-change-transform"
                style={{
                  color: theme.textInk,
                  fontSize: `${paramGlyphFontSize}px`,
                  fontWeight: 500,
                  lineHeight: 1,
                  backfaceVisibility:
                    (state.space === "orb" || state.space === "drum") &&
                    state.orbView === "inside"
                      ? "hidden"
                      : "visible",
                }}
              >
                {slot.ch}
              </span>
            ))}
          </div>
        </>
      )}

      {/* Whisper-quiet optical viewfinder telemetry */}
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-2 right-2.5 z-10 font-mono text-[9px] tabular-nums tracking-[0.04em] text-muted/60"
      >
        {Math.round(state.lens * 35)} mm · {state.depth.toFixed(2)}×
      </span>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
 * FILE-BROWSER STYLE CONTROLS INSPECTOR (Right Rail + Tactile Footer)
 * ─────────────────────────────────────────────────────────────────────────── */

type ControlRowDef = {
  id: string;
  label: string;
  valueText: string;
  icon: ReactNode;
  kind: "slider" | "choice" | "toggle";
  /** Normalized 0..1 fill ratio for slider rows */
  ratio?: number;
  /** On/Off state for toggle rows */
  checked?: boolean;
  step: (dir: -1 | 1) => void;
  setRatio?: (t: number) => void;
  reset?: () => void;
};

function Glyph({ d }: { d: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="size-[1.05em] shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.45]"
    >
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  chamber: <Glyph d="M2.5 3.5h11v9h-11zM5.5 6h5v4h-5zM2.5 3.5 5.5 6M13.5 3.5 10.5 6M2.5 12.5 5.5 10M13.5 12.5 10.5 10" />,
  wall: <Glyph d="M3 3h10v10H3zM9 3v10" />,
  orb: <Glyph d="M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11zM2.5 8h11M8 2.5c1.8 1.5 1.8 9.5 0 11M8 2.5c-1.8 1.5-1.8 9.5 0 11" />,
  helix: <Glyph d="M8 8m-1.5 0a1.5 1.5 0 1 0 3 0a3 3 0 1 0-6 0a4.5 4.5 0 1 0 9 0a5.8 5.8 0 1 0-11.6 0" />,
  drum: <Glyph d="M3.5 4.5c0-1.1 2-2 4.5-2s4.5.9 4.5 2v7c0 1.1-2 2-4.5 2s-4.5-.9-4.5-2zM3.5 4.5c0 1.1 2 2 4.5 2s4.5-.9 4.5-2" />,
  wave: <Glyph d="M2 8.5c1.5-3 3.5-3 5 0s3.5 3 5 0c.7-1.4 1.3-2 2-2M2 11.5c1.5-2.2 3.5-2.2 5 0s3.5 2.2 5 0" />,
  morph: <Glyph d="M2 8c0-2.4 2.7-4 6-4s6 1.6 6 4-2.7 4-6 4-6-1.6-6-4zM5 8h6" />,
  depth: <Glyph d="M3 4v8M13 2.5v11M3 6.5l10-2.5M3 9.5l10 2.5" />,
  lens: <Glyph d="M8 3.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 1 0 0-9zM8 6.5v3M6.5 8h3" />,
  speed: <Glyph d="M3 4.5 8.5 8 3 11.5zM9.5 4.5 14 8l-4.5 3.5z" />,
  size: <Glyph d="M3 4h10M8 4v8.5M5.5 12.5h5" />,
  bands: <Glyph d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />,
  grid: <Glyph d="M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11" />,
  focus: <Glyph d="M5 3H3v2M11 3h2v2M5 13H3v-2M11 13h2v-2M8 6v4M6 8h4" />,
  pan: <Glyph d="M2.5 8h11M5 5.5 2.5 8 5 10.5M11 5.5 13.5 8 11 10.5" />,
  tilt: <Glyph d="M8 2.5v11M5.5 5 8 2.5 10.5 5M5.5 11 8 13.5 10.5 11" />,
  fog: <Glyph d="M3 5h10M4.5 8h7M6 11h4" />,
  theme: <Glyph d="M8 2.5a5.5 5.5 0 1 0 0 11V2.5z" />,
};

const SPACE_ICONS: Record<SpaceMode, ReactNode> = {
  box: ICONS.chamber,
  wrap: ICONS.chamber,
  orb: ICONS.orb,
  helix: ICONS.helix,
  drum: ICONS.drum,
  wave: ICONS.wave,
};

const ROW_EM = 2.35;
const BAR_CLIP =
  "inset(calc(var(--bar, 0) * var(--row) + 0.08em) 0.4em calc(100% - (var(--bar, 0) + 1) * var(--row) + 0.08em) 0.4em round 0.55em)";

const CAP_ICONS: Record<"up" | "down" | "left" | "right" | "space", ReactNode> = {
  up: <path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7" />,
  down: <path d="M8 3.5v9M4.5 9 8 12.5 11.5 9" />,
  left: <path d="M12.5 8h-9M7 4.5 3.5 8 7 11.5" />,
  right: <path d="M3.5 8h9M9 4.5 12.5 8 9 11.5" />,
  space: null,
};

function FooterKey({
  cap,
  onPress,
}: {
  cap: keyof typeof CAP_ICONS;
  onPress: () => void;
}) {
  const up = (e: ReactPointerEvent<HTMLSpanElement>) =>
    e.currentTarget.removeAttribute("data-pressed");
  return (
    <span
      aria-hidden
      data-cap={cap}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setAttribute("data-pressed", "");
        onPress();
      }}
      onPointerUp={up}
      onPointerLeave={up}
      onPointerCancel={up}
      data-part="key"
      className={cx(
        "group/key relative grid h-[1.75em] cursor-pointer place-items-center before:absolute before:-inset-x-[0.12em] before:-inset-y-[0.45em] before:content-[''] drawn:rounded-[0.42em]",
        cap === "space" ? "min-w-[3.6em]" : "min-w-[1.9em]",
      )}
    >
      <span className="grid h-full w-full place-items-center rounded-[0.42em] px-[0.38em] text-(--device-key-ink) [background:var(--device-key-face)] shadow-(--device-key-shadow) transition-[transform,box-shadow] duration-(--duration-exit) ease-out group-data-pressed/key:translate-y-[2px] group-data-pressed/key:shadow-(--device-key-shadow-pressed) group-data-pressed/key:duration-75 drawn:outline drawn:outline-1 drawn:outline-(--device-draw-line)">
        {cap === "space" ? (
          <span
            data-part="lettering"
            className="text-[0.66em] font-medium leading-none tracking-[0.02em] [text-shadow:var(--device-engrave)]"
          >
            space
          </span>
        ) : (
          <svg
            viewBox="0 0 16 16"
            data-part="lettering"
            className="size-[0.95em] fill-none stroke-current [filter:var(--device-engrave-glyph)] [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6] drawn:[filter:none]!"
          >
            {CAP_ICONS[cap]}
          </svg>
        )}
      </span>
    </span>
  );
}

function ControlRowContent({
  row,
  bar,
  onNudge,
}: {
  row: ControlRowDef;
  bar?: boolean;
  onNudge?: (dir: -1 | 1) => void;
}) {
  const fillPct =
    row.kind === "slider" && typeof row.ratio === "number"
      ? `${(clamp(row.ratio, 0, 1) * 100).toFixed(1)}%`
      : null;

  const stepBtnClass = cx(
    "grid size-[1.35em] shrink-0 place-items-center rounded-[0.35em] transition-colors",
    bar
      ? "text-accent-ink/80"
      : "text-muted/70 hover:bg-ink/[0.08] hover:text-ink cursor-pointer",
  );

  return (
    <>
      {/* Proportional level meter fill for every slider row */}
      {fillPct !== null && (
        <span
          aria-hidden
          className={cx(
            "pointer-events-none absolute inset-x-[0.4em] overflow-hidden",
            bar
              ? "inset-y-[0.08em] rounded-[0.55em]"
              : "inset-y-[0.14em] rounded-[0.45em]",
          )}
        >
          <span
            className={cx(
              "block h-full",
              bar
                ? "bg-white/[0.18] shadow-[inset_-1.5px_0_0_rgba(255,255,255,0.65)]"
                : "bg-ink/[0.045] shadow-[inset_-1px_0_0_color-mix(in_oklab,var(--ink)_14%,transparent)]",
            )}
            style={{ width: fillPct }}
          />
        </span>
      )}

      <span
        className={cx(
          "relative z-[1] grid size-[1.1em] shrink-0 place-items-center",
          bar ? "text-accent-ink" : "text-muted drawn:opacity-60!",
        )}
      >
        {row.icon}
      </span>
      <span
        className={cx(
          "relative z-[1] min-w-0 flex-1 truncate text-[0.94em] tracking-[-0.01em]",
          bar ? "text-accent-ink font-medium" : "text-ink",
        )}
      >
        {row.label}
      </span>

      {/* Right-side tactile control readout */}
      {row.kind === "toggle" ? (
        <span
          className={cx(
            "relative z-[1] flex shrink-0 items-center gap-[0.42em] pr-[0.15em] font-mono text-[0.76em] tabular-nums",
            bar
              ? "text-accent-ink"
              : row.checked
                ? "text-ink"
                : "text-muted/75",
          )}
        >
          <span
            aria-hidden
            className={cx(
              "size-[0.45em] rounded-full transition-colors",
              row.checked
                ? bar
                  ? "bg-accent-ink shadow-[0_0_0.35em_rgba(255,255,255,0.65)]"
                  : "bg-accent shadow-[0_0_0.35em_color-mix(in_oklab,var(--accent)_45%,transparent)]"
                : bar
                  ? "ring-1 ring-accent-ink/60"
                  : "ring-1 ring-muted/55",
            )}
          />
          {row.valueText}
        </span>
      ) : (
        <span className="relative z-[1] flex shrink-0 items-center gap-[0.12em]">
          {bar ? (
            <span aria-hidden className={stepBtnClass}>
              <svg viewBox="0 0 12 12" className="size-[0.75em] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7]">
                {row.kind === "slider" ? <path d="M2.5 6h7" /> : <path d="M7.5 3 4.5 6l3 3" />}
              </svg>
            </span>
          ) : (
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Decrease ${row.label}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.button !== 0) return;
                onNudge?.(-1);
              }}
              className={stepBtnClass}
            >
              <svg viewBox="0 0 12 12" className="size-[0.75em] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7]">
                {row.kind === "slider" ? <path d="M2.5 6h7" /> : <path d="M7.5 3 4.5 6l3 3" />}
              </svg>
            </button>
          )}
          <span
            className={cx(
              "min-w-[3.4em] text-center font-mono text-[0.76em] tabular-nums",
              bar ? "text-accent-ink" : "text-muted drawn:opacity-60!",
            )}
          >
            {row.valueText}
          </span>
          {bar ? (
            <span aria-hidden className={stepBtnClass}>
              <svg viewBox="0 0 12 12" className="size-[0.75em] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7]">
                {row.kind === "slider" ? <path d="M2.5 6h7M6 2.5v7" /> : <path d="M4.5 3 7.5 6l-3 3" />}
              </svg>
            </span>
          ) : (
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Increase ${row.label}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.button !== 0) return;
                onNudge?.(1);
              }}
              className={stepBtnClass}
            >
              <svg viewBox="0 0 12 12" className="size-[0.75em] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7]">
                {row.kind === "slider" ? <path d="M2.5 6h7M6 2.5v7" /> : <path d="M4.5 3 7.5 6l-3 3" />}
              </svg>
            </button>
          )}
        </span>
      )}
    </>
  );
}

const norm = (val: number, min: number, max: number) =>
  clamp((val - min) / (max - min), 0, 1);

function buildControlRows(
  state: PlaygroundState,
  patch: (p: Partial<PlaygroundState>) => void,
  fullSet: boolean,
): ControlRowDef[] {
  const selectSpace = (next: SpaceMode) => {
    if (next === "box") {
      const [fx, fy] = WALL_FOCUS_DEFAULTS[state.wall];
      patch({ space: next, focusX: fx, focusY: fy });
    } else if (next === "wave") {
      const fy = state.waveOrient === "floor" ? 0.36 : 0.5;
      const fx = state.waveOrient === "wall" ? 0.36 : 0.5;
      patch({ space: next, focusX: fx, focusY: fy, pan: 0, tilt: 0 });
    } else {
      patch({ space: next, focusX: 0.5, focusY: 0.5, pan: 0, tilt: 0 });
    }
  };

  const orbPresetIndex = ORB_PRESETS.findIndex(
    (p) =>
      Math.abs(state.ellipseX - p.ellipseX) < 0.08 &&
      Math.abs(state.ellipseY - p.ellipseY) < 0.08,
  );
  const orbPresetLabel =
    orbPresetIndex >= 0
      ? ORB_PRESETS[orbPresetIndex].label
      : `${state.ellipseX.toFixed(1)}×${state.ellipseY.toFixed(1)}`;

  const rows: ControlRowDef[] = [
    {
      id: "space",
      label: "Space",
      valueText: SPACE_LABELS[state.space],
      icon: SPACE_ICONS[state.space],
      kind: "choice",
      step: (dir) => {
        const idx = SPACES.indexOf(state.space);
        selectSpace(SPACES[mod(idx + dir, SPACES.length)]);
      },
    },
  ];

  // Contextual geometry controls per 3D space
  if (state.space === "box") {
    rows.push({
      id: "wall",
      label: "Wall",
      valueText: WALL_LABELS[state.wall],
      icon: ICONS.wall,
      kind: "choice",
      step: (dir) => {
        const idx = WALLS.indexOf(state.wall);
        const next = WALLS[mod(idx + dir, WALLS.length)];
        const [fx, fy] = WALL_FOCUS_DEFAULTS[next];
        patch({ wall: next, focusX: fx, focusY: fy });
      },
    });
  } else if (state.space === "orb") {
    rows.push(
      {
        id: "view",
        label: "View",
        valueText: state.orbView === "inside" ? "Inside" : "Outside",
        icon: ICONS.orb,
        kind: "choice",
        step: () => patch({ orbView: state.orbView === "outside" ? "inside" : "outside" }),
      },
      {
        id: "morph",
        label: "Morph",
        valueText: orbPresetLabel,
        icon: ICONS.morph,
        kind: "choice",
        step: (dir) => {
          const idx = orbPresetIndex >= 0 ? orbPresetIndex : 1;
          const next = ORB_PRESETS[mod(idx + dir, ORB_PRESETS.length)];
          patch({ ellipseX: next.ellipseX, ellipseY: next.ellipseY });
        },
      },
    );
  } else if (state.space === "helix") {
    rows.push(
      {
        id: "turns",
        label: "Turns",
        valueText: `${state.helixTurns.toFixed(1)}×`,
        icon: ICONS.helix,
        kind: "slider",
        ratio: norm(state.helixTurns, 1.2, 4.5),
        step: (dir) =>
          patch({ helixTurns: Number(clamp(state.helixTurns + dir * 0.2, 1.2, 4.5).toFixed(1)) }),
        setRatio: (t) =>
          patch({ helixTurns: Number((1.2 + t * (4.5 - 1.2)).toFixed(2)) }),
        reset: () => patch({ helixTurns: INITIAL_STATE.helixTurns }),
      },
      {
        id: "taper",
        label: "Taper",
        valueText: `${Math.round(state.helixTaper * 100)}%`,
        icon: ICONS.depth,
        kind: "slider",
        ratio: norm(state.helixTaper, 0, 0.78),
        step: (dir) =>
          patch({ helixTaper: Number(clamp(state.helixTaper + dir * 0.05, 0, 0.78).toFixed(2)) }),
        setRatio: (t) =>
          patch({ helixTaper: Number((t * 0.78).toFixed(2)) }),
        reset: () => patch({ helixTaper: INITIAL_STATE.helixTaper }),
      },
    );
  } else if (state.space === "drum") {
    rows.push(
      {
        id: "view",
        label: "View",
        valueText: state.orbView === "inside" ? "Inside" : "Outside",
        icon: ICONS.drum,
        kind: "choice",
        step: () => patch({ orbView: state.orbView === "outside" ? "inside" : "outside" }),
      },
      {
        id: "curve",
        label: "Stretch",
        valueText: `${state.ellipseX.toFixed(2)}×`,
        icon: ICONS.morph,
        kind: "slider",
        ratio: norm(state.ellipseX, 0.55, 1.85),
        step: (dir) =>
          patch({ ellipseX: Number(clamp(state.ellipseX + dir * 0.08, 0.55, 1.85).toFixed(2)) }),
        setRatio: (t) =>
          patch({ ellipseX: Number((0.55 + t * (1.85 - 0.55)).toFixed(2)) }),
        reset: () => patch({ ellipseX: INITIAL_STATE.ellipseX }),
      },
    );
  } else if (state.space === "wave") {
    rows.push(
      {
        id: "orient",
        label: "Surface",
        valueText: WAVE_LABELS[state.waveOrient],
        icon: ICONS.wave,
        kind: "choice",
        step: (dir) => {
          const idx = WAVE_ORIENTS.indexOf(state.waveOrient);
          const next = WAVE_ORIENTS[mod(idx + dir, WAVE_ORIENTS.length)];
          patch({
            waveOrient: next,
            focusX: next === "wall" ? 0.36 : 0.5,
            focusY: next === "floor" ? 0.36 : 0.5,
          });
        },
      },
      {
        id: "amp",
        label: "Wave",
        valueText: `${Math.round(state.waveAmp * 100)}%`,
        icon: ICONS.tilt,
        kind: "slider",
        ratio: norm(state.waveAmp, 0, 1),
        step: (dir) =>
          patch({ waveAmp: Number(clamp(state.waveAmp + dir * 0.05, 0, 1).toFixed(2)) }),
        setRatio: (t) =>
          patch({ waveAmp: Number(t.toFixed(2)) }),
        reset: () => patch({ waveAmp: INITIAL_STATE.waveAmp }),
      },
      {
        id: "freq",
        label: "Ripples",
        valueText: `${state.waveFreq.toFixed(1)}×`,
        icon: ICONS.bands,
        kind: "slider",
        ratio: norm(state.waveFreq, 0.5, 4.5),
        step: (dir) =>
          patch({ waveFreq: Number(clamp(state.waveFreq + dir * 0.2, 0.5, 4.5).toFixed(1)) }),
        setRatio: (t) =>
          patch({ waveFreq: Number((0.5 + t * 4.0).toFixed(2)) }),
        reset: () => patch({ waveFreq: INITIAL_STATE.waveFreq }),
      },
    );
  }

  rows.push(
    {
      id: "depth",
      label: "Depth",
      valueText: `${state.depth.toFixed(2)}×`,
      icon: ICONS.depth,
      kind: "slider",
      ratio: norm(state.depth, 0.45, 2.8),
      step: (dir) =>
        patch({ depth: Number(clamp(state.depth + dir * 0.1, 0.45, 2.8).toFixed(2)) }),
      setRatio: (t) =>
        patch({ depth: Number((0.45 + t * (2.8 - 0.45)).toFixed(2)) }),
      reset: () => patch({ depth: INITIAL_STATE.depth }),
    },
    {
      id: "lens",
      label: "Lens",
      valueText: `${Math.round(state.lens * 35)} mm`,
      icon: ICONS.lens,
      kind: "slider",
      ratio: norm(state.lens, 0.48, 2.2),
      step: (dir) =>
        patch({ lens: Number(clamp(state.lens + dir * 0.08, 0.48, 2.2).toFixed(2)) }),
      setRatio: (t) =>
        patch({ lens: Number((0.48 + t * (2.2 - 0.48)).toFixed(2)) }),
      reset: () => patch({ lens: INITIAL_STATE.lens }),
    },
  );

  if (fullSet && state.space === "orb") {
    rows.push(
      {
        id: "ellipseX",
        label: "Ellipse X",
        valueText: `${state.ellipseX.toFixed(2)}×`,
        icon: ICONS.pan,
        kind: "slider",
        ratio: norm(state.ellipseX, 0.45, 1.85),
        step: (dir) =>
          patch({ ellipseX: Number(clamp(state.ellipseX + dir * 0.06, 0.45, 1.85).toFixed(2)) }),
        setRatio: (t) =>
          patch({ ellipseX: Number((0.45 + t * (1.85 - 0.45)).toFixed(2)) }),
        reset: () => patch({ ellipseX: INITIAL_STATE.ellipseX }),
      },
      {
        id: "ellipseY",
        label: "Ellipse Y",
        valueText: `${state.ellipseY.toFixed(2)}×`,
        icon: ICONS.tilt,
        kind: "slider",
        ratio: norm(state.ellipseY, 0.35, 1.45),
        step: (dir) =>
          patch({ ellipseY: Number(clamp(state.ellipseY + dir * 0.06, 0.35, 1.45).toFixed(2)) }),
        setRatio: (t) =>
          patch({ ellipseY: Number((0.35 + t * (1.45 - 0.35)).toFixed(2)) }),
        reset: () => patch({ ellipseY: INITIAL_STATE.ellipseY }),
      },
    );
  } else if (fullSet) {
    rows.push(
      {
        id: "pan",
        label: "Pan",
        valueText: `${state.pan > 0 ? "+" : ""}${state.pan}°`,
        icon: ICONS.pan,
        kind: "slider",
        ratio: norm(state.pan, -35, 35),
        step: (dir) => patch({ pan: clamp(state.pan + dir * 3, -35, 35) }),
        setRatio: (t) => {
          const v = Math.round(-35 + t * 70);
          patch({ pan: Math.abs(v) <= 2 ? 0 : v });
        },
        reset: () => patch({ pan: 0 }),
      },
      {
        id: "tilt",
        label: "Tilt",
        valueText: `${state.tilt > 0 ? "+" : ""}${state.tilt}°`,
        icon: ICONS.tilt,
        kind: "slider",
        ratio: norm(state.tilt, -30, 30),
        step: (dir) => patch({ tilt: clamp(state.tilt + dir * 3, -30, 30) }),
        setRatio: (t) => {
          const v = Math.round(-30 + t * 60);
          patch({ tilt: Math.abs(v) <= 2 ? 0 : v });
        },
        reset: () => patch({ tilt: 0 }),
      },
    );
  }

  rows.push(
    {
      id: "speed",
      label: "Speed",
      valueText:
        Math.abs(state.speed) < 0.04
          ? "Freeze"
          : `${state.speed < 0 ? "−" : "+"}${Math.abs(state.speed).toFixed(1)}×`,
      icon: ICONS.speed,
      kind: "slider",
      ratio: norm(state.speed, -2.0, 2.5),
      step: (dir) => {
        const next = Number(clamp(state.speed + dir * 0.15, -2.0, 2.5).toFixed(2));
        patch({ speed: Math.abs(next) < 0.08 ? 0 : next });
      },
      setRatio: (t) => {
        const v = Number((-2.0 + t * 4.5).toFixed(2));
        patch({ speed: Math.abs(v) < 0.08 ? 0 : v });
      },
      reset: () => patch({ speed: INITIAL_STATE.speed }),
    },
    {
      id: "size",
      label: "Size",
      valueText: `${Math.round(state.size * 100)}%`,
      icon: ICONS.size,
      kind: "slider",
      ratio: norm(state.size, 0.55, 1.65),
      step: (dir) =>
        patch({ size: Number(clamp(state.size + dir * 0.05, 0.55, 1.65).toFixed(2)) }),
      setRatio: (t) =>
        patch({ size: Number((0.55 + t * (1.65 - 0.55)).toFixed(2)) }),
      reset: () => patch({ size: INITIAL_STATE.size }),
    },
    {
      id: "bands",
      label: "Bands",
      valueText: `${state.bands} ${state.bands === 1 ? "row" : "rows"}`,
      icon: ICONS.bands,
      kind: "choice",
      step: (dir) => patch({ bands: clamp(state.bands + dir, 1, 3) }),
    },
    {
      id: "grid",
      label: "Grid",
      valueText: state.showGrid ? "On" : "Off",
      icon: ICONS.grid,
      kind: "toggle",
      checked: state.showGrid,
      step: () => patch({ showGrid: !state.showGrid }),
    },
  );

  if (fullSet && state.showGrid) {
    rows.push({
      id: "gridDivs",
      label: "Grid Density",
      valueText: `${state.gridDivs}×${state.gridDivs}`,
      icon: ICONS.grid,
      kind: "slider",
      ratio: norm(state.gridDivs, 2, 8),
      step: (dir) => patch({ gridDivs: clamp(state.gridDivs + dir, 2, 8) }),
      setRatio: (t) => patch({ gridDivs: Math.round(2 + t * 6) }),
      reset: () => patch({ gridDivs: INITIAL_STATE.gridDivs }),
    });
  }

  rows.push({
    id: "focus",
    label: "Focus",
    valueText: state.showFocus ? "On" : "Off",
    icon: ICONS.focus,
    kind: "toggle",
    checked: state.showFocus,
    step: () => patch({ showFocus: !state.showFocus }),
  });

  if (fullSet) {
    rows.push(
      {
        id: "fog",
        label: "Depth Fog",
        valueText: `${Math.round(state.fog * 100)}%`,
        icon: ICONS.fog,
        kind: "slider",
        ratio: norm(state.fog, 0, 1),
        step: (dir) =>
          patch({ fog: Number(clamp(state.fog + dir * 0.05, 0, 1).toFixed(2)) }),
        setRatio: (t) => patch({ fog: Number(t.toFixed(2)) }),
        reset: () => patch({ fog: INITIAL_STATE.fog }),
      },
      {
        id: "theme",
        label: "Finish",
        valueText: THEMES[state.theme].label,
        icon: ICONS.theme,
        kind: "choice",
        step: (dir) => {
          const list: StudioTheme[] = ["slab", "dark", "blueprint"];
          patch({ theme: list[mod(list.indexOf(state.theme) + dir, list.length)] });
        },
      },
    );
  }

  return rows;
}

interface PerspectiveBrowserProps {
  state: PlaygroundState;
  onPatch: (p: Partial<PlaygroundState>) => void;
  fullscreen?: boolean;
  onReset?: () => void;
}

function PerspectiveBrowser({
  state,
  onPatch,
  fullscreen = false,
  onReset,
}: PerspectiveBrowserProps) {
  const [selectedId, setSelectedId] = useState<string>("space");
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const barSpring = useRef<Spring | null>(null);
  const placed = useRef(false);
  const scrubRef = useRef<{
    active: boolean;
    rowId: string;
    wasSelected: boolean;
    startX: number;
    startRatio: number;
    moved: boolean;
    lastBucket: number;
  }>({
    active: false,
    rowId: "",
    wasSelected: false,
    startX: 0,
    startRatio: 0,
    moved: false,
    lastBucket: -1,
  });

  const ids = useId();
  const inputId = `${ids}-text`;

  const rows = useMemo(
    () => buildControlRows(state, onPatch, fullscreen),
    [state, onPatch, fullscreen],
  );
  const currentIdx = Math.max(
    0,
    rows.findIndex((r) => r.id === selectedId),
  );
  const activeRow = rows[currentIdx] ?? rows[0];

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const s = createSpring(0, springs.snappy, (v) =>
      root.style.setProperty("--bar", v.toFixed(4)),
    );
    barSpring.current = s;
    return () => s.stop();
  }, []);

  useLayoutEffect(() => {
    const s = barSpring.current;
    if (!s) return;
    if (!placed.current || reducedMotion()) s.jump(currentIdx);
    else s.set(currentIdx);
    placed.current = true;
  }, [currentIdx]);

  const flashBar = () => {
    const el = overlayRef.current;
    if (!el) return;
    el.setAttribute("data-flash", "");
    setTimeout(() => el.removeAttribute("data-flash"), 140);
  };

  const holdCap = (cap: string, down: boolean) => {
    rootRef.current?.querySelector(`[data-cap="${cap}"]`)?.toggleAttribute("data-pressed", down);
  };

  const moveRow = (delta: -1 | 1) => {
    const next = clamp(currentIdx + delta, 0, rows.length - 1);
    if (next === currentIdx) {
      play("bump", { gain: 0.55 });
      return;
    }
    play("tick", { gain: 0.7, pitch: detent() });
    setSelectedId(rows[next].id);
    const list = listRef.current;
    const target = list?.querySelector<HTMLElement>(`[data-row="${next}"]`);
    if (list && target) {
      const top = target.offsetTop - target.offsetHeight * 0.5;
      const bottom = target.offsetTop + target.offsetHeight * 1.5;
      if (top < list.scrollTop) list.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      else if (bottom > list.scrollTop + list.clientHeight) {
        list.scrollTo({ top: bottom - list.clientHeight, behavior: "smooth" });
      }
    }
  };

  const nudgeRow = (row: ControlRowDef, i: number, dir: -1 | 1) => {
    if (i !== currentIdx) setSelectedId(row.id);
    play("tick", { gain: 0.75, pitch: dir > 0 ? 1.04 : 0.96 });
    flashBar();
    row.step(dir);
  };

  const adjustActive = (dir: -1 | 1) => {
    play("tick", { gain: 0.75, pitch: dir > 0 ? 1.04 : 0.96 });
    flashBar();
    activeRow?.step(dir);
  };

  const togglePlay = () => {
    play("press");
    onPatch({ playing: !state.playing });
  };

  const toggleGrid = () => {
    play("press", { gain: 0.65 });
    onPatch({ showGrid: !state.showGrid });
  };

  const onListKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      holdCap("up", true);
      moveRow(-1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      holdCap("down", true);
      moveRow(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      holdCap("left", true);
      adjustActive(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      holdCap("right", true);
      adjustActive(1);
    } else if (e.key === " ") {
      e.preventDefault();
      if (!e.repeat) {
        holdCap("space", true);
        togglePlay();
      }
    } else if (e.key === "g" || e.key === "G") {
      e.preventDefault();
      toggleGrid();
    } else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      play("press", { gain: 0.6 });
      onPatch({ showFocus: !state.showFocus });
    }
  };

  const onListKeyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp") holdCap("up", false);
    else if (e.key === "ArrowDown") holdCap("down", false);
    else if (e.key === "ArrowLeft") holdCap("left", false);
    else if (e.key === "ArrowRight") holdCap("right", false);
    else if (e.key === " ") holdCap("space", false);
  };

  const onRowPointerDown = (e: ReactPointerEvent<HTMLDivElement>, row: ControlRowDef, i: number) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const wasSelected = i === currentIdx;
    if (!wasSelected) {
      play("tick", { gain: 0.5, pitch: detent() });
      setSelectedId(row.id);
    }
    const startRatio = row.ratio ?? 0.5;
    scrubRef.current = {
      active: true,
      rowId: row.id,
      wasSelected,
      startX: e.clientX,
      startRatio,
      moved: false,
      lastBucket: Math.round(startRatio * 20),
    };
    focusQuietly(listRef.current);
  };

  const onRowPointerMove = (e: ReactPointerEvent<HTMLDivElement>, row: ControlRowDef) => {
    const s = scrubRef.current;
    if (!s.active || s.rowId !== row.id) return;
    const dx = e.clientX - s.startX;
    if (!s.moved && Math.abs(dx) < 3) return;
    s.moved = true;

    if (row.kind === "slider" && row.setRatio) {
      // Smooth continuous drag across row width; hold Shift for 3.5× finer micro-tuning
      const span = e.shiftKey ? 540 : 155;
      const nextRatio = clamp(s.startRatio + dx / span, 0, 1);
      row.setRatio(nextRatio);
      const bucket = Math.round(nextRatio * 20);
      if (bucket !== s.lastBucket) {
        s.lastBucket = bucket;
        play("tick", { gain: 0.35, pitch: 0.92 + nextRatio * 0.2 });
      }
    } else if (row.kind === "choice" && Math.abs(dx) >= 24) {
      s.startX = e.clientX;
      row.step(dx > 0 ? 1 : -1);
      play("tick", { gain: 0.6, pitch: detent() });
    }
  };

  const onRowPointerUp = (e: ReactPointerEvent<HTMLDivElement>, row: ControlRowDef) => {
    const s = scrubRef.current;
    if (!s.active || s.rowId !== row.id) return;
    const didMove = s.moved;
    s.active = false;
    if (!didMove) {
      if (row.kind === "toggle") {
        // One click immediately toggles Grid / Focus On <-> Off
        play("press", { gain: 0.6 });
        flashBar();
        row.step(1);
      } else if (row.kind === "choice") {
        play("select", { gain: 0.55 });
        flashBar();
        row.step(1);
      }
      // For sliders, clicking the label selects cleanly without jumping; drag or use -/+ to tune
    }
  };

  const onRowDoubleClick = (row: ControlRowDef) => {
    if (row.kind === "slider" && row.reset) {
      play("press", { gain: 0.6 });
      flashBar();
      row.reset();
    }
  };

  const crumbTail =
    state.space === "box"
      ? `Box · ${WALL_LABELS[state.wall]}`
      : state.space === "wrap"
        ? "3-Wall Wrap"
        : state.space === "orb"
          ? `Orb · ${state.orbView === "inside" ? "Inside" : "Outside"}`
          : state.space === "helix"
            ? `Helix · ${state.helixTurns.toFixed(1)}×`
            : state.space === "drum"
              ? `Drum · ${state.orbView === "inside" ? "Inside" : "Outside"}`
              : `Wave · ${WAVE_LABELS[state.waveOrient]}`;

  const rowClass =
    "absolute inset-x-0 flex h-(--row) items-center gap-[0.5em] pl-[0.9em] pr-[0.7em] select-none";

  const isCustomDark = fullscreen && state.theme === "dark";
  const isBlueprint = fullscreen && state.theme === "blueprint";

  return (
    <div
      ref={rootRef}
      data-part={fullscreen ? undefined : "bezel"}
      className={cx(
        fullscreen
          ? "flex h-full w-full flex-col text-[13.5px]"
          : "relative flex w-full flex-col rounded-[1.5em] bg-(--device-rim) p-[0.4em] text-[clamp(11px,3.6cqw,13.5px)] [box-shadow:var(--device-rim-edge),0_1px_2px_rgb(0_0_0/0.12),0_18px_36px_-18px_rgb(0_0_0/0.4)] player:h-full player:flex-1 player:rounded-none player:p-0",
      )}
      style={
        ({
          "--row": `${ROW_EM}em`,
          ...(isCustomDark
            ? {
                "--canvas": "#0c0d0f",
                "--ink": "#f3f4f6",
                "--muted": "#9898a2",
                "--subtle": "#52525b",
                "--line": "rgba(255,255,255,0.09)",
                "--device-pane-panel": "#0c0d0f",
                "--device-key-face": "linear-gradient(180deg, #22242a 0%, #17191d 100%)",
                "--device-key-ink": "#e4e6eb",
                "--device-key-shadow":
                  "inset 0 1px 0 rgba(255,255,255,0.10), 0 0 0 1px rgba(0,0,0,0.7), 0 2px 0 0 #070809",
                "--device-key-shadow-pressed":
                  "inset 0 1px 2px rgba(0,0,0,0.6), 0 0 0 1px rgba(0,0,0,0.75)",
              }
            : isBlueprint
              ? {
                  "--canvas": "#f3f2ee",
                  "--ink": "#141416",
                  "--muted": "#626269",
                  "--subtle": "#a1a1aa",
                  "--line": "rgba(20,20,22,0.11)",
                  "--device-pane-panel": "#f3f2ee",
                }
              : {}),
        } as Record<string, string>) as CSSProperties
      }
    >
      <div
        data-part={fullscreen ? undefined : "screen"}
        className={cx(
          "relative isolate flex flex-1 flex-col overflow-hidden bg-canvas text-ink",
          fullscreen ? "h-full" : "rounded-[1.1em] player:h-full player:rounded-none player:bg-transparent",
        )}
      >
        {/* TOP PATH BAR */}
        <div className="flex h-[2.6em] shrink-0 items-center justify-between gap-2.5 px-[1.05em] text-muted shadow-[0_1px_0_var(--line)] drawn:border-b">
          <div className="flex min-w-0 items-center gap-[0.45em] text-[0.92em] tracking-[-0.01em]">
            {fullscreen ? (
              <Link href="/" className="transition-colors hover:text-ink">
                ← Player
              </Link>
            ) : (
              <span className="shrink-0">{SPACE_ICONS[state.space]}</span>
            )}
            <span aria-hidden className="text-subtle">
              /
            </span>
            {fullscreen ? (
              <Link href="/c/title-crawl" className="truncate transition-colors hover:text-ink">
                Title Crawl
              </Link>
            ) : (
              <span className="truncate">Title Crawl</span>
            )}
            <span aria-hidden className="text-subtle">
              /
            </span>
            <span className="truncate font-medium text-ink">{crumbTail}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <label htmlFor={inputId} className="sr-only">
              Stage text
            </label>
            <input
              id={inputId}
              data-quiet
              type="text"
              value={state.text}
              onChange={(e) => onPatch({ text: e.target.value })}
              maxLength={56}
              placeholder="TYPE TEXT"
              className="w-[9.5em] truncate bg-transparent text-right font-mono text-[0.78em] uppercase tracking-[0.06em] text-muted outline-none transition-colors focus:text-ink sm:w-[14em]"
            />

            {/* Instant 1-click Grid toggle */}
            <button
              type="button"
              onClick={toggleGrid}
              aria-pressed={state.showGrid}
              title="Toggle grid guidelines (G)"
              className={cx(
                "flex cursor-pointer items-center gap-[0.38em] rounded-[0.42em] border px-[0.52em] py-[0.22em] text-[0.78em] transition-all",
                state.showGrid
                  ? "border-(--line) bg-ink/[0.05] text-ink"
                  : "border-transparent text-muted/60 hover:border-(--line) hover:text-muted",
              )}
            >
              <span
                aria-hidden
                className={cx(
                  "size-[0.42em] rounded-full transition-colors",
                  state.showGrid ? "bg-accent" : "ring-1 ring-current opacity-60",
                )}
              />
              <span>Grid</span>
            </button>

            {fullscreen ? (
              <button
                type="button"
                onClick={() => {
                  play("press");
                  onReset?.();
                }}
                className="cursor-pointer text-[0.82em] text-muted transition-colors hover:text-ink"
              >
                Reset
              </button>
            ) : (
              <Link
                href="/title-crawl"
                className="text-[0.82em] text-muted transition-colors hover:text-ink"
                title="Open full-page studio"
              >
                Full ↗
              </Link>
            )}
          </div>
        </div>

        {/* MIDDLE HAIRLINE SPLIT: Left Live 3D Stage + Right Spring-Bar Control List */}
        <div
          className={cx(
            "relative flex min-h-0 flex-1",
            !fullscreen && "h-[14.1em] player:h-auto",
          )}
        >
          {/* Left Live 3D Stage Pane */}
          <div
            data-part={fullscreen ? undefined : "face"}
            className="relative min-w-0 flex-1 overflow-hidden"
          >
            <PerspectiveStage
              state={state}
              onPatch={onPatch}
              fullscreen={fullscreen}
              transparentBg={!fullscreen}
              className="h-full w-full"
            />
          </div>

          {/* Right Control List with gliding blue accent bar (parted by 1px hairline) */}
          <div
            className={cx(
              "relative shrink-0 overflow-hidden shadow-[inset_1px_0_0_var(--line)] drawn:border-l",
              fullscreen ? "w-[236px] sm:w-[268px]" : "w-[43%] max-w-[232px] min-w-[158px]",
            )}
          >
            <div
              ref={listRef}
              role="listbox"
              aria-label="Perspective controls"
              aria-activedescendant={activeRow ? `${ids}-${activeRow.id}` : undefined}
              tabIndex={0}
              onKeyDown={onListKeyDown}
              onKeyUp={onListKeyUp}
              className="relative h-full overflow-y-auto overscroll-contain outline-none! [scrollbar-width:none] [&:focus-visible:not([data-quiet])]:shadow-[inset_0_0_0_1.5px_var(--focus)] [&::-webkit-scrollbar]:hidden"
            >
              <div className="relative" style={{ height: `calc(${rows.length} * var(--row))` }}>
                {rows.map((row, i) => (
                  <div
                    key={row.id}
                    id={`${ids}-${row.id}`}
                    role="option"
                    aria-selected={i === currentIdx}
                    data-row={i}
                    onPointerDown={(e) => onRowPointerDown(e, row, i)}
                    onPointerMove={(e) => onRowPointerMove(e, row)}
                    onPointerUp={(e) => onRowPointerUp(e, row)}
                    onPointerCancel={(e) => onRowPointerUp(e, row)}
                    onDoubleClick={() => onRowDoubleClick(row)}
                    title={
                      row.kind === "slider"
                        ? "Drag horizontally to tune (Shift for fine) · Double-click to reset"
                        : row.kind === "toggle"
                          ? "Click to toggle"
                          : "Click arrows or row to switch"
                    }
                    className={cx(
                      rowClass,
                      row.kind === "slider" ? "cursor-ew-resize" : "cursor-pointer",
                      "hover:bg-ink/[0.025]",
                    )}
                    style={{ top: `calc(${i} * var(--row))` }}
                  >
                    <ControlRowContent
                      row={row}
                      onNudge={(dir) => nudgeRow(row, i, dir)}
                    />
                  </div>
                ))}

                {/* Signature File-Browser spring-gliding blue accent bar */}
                <div
                  ref={overlayRef}
                  aria-hidden
                  data-bar
                  className="group/bar pointer-events-none absolute inset-0 z-10 text-accent-ink"
                  style={{ clipPath: BAR_CLIP }}
                >
                  <div
                    className="absolute inset-x-0 h-(--row) bg-accent shadow-[inset_0_1px_0_rgb(255_255_255/0.2)] transition-[filter] duration-(--duration-move) ease-out group-data-flash/bar:brightness-125 group-data-flash/bar:duration-0 drawn:left-[calc(0.4em+1px)] drawn:right-[calc(0.4em+1px)] drawn:mt-[calc(0.08em+1px)] drawn:h-[calc(var(--row)-0.16em-2px)] drawn:rounded-[calc(0.55em-1px)] drawn:border drawn:border-(--device-draw-ink)!"
                    style={{ top: "calc(var(--bar, 0) * var(--row))" }}
                  />
                  {rows.map((row, i) => (
                    <div
                      key={row.id}
                      className={rowClass}
                      style={{ top: `calc(${i} * var(--row))` }}
                    >
                      <ControlRowContent row={row} bar />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM FOOTER: Tactile Keycaps + Glowing Red Status Readout */}
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="flex h-[2.75em] shrink-0 items-center gap-[0.3em] px-[0.55em] shadow-[0_-1px_0_var(--line)] drawn:border-t"
        >
          <FooterKey cap="up" onPress={() => moveRow(-1)} />
          <FooterKey cap="down" onPress={() => moveRow(1)} />
          <FooterKey cap="left" onPress={() => adjustActive(-1)} />
          <FooterKey cap="right" onPress={() => adjustActive(1)} />
          <FooterKey cap="space" onPress={togglePlay} />

          <p
            aria-hidden
            className="ml-auto flex min-w-0 items-baseline gap-[0.45em] pr-[0.5em] leading-none tabular-nums"
          >
            <span
              data-part={fullscreen ? undefined : "light"}
              className={cx(
                "size-[0.45em] shrink-0 self-center rounded-full transition-[background-color,box-shadow]",
                state.playing
                  ? "bg-(--device-rec) shadow-[0_0_0.5em_var(--device-rec)] duration-0 drawn:bg-(--device-rec)!"
                  : "bg-(--device-meter-off) duration-(--duration-exit)",
              )}
            />
            <span className="min-w-0 truncate whitespace-nowrap">
              <span className="text-[1.05em] font-medium tracking-[-0.02em] text-ink">
                {activeRow?.valueText}
              </span>
              <span className="text-[0.8em] text-muted drawn:opacity-60!">
                {" "}
                / {activeRow?.label}
              </span>
            </span>
          </p>
        </div>

        {!fullscreen && (
          <div
            aria-hidden
            data-part="glass"
            className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] shadow-[inset_0_0_0_1px_var(--line)] [background:var(--screen-glass)]"
          />
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
 * FULL-PAGE STANDALONE STUDIO (/title-crawl)
 * ─────────────────────────────────────────────────────────────────────────── */

export function TitleCrawlFullscreen() {
  const [state, setState] = useState<PlaygroundState>(INITIAL_STATE);

  const patch = useCallback((p: Partial<PlaygroundState>) => {
    setState((prev) => ({ ...prev, ...p }));
  }, []);

  const reset = useCallback(() => {
    setState((prev) => ({ ...INITIAL_STATE, text: prev.text, theme: prev.theme }));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "r" || e.key === "R") {
        play("press");
        reset();
      } else if (e.key === "g" || e.key === "G") {
        e.preventDefault();
        play("press", { gain: 0.65 });
        setState((prev) => ({ ...prev, showGrid: !prev.showGrid }));
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        play("press", { gain: 0.6 });
        setState((prev) => ({ ...prev, showFocus: !prev.showFocus }));
      } else if (e.key === " " && !e.repeat) {
        e.preventDefault();
        play("press");
        setState((prev) => ({ ...prev, playing: !prev.playing }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reset]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-canvas">
      <PerspectiveBrowser state={state} onPatch={patch} fullscreen onReset={reset} />
    </main>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
 * STUDY DEMO (Rendered on / Slab Player & /c/title-crawl)
 * ─────────────────────────────────────────────────────────────────────────── */

export default function TitleCrawlDemo() {
  const [state, setState] = useState<PlaygroundState>(INITIAL_STATE);
  const rootRef = useRef<HTMLDivElement>(null);

  const patch = useCallback((p: Partial<PlaygroundState>) => {
    setState((prev) => ({ ...prev, ...p }));
  }, []);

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

  return (
    <div
      ref={rootRef}
      className="@container mx-auto w-full max-w-[540px] select-none player:absolute player:inset-4 player:flex player:w-auto player:max-w-none player:flex-col"
    >
      <PerspectiveBrowser state={state} onPatch={patch} />
    </div>
  );
}
