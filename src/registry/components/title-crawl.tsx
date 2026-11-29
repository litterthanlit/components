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
 * Perspective Chamber & Morphable Ellipsoid Orb — with File-Browser Controls
 *
 * Regions of one ground parted by 1px hairlines (matching the Slab player's
 * own screens like File Browser):
 *   - Top path bar: breadcrumb (`Title Crawl / Box · Right`) + live copy input
 *   - Left control list: every parameter with an icon and live readout,
 *     selected by the player's spring-gliding blue accent bar (`springs.snappy`).
 *     Click or drag any row horizontally, or step with ↑ ↓ ← → to sculpt live.
 *   - Right 3D stage: real CSS preserve-3d gridded chamber (draggable yellow
 *     optical focus back wall + wall-following text), seamless 3-Wall Wrap,
 *     and morphable wireframe Orb / Eclipse (Outside & Inside, matrix3d glyphs).
 *   - Bottom footer: tactile physical keycaps (`↑`, `↓`, `←`, `→`, `space`)
 *     beside a glowing red status light and live tabular readout.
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

const SPACES: readonly SpaceMode[] = ["box", "wrap", "orb"];
const WALLS: readonly WallFace[] = ["right", "floor", "left", "ceiling", "tunnel"];
const SPACE_LABELS: Record<SpaceMode, string> = { box: "Box", wrap: "3-Wall", orb: "Orb" };
const WALL_LABELS: Record<WallFace, string> = {
  right: "Right",
  floor: "Floor",
  left: "Left",
  ceiling: "Ceiling",
  tunnel: "All 4",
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

/* ── 3D Vector & Ellipsoid Helpers ──────────────────────────────────────── */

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

/* ── Shared 3D Stage: Gridded Perspective Chamber + Morphable Orb ───────── */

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
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setBoxSize({ w, h });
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
      const bp = st.theme === "blueprint";
      const rW = Math.max(140, Math.round(w * (bp ? 0.88 : 1)));
      const rH = Math.max(96, Math.round(h * (bp ? 0.82 : 1)));
      const unit = Math.min(rW, rH);
      const dPx = Math.max(110, Math.round(unit * st.depth));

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
        const baseR = Math.min(w, h) * (isInside ? 0.56 : 0.34);
        const Rx = baseR * st.ellipseX;
        const Ry = baseR * st.ellipseY;
        const Rz = baseR * Math.sqrt(st.ellipseX * 0.8 + 0.2);

        const fov = Math.max(Rz * (isInside ? 1.52 : 1.65), unit * st.lens);
        const zCenter = isInside ? Rz * 0.14 : -baseR * (st.depth - 1.0) * 0.55;
        const cxp = w * 0.5;
        const cyp = h * 0.5;
        const ox = w * st.focusX;
        const oy = h * st.focusY;

        const rotX = spin.pitch + (st.tilt * Math.PI) / 180;
        const rotY = spin.yaw + (st.pan * Math.PI) / 180;
        const rotZ = -0.09;
        const Rmat = makeRotMatrix(rotX, rotY, rotZ);

        const project = (p: Vec3) => {
          const pz = p[2] + zCenter;
          const denom = Math.max(36, fov - pz);
          const s = fov / denom;
          return {
            x: ox + (cxp + p[0] - ox) * s,
            y: oy + (cyp + p[1] - oy) * s,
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
          } else if (st.theme === "blueprint") {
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
            const backFloor = Math.max(0.04, 0.16 * (1 - st.fog * 0.75));
            op = backFloor + Math.pow(frontness, 2.2) * (1 - backFloor);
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
    (e: ReactPointerEvent<HTMLDivElement>) => {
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

  const orbBaseR = Math.min(boxSize.w, boxSize.h) * (state.orbView === "inside" ? 0.56 : 0.34);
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
      className={cx(
        "relative select-none overflow-hidden touch-none",
        dragging ? "cursor-grabbing" : "cursor-grab",
        className,
      )}
      style={{
        background: transparentBg ? "transparent" : theme.stageBg,
        perspective: `${state.space === "orb" ? Math.round(orbFov) : lensPx}px`,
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
          {/* BACK WALL — OPTICAL FOCUS PLANE (Leica rangefinder brackets on Slab glass, yellow box in Blueprint) */}
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: `${roomW}px`,
              height: `${roomH}px`,
              marginLeft: `${-roomW / 2}px`,
              marginTop: `${-roomH / 2}px`,
              transform: `translate3d(0, 0, ${-depthPx}px)`,
              backgroundColor: state.showFocus ? theme.focusFill : "transparent",
              boxShadow: isBlueprint && state.showFocus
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
                {/* Four precision optical corner focus brackets (Leica / Braun ground-glass reticle) */}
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

          {/* OUTER FRONT FRAME OUTLINE (Blueprint sketch mode only; Slab/Dark opens flush from pane edges) */}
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
              strokeDasharray="2 3.5"
            />
            <path
              ref={orbRimRef}
              fill={theme.focusFill}
              stroke={theme.focusStroke}
              strokeWidth={1.2}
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
              stroke={dragging && !isBlueprint ? "var(--accent)" : theme.focusStroke}
              strokeWidth={1.15}
              opacity={isBlueprint ? 0.9 : 0.62}
            />
          </svg>

          <div
            className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0"
            style={{ transformStyle: "preserve-3d", zIndex: 4 }}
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
                  fontWeight: 500,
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
 * FILE-BROWSER STYLE CONTROLS INSPECTOR
 *
 * Exact visual & tactile grammar of File Browser:
 *   - Top path bar with icon + breadcrumb + live text edit
 *   - Left scrollable control list with the spring-gliding blue accent bar
 *     (`--bar`, `springs.snappy`, `bg-accent`, `text-accent-ink`)
 *   - Hairline-parted right 3D Perspective Stage
 *   - Bottom tactile beveled keycaps (`↑`, `↓`, `←`, `→`, `space`) + red dot readout
 * ─────────────────────────────────────────────────────────────────────────── */

type ControlRowDef = {
  id: string;
  label: string;
  valueText: string;
  icon: ReactNode;
  step: (dir: -1 | 1) => void;
  scrub?: (dxPx: number) => void;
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

function ControlRowContent({ row, bar }: { row: ControlRowDef; bar?: boolean }) {
  return (
    <>
      <span
        className={cx(
          "grid size-[1.1em] shrink-0 place-items-center",
          bar ? "text-accent-ink" : "text-muted drawn:opacity-60!",
        )}
      >
        {row.icon}
      </span>
      <span
        className={cx(
          "min-w-0 flex-1 truncate text-[0.96em] tracking-[-0.01em]",
          bar ? "text-accent-ink font-medium" : "text-ink",
        )}
      >
        {row.label}
      </span>
      <span
        className={cx(
          "shrink-0 text-right font-mono text-[0.78em] tabular-nums",
          bar ? "text-accent-ink/90" : "text-muted drawn:opacity-60!",
        )}
      >
        {row.valueText}
      </span>
    </>
  );
}

function buildControlRows(
  state: PlaygroundState,
  patch: (p: Partial<PlaygroundState>) => void,
  fullSet: boolean,
): ControlRowDef[] {
  const selectSpace = (next: SpaceMode) => {
    if (next === "box") {
      const [fx, fy] = WALL_FOCUS_DEFAULTS[state.wall];
      patch({ space: next, focusX: fx, focusY: fy });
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
      icon: state.space === "orb" ? ICONS.orb : ICONS.chamber,
      step: (dir) => {
        const idx = SPACES.indexOf(state.space);
        selectSpace(SPACES[mod(idx + dir, SPACES.length)]);
      },
    },
  ];

  if (state.space === "box") {
    rows.push({
      id: "wall",
      label: "Wall",
      valueText: WALL_LABELS[state.wall],
      icon: ICONS.wall,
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
        step: () => patch({ orbView: state.orbView === "outside" ? "inside" : "outside" }),
      },
      {
        id: "morph",
        label: "Morph",
        valueText: orbPresetLabel,
        icon: ICONS.morph,
        step: (dir) => {
          const idx = orbPresetIndex >= 0 ? orbPresetIndex : 1;
          const next = ORB_PRESETS[mod(idx + dir, ORB_PRESETS.length)];
          patch({ ellipseX: next.ellipseX, ellipseY: next.ellipseY });
        },
        scrub: (dx) =>
          patch({
            ellipseX: Number(clamp(state.ellipseX + dx * 0.008, 0.45, 1.85).toFixed(2)),
          }),
      },
    );
  }

  rows.push(
    {
      id: "depth",
      label: "Depth",
      valueText: `${state.depth.toFixed(2)}×`,
      icon: ICONS.depth,
      step: (dir) =>
        patch({ depth: Number(clamp(state.depth + dir * 0.15, 0.45, 2.8).toFixed(2)) }),
      scrub: (dx) =>
        patch({ depth: Number(clamp(state.depth + dx * 0.012, 0.45, 2.8).toFixed(2)) }),
    },
    {
      id: "lens",
      label: "Lens",
      valueText: `${Math.round(state.lens * 35)} mm`,
      icon: ICONS.lens,
      step: (dir) =>
        patch({ lens: Number(clamp(state.lens + dir * 0.1, 0.48, 2.2).toFixed(2)) }),
      scrub: (dx) =>
        patch({ lens: Number(clamp(state.lens + dx * 0.009, 0.48, 2.2).toFixed(2)) }),
    },
  );

  if (fullSet && state.space === "orb") {
    rows.push(
      {
        id: "ellipseX",
        label: "Ellipse X",
        valueText: `${state.ellipseX.toFixed(2)}×`,
        icon: ICONS.pan,
        step: (dir) =>
          patch({ ellipseX: Number(clamp(state.ellipseX + dir * 0.08, 0.45, 1.85).toFixed(2)) }),
        scrub: (dx) =>
          patch({ ellipseX: Number(clamp(state.ellipseX + dx * 0.008, 0.45, 1.85).toFixed(2)) }),
      },
      {
        id: "ellipseY",
        label: "Ellipse Y",
        valueText: `${state.ellipseY.toFixed(2)}×`,
        icon: ICONS.tilt,
        step: (dir) =>
          patch({ ellipseY: Number(clamp(state.ellipseY + dir * 0.08, 0.35, 1.45).toFixed(2)) }),
        scrub: (dx) =>
          patch({ ellipseY: Number(clamp(state.ellipseY + dx * 0.007, 0.35, 1.45).toFixed(2)) }),
      },
    );
  } else if (fullSet) {
    rows.push(
      {
        id: "pan",
        label: "Pan",
        valueText: `${state.pan > 0 ? "+" : ""}${state.pan}°`,
        icon: ICONS.pan,
        step: (dir) => patch({ pan: clamp(state.pan + dir * 5, -35, 35) }),
        scrub: (dx) => patch({ pan: Math.round(clamp(state.pan + dx * 0.35, -35, 35)) }),
      },
      {
        id: "tilt",
        label: "Tilt",
        valueText: `${state.tilt > 0 ? "+" : ""}${state.tilt}°`,
        icon: ICONS.tilt,
        step: (dir) => patch({ tilt: clamp(state.tilt + dir * 5, -30, 30) }),
        scrub: (dx) => patch({ tilt: Math.round(clamp(state.tilt + dx * 0.3, -30, 30)) }),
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
      step: (dir) =>
        patch({ speed: Number(clamp(state.speed + dir * 0.25, -2.2, 3.0).toFixed(2)) }),
      scrub: (dx) =>
        patch({ speed: Number(clamp(state.speed + dx * 0.02, -2.2, 3.0).toFixed(2)) }),
    },
    {
      id: "size",
      label: "Size",
      valueText: `${Math.round(state.size * 100)}%`,
      icon: ICONS.size,
      step: (dir) =>
        patch({ size: Number(clamp(state.size + dir * 0.1, 0.55, 1.65).toFixed(2)) }),
      scrub: (dx) =>
        patch({ size: Number(clamp(state.size + dx * 0.007, 0.55, 1.65).toFixed(2)) }),
    },
    {
      id: "bands",
      label: "Bands",
      valueText: `${state.bands} ${state.bands === 1 ? "row" : "rows"}`,
      icon: ICONS.bands,
      step: (dir) => patch({ bands: clamp(state.bands + dir, 1, 3) }),
    },
    {
      id: "grid",
      label: "Grid",
      valueText: state.showGrid ? `${state.gridDivs}×${state.gridDivs}` : "Off",
      icon: ICONS.grid,
      step: (dir) => {
        if (!state.showGrid) {
          patch({ showGrid: true });
        } else if (dir < 0 && state.gridDivs <= 2) {
          patch({ showGrid: false });
        } else {
          patch({ gridDivs: clamp(state.gridDivs + dir, 2, 8) });
        }
      },
    },
    {
      id: "focus",
      label: "Focus",
      valueText: state.showFocus ? "On" : "Off",
      icon: ICONS.focus,
      step: () => patch({ showFocus: !state.showFocus }),
    },
  );

  if (fullSet) {
    rows.push(
      {
        id: "fog",
        label: "Depth Fog",
        valueText: `${Math.round(state.fog * 100)}%`,
        icon: ICONS.fog,
        step: (dir) =>
          patch({ fog: Number(clamp(state.fog + dir * 0.1, 0, 1).toFixed(2)) }),
        scrub: (dx) =>
          patch({ fog: Number(clamp(state.fog + dx * 0.006, 0, 1).toFixed(2)) }),
      },
      {
        id: "theme",
        label: "Finish",
        valueText: THEMES[state.theme].label,
        icon: ICONS.theme,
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
  const hoverPos = useRef({ x: -1, y: -1 });
  const scrubRef = useRef<{ active: boolean; rowId: string; lastX: number; moved: boolean }>({
    active: false,
    rowId: "",
    lastX: 0,
    moved: false,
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

  // Smooth File-Browser spring driving the blue selection bar (`--bar`)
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

  const adjustActive = (dir: -1 | 1) => {
    play("tick", { gain: 0.75, pitch: dir > 0 ? 1.04 : 0.96 });
    flashBar();
    activeRow?.step(dir);
  };

  const togglePlay = () => {
    play("press");
    onPatch({ playing: !state.playing });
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
    if (i !== currentIdx) {
      play("tick", { gain: 0.5, pitch: detent() });
      setSelectedId(row.id);
    }
    scrubRef.current = { active: true, rowId: row.id, lastX: e.clientX, moved: false };
    focusQuietly(listRef.current);
  };

  const onRowPointerMove = (e: ReactPointerEvent<HTMLDivElement>, row: ControlRowDef, i: number) => {
    if (scrubRef.current.active && scrubRef.current.rowId === row.id) {
      const dx = e.clientX - scrubRef.current.lastX;
      if (Math.abs(dx) >= 3) {
        scrubRef.current.lastX = e.clientX;
        scrubRef.current.moved = true;
        if (row.scrub) {
          row.scrub(dx);
        } else if (Math.abs(dx) >= 18) {
          row.step(dx > 0 ? 1 : -1);
          play("tick", { gain: 0.6, pitch: detent() });
        }
      }
      return;
    }
    if (e.pointerType !== "mouse") return;
    if (e.clientX === hoverPos.current.x && e.clientY === hoverPos.current.y) return;
    hoverPos.current = { x: e.clientX, y: e.clientY };
    if (i !== currentIdx) {
      play("tick", { gain: 0.35, pitch: detent() });
      setSelectedId(row.id);
    }
  };

  const onRowPointerUp = (e: ReactPointerEvent<HTMLDivElement>, row: ControlRowDef) => {
    if (!scrubRef.current.active || scrubRef.current.rowId !== row.id) return;
    const didMove = scrubRef.current.moved;
    scrubRef.current.active = false;
    if (!didMove) {
      play("select", { gain: 0.55 });
      flashBar();
      row.step(1);
    }
  };

  const crumbTail =
    state.space === "box"
      ? `Box · ${WALL_LABELS[state.wall]}`
      : state.space === "wrap"
        ? "3-Wall Wrap"
        : `Orb · ${state.orbView === "inside" ? "Inside" : "Outside"}`;

  const rowClass =
    "absolute inset-x-0 flex h-(--row) items-center gap-[0.6em] pl-[0.95em] pr-[0.95em] select-none";

  // Theme class overrides when Dark or Blueprint is selected in fullscreen studio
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
      {/* The Screen: one ground parted by 1px hairlines (dissolves bezel on the Slab) */}
      <div
        data-part={fullscreen ? undefined : "screen"}
        className={cx(
          "relative isolate flex flex-1 flex-col overflow-hidden bg-canvas text-ink",
          fullscreen ? "h-full" : "rounded-[1.1em] player:h-full player:rounded-none player:bg-transparent",
        )}
      >
        {/* TOP PATH BAR (identical height & hairline grammar to File Browser) */}
        <div className="flex h-[2.6em] shrink-0 items-center justify-between gap-3 px-[1.05em] text-muted shadow-[0_1px_0_var(--line)] drawn:border-b">
          <div className="flex min-w-0 items-center gap-[0.45em] text-[0.92em] tracking-[-0.01em]">
            {fullscreen ? (
              <Link href="/" className="transition-colors hover:text-ink">
                ← Player
              </Link>
            ) : (
              <span className="shrink-0">{ICONS.chamber}</span>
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

          {/* Live Copy Input + Studio / Reset link */}
          <div className="flex shrink-0 items-center gap-2.5">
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
              className="w-[10.5em] truncate bg-transparent text-right font-mono text-[0.78em] uppercase tracking-[0.06em] text-muted outline-none transition-colors focus:text-ink sm:w-[15em]"
            />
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

        {/* MIDDLE HAIRLINE SPLIT: Left Spring-Bar Control List + Right Live 3D Stage */}
        <div
          className={cx(
            "relative flex min-h-0 flex-1",
            !fullscreen && "h-[14.1em] player:h-auto",
          )}
        >
          {/* Left Control List with gliding blue accent bar */}
          <div
            className={cx(
              "relative shrink-0 overflow-hidden",
              fullscreen ? "w-[220px] sm:w-[252px]" : "w-[41%] max-w-[216px] min-w-[144px]",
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
                    onPointerMove={(e) => onRowPointerMove(e, row, i)}
                    onPointerUp={(e) => onRowPointerUp(e, row)}
                    onPointerCancel={(e) => onRowPointerUp(e, row)}
                    className={cx(rowClass, row.scrub ? "cursor-ew-resize" : "cursor-pointer")}
                    style={{ top: `calc(${i} * var(--row))` }}
                  >
                    <ControlRowContent row={row} />
                  </div>
                ))}

                {/* Signature File-Browser spring-gliding blue accent bar */}
                <div
                  ref={overlayRef}
                  aria-hidden
                  data-bar
                  className="group/bar pointer-events-none absolute inset-0 text-accent-ink"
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

          {/* Right Live 3D Stage Pane (parted by 1px hairline) */}
          <div
            data-part={fullscreen ? undefined : "face"}
            className="relative min-w-0 flex-1 overflow-hidden shadow-[inset_1px_0_0_var(--line)] drawn:border-l"
          >
            <PerspectiveStage
              state={state}
              onPatch={onPatch}
              fullscreen={fullscreen}
              transparentBg={!fullscreen}
              className="h-full w-full"
            />
          </div>
        </div>

        {/* BOTTOM FOOTER: Tactile File-Browser Keycaps + Red Status Light + Readout */}
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="flex h-[2.75em] shrink-0 items-center gap-[0.3em] px-[0.55em] shadow-[0_-1px_0_var(--line)] drawn:border-t"
        >
          <FooterKey cap="up" onPress={() => moveRow(-1)} />
          <FooterKey cap="down" onPress={() => moveRow(1)} />
          <FooterKey cap="left" onPress={() => adjustActive(-1)} />
          <FooterKey cap="right" onPress={() => adjustActive(1)} />
          <FooterKey cap="space" onPress={togglePlay} />

          {/* Printed in page ink, identical to File Browser's readout */}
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

        {/* Glass sheen overlay (dissolves automatically on the Slab) */}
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
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "r" || e.key === "R") {
        play("press");
        reset();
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

  return (
    <div
      ref={rootRef}
      className="@container mx-auto w-full max-w-[540px] select-none player:absolute player:inset-4 player:flex player:w-auto player:max-w-none player:flex-col"
    >
      <PerspectiveBrowser state={state} onPatch={patch} />
    </div>
  );
}
