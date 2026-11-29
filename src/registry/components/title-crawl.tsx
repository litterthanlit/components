"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { createSpring, focusQuietly, springs, type Spring } from "@/design-system";
import { hostTransport, play } from "@/lib/sound";

/*
 * A perspective playground on a field-recorder plate: an anamorphic 2.35:1
 * stage over a black-glass text LCD, three scene presets and four motorized
 * rotary knobs for Depth (focal length), Tilt (pitch), Turn (yaw) and Roll.
 *
 * Dragging directly on the stage pulls the vanishing point (perspective-origin)
 * anywhere across the frame under a fine optical crosshair so you can feel how
 * moving the horizon warps perception in real time. Turning the knobs bends
 * the lens from a dramatic 14 mm wide-angle wedge to a flat 68 mm telephoto
 * and rotates the text plane freely across all three axes (±72° pitch and yaw,
 * ±45° roll). Scrolling over the screen zooms the Depth knob in lockstep.
 *
 * Pressing a preset (Wedge, Crawl, Drift) motors all four knobs into position
 * on gentle springs with a 70 ms stagger, clicking through every detent they
 * pass while the vanishing point glides across the glass. A hand on any knob,
 * on the vanishing point or in the text LCD takes over immediately and stops
 * the automatic demo for good. Every frame writes transforms, opacities and
 * knob angles straight to the DOM with zero React re-renders.
 */

export type CrawlPreset = "wedge" | "crawl" | "drift";

export type PerspectiveValues = {
  /** Perspective distance in em (6 em ≈ 14 mm extreme wide-angle to 28 em ≈ 68 mm flat). */
  depth: number;
  /** RotateX in degrees (+ leans the top away like an opening crawl; − looms overhead). */
  tilt: number;
  /** RotateY in degrees (− looms huge on the right like a wedge; + looms on the left). */
  turn: number;
  /** RotateZ in degrees (+ slopes the baseline down-right). */
  roll: number;
  /** Vanishing point X in percent (10–90). */
  ox: number;
  /** Vanishing point Y in percent (10–90). */
  oy: number;
};

type SlotFrame = {
  x: number; // em
  y: number; // em
  z: number; // em
  scale: number;
  opacity: number;
};

type KnobParam = "depth" | "tilt" | "turn" | "roll";

type KnobSpec = {
  key: KnobParam;
  label: string;
  min: number;
  max: number;
  detents: number;
  bipolar?: boolean;
  home: number;
  format: (v: number) => string;
};

const KNOBS: KnobSpec[] = [
  { key: "depth", label: "Depth", min: 6, max: 28, detents: 22, home: 10, format: (v) => `${Math.round(v * 2.4)} mm` },
  {
    key: "tilt",
    label: "Tilt",
    min: -72,
    max: 72,
    detents: 24,
    bipolar: true,
    home: 0,
    format: (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))}°`,
  },
  {
    key: "turn",
    label: "Turn",
    min: -72,
    max: 72,
    detents: 24,
    bipolar: true,
    home: 0,
    format: (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))}°`,
  },
  {
    key: "roll",
    label: "Roll",
    min: -45,
    max: 45,
    detents: 18,
    bipolar: true,
    home: 0,
    format: (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))}°`,
  },
];

const PRESETS: { id: CrawlPreset; label: string; values: PerspectiveValues }[] = [
  { id: "wedge", label: "Wedge", values: { depth: 10, tilt: 0, turn: -54, roll: 15, ox: 34, oy: 34 } },
  { id: "crawl", label: "Crawl", values: { depth: 10, tilt: 66, turn: 0, roll: 0, ox: 50, oy: 24 } },
  { id: "drift", label: "Drift", values: { depth: 15, tilt: 12, turn: 42, roll: 25, ox: 50, oy: 48 } },
];

const PRESET_MAP: Record<CrawlPreset, PerspectiveValues> = {
  wedge: PRESETS[0].values,
  crawl: PRESETS[1].values,
  drift: PRESETS[2].values,
};

const SLOTS = 5;
const MORPH_S = 0.45; // s to blend slot trajectories between presets
const SWEEP = 270; // deg sweep of each rotary knob
const SEGMENTS = 15; // LED arc segments round each collar
const PX_PER_DETENT = 6;
const VP_MIN = 10; // % clamp for vanishing-point drag
const VP_MAX = 90;
const VP_TICK = 8; // % of vanishing-point travel per tick
const STAGGER_MS = 70; // ms between knobs joining a preset recall
const CYCLE_MS = 3500; // ms per preset while untouched
const DEFAULT_TEXT = "we are outside right now";

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fract = (v: number) => ((v % 1) + 1) % 1;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const detentPitch = () => 0.96 + Math.random() * 0.08;

/** Fifteen short radial ticks round a knob collar from −135° to +135°, rounded to two decimals for SSR. */
const ARC_SEGMENTS = Array.from({ length: SEGMENTS }, (_, i) => {
  const a = ((-SWEEP / 2 + (i * SWEEP) / (SEGMENTS - 1) - 90) * Math.PI) / 180;
  const p = (r: number) => `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
  return `M${p(42.5)}L${p(47.5)}`;
});

function indexOf(v: number, min: number, max: number, detents: number) {
  const f = (v - min) / (max - min);
  return Math.round(clamp(f, 0, 1) * detents);
}

function valueAt(i: number, min: number, max: number, detents: number) {
  const v = min + ((max - min) * i) / detents;
  return Math.round(v * 100) / 100;
}

/**
 * Computes one text slot's 3D pose in em and its depth opacity for a given
 * preset path and phase (in seconds). Slots rasterize at 4.2 em and scale down
 * here so giant foreground letters stay crisp under wide-angle magnification.
 */
function slotAt(preset: CrawlPreset, index: number, phase: number, lineEm: number): SlotFrame {
  if (preset === "wedge") {
    if (index > 1) return { x: -12, y: 0.4, z: -12, scale: 0.56, opacity: 0 };
    const u = fract(0.5 + index * 0.5 + phase * 0.075);
    const x = lerp(-15, 11, u);
    const fadeIn = smoothstep(0.08, 0.28, u);
    const fadeOut = 1 - smoothstep(0.72, 0.94, u);
    return { x, y: 0.4, z: 0, scale: 0.59, opacity: fadeIn * fadeOut };
  }

  if (preset === "crawl") {
    const stride = Math.max(4.4, lineEm * 0.65 + 1.8);
    const span = stride * SLOTS;
    const u = fract(0.32 + index / SLOTS + phase * 0.07);
    const y = lerp(span * 0.36, -span * 0.64, u);
    const fadeIn = smoothstep(0.0, 0.14, u);
    const fadeOut = 1 - smoothstep(0.56, 0.98, u);
    return { x: 0, y, z: -1.8, scale: 0.49, opacity: fadeIn * fadeOut };
  }

  // Drift: single sculptural oblique line with generous negative space.
  if (index > 1) return { x: 0, y: 0, z: -12, scale: 0.36, opacity: 0 };
  const u = fract(0.5 + index * 0.5 + phase * 0.078);
  const x = lerp(-16, 16, u);
  const y = lerp(-1.1, 1.1, u);
  const fadeIn = smoothstep(0.14, 0.32, u);
  const fadeOut = 1 - smoothstep(0.68, 0.86, u);
  return { x, y, z: -1.5, scale: 0.38, opacity: fadeIn * fadeOut };
}

/* --- Compact motorized rotary knob ---------------------------------------- */

type DialKnobProps = {
  spec: KnobSpec;
  value: number;
  onChange: (value: number) => void;
  /** Called on every spring tick with the smooth live value so the 3D camera moves in lockstep. */
  onLive: (value: number) => void;
  /** Whether motor-driven detents may sound (hand turns always sound). */
  canMotorSound: () => boolean;
};

function DialKnob({ spec, value, onChange, onLive, canMotorSound }: DialKnobProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const spring = useRef<Spring | null>(null);
  const index = useRef(-1);
  const byHand = useRef<number | null>(null);
  const handActive = useRef(false);
  const drag = useRef<{ id: number; x: number; y: number; from: number } | null>(null);
  const props = useRef({ spec, onChange, onLive, canMotorSound });
  useLayoutEffect(() => {
    props.current = { spec, onChange, onLive, canMotorSound };
  });

  useLayoutEffect(() => {
    const root = rootRef.current!;
    const lights = [...root.querySelectorAll<SVGPathElement>("[data-segment]")];
    const centre = (SEGMENTS - 1) / 2;
    let shown = -1;

    const s = createSpring(0, springs.gentle, (deg) => {
      const { spec: sp, onLive: live, canMotorSound: audible } = props.current;
      root.style.setProperty("--a", `${(deg - SWEEP / 2).toFixed(2)}deg`);
      const f = clamp(deg / SWEEP, 0, 1);
      const at = f * (SEGMENTS - 1);
      lights.forEach((light, i) => {
        const on = sp.bipolar
          ? at >= centre
            ? i >= centre && i <= at + 0.5
            : i <= centre && i >= at - 0.5
          : f > 0 && i <= at + 0.5;
        if (on) light.dataset.on = "";
        else delete light.dataset.on;
      });
      const smoothVal = sp.min + (sp.max - sp.min) * f;
      live(smoothVal);
      const detent = Math.round(f * sp.detents);
      if (detent !== shown) {
        if (shown !== -1 && (handActive.current || audible())) {
          play("tick", { gain: 0.48, pitch: 0.9 + (detent / sp.detents) * 0.25 });
        }
        shown = detent;
        if (readoutRef.current) {
          readoutRef.current.textContent = sp.format(valueAt(detent, sp.min, sp.max, sp.detents));
        }
      }
    });
    spring.current = s;
    return () => s.stop();
  }, []);

  useLayoutEffect(() => {
    const s = spring.current!;
    const first = index.current === -1;
    const i = indexOf(value, spec.min, spec.max, spec.detents);
    index.current = i;
    const target = (i / spec.detents) * SWEEP;
    if (first || byHand.current === value || reducedMotion()) {
      s.jump(target);
    } else {
      handActive.current = false;
      s.set(target);
    }
    byHand.current = null;
  }, [value, spec.min, spec.max, spec.detents]);

  function turnTo(i: number, hand: boolean) {
    const next = clamp(i, 0, spec.detents);
    if (next === index.current) {
      play("bump", { gain: 0.45 });
      return;
    }
    index.current = next;
    const v = valueAt(next, spec.min, spec.max, spec.detents);
    handActive.current = true;
    if (hand) byHand.current = v;
    onChange(v);
  }

  const onWheelStep = useEffectEvent((up: boolean) => turnTo(index.current + (up ? 1 : -1), true));
  useEffect(() => {
    const el = rootRef.current!;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      acc -= e.deltaY;
      if (Math.abs(acc) < 28) return;
      onWheelStep(acc > 0);
      acc = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const page = Math.max(1, Math.round(spec.detents / 8));
    const delta = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: page, PageDown: -page }[e.key];
    if (delta) turnTo(index.current + delta, false);
    else if (e.key === "Home") turnTo(0, false);
    else if (e.key === "End") turnTo(spec.detents, false);
    else if (e.key === "0") turnTo(indexOf(spec.home, spec.min, spec.max, spec.detents), false);
    else return;
    e.preventDefault();
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    focusQuietly(e.currentTarget);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: index.current };
    play("press", { gain: 0.55 });
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const travel = e.clientX - d.x - (e.clientY - d.y);
    const next = clamp(d.from + Math.round(travel / (PX_PER_DETENT * (e.shiftKey ? 3 : 1))), 0, spec.detents);
    if (next !== index.current) turnTo(next, true);
  }

  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    play("release", { gain: 0.55 });
  }

  const initDeg = ((indexOf(value, spec.min, spec.max, spec.detents) / spec.detents) * SWEEP - SWEEP / 2).toFixed(2);

  return (
    <div className="flex flex-col items-center gap-[0.3em]">
      <div
        ref={rootRef}
        role="slider"
        tabIndex={0}
        aria-label={spec.label}
        aria-orientation="vertical"
        aria-valuemin={spec.min}
        aria-valuemax={spec.max}
        aria-valuenow={value}
        aria-valuetext={spec.format(value)}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDoubleClick={() => {
          turnTo(indexOf(spec.home, spec.min, spec.max, spec.detents), false);
          play("select", { gain: 0.45 });
        }}
        className="relative size-[4.2em] cursor-ns-resize touch-none rounded-full outline-offset-2"
        style={{ "--a": `${initDeg}deg` } as CSSProperties}
      >
        <svg aria-hidden data-part="light" viewBox="0 0 100 100" className="absolute inset-0 size-full">
          {ARC_SEGMENTS.map((d, i) => (
            <path
              key={i}
              data-segment
              d={d}
              strokeWidth="3.8"
              strokeLinecap="round"
              className="stroke-(--device-meter-off) transition-[stroke] duration-75 data-on:stroke-(--device-meter-on) drawn:stroke-(--device-draw-line)! drawn:data-on:stroke-(--device-draw-ink)!"
            />
          ))}
        </svg>

        <div
          aria-hidden
          data-part="collar"
          className="absolute inset-[15%] rounded-full bg-black/[0.035] p-[5%] shadow-(--device-recess) dark:bg-black/30"
        >
          <div data-part="cap" className="relative size-full rounded-full [background:var(--device-wheel-face)] shadow-(--device-wheel-shadow)">
            <div
              className="absolute inset-0 rounded-full drawn:[background:repeating-conic-gradient(from_var(--a),var(--device-draw-ink)_0_2.4deg,transparent_2.4deg_7.5deg)]!"
              style={{
                background: "repeating-conic-gradient(from var(--a), var(--device-meter-off) 0 1.8deg, transparent 1.8deg 7.5deg)",
                mask: "radial-gradient(circle closest-side, transparent 70%, #000 72%, #000 97%, transparent 100%)",
              }}
            />
            <div className="absolute inset-[16%] rounded-full [background:var(--device-wheel-face)] shadow-[0_0_0_1px_rgb(0_0_0/0.06),inset_0_1px_0_rgb(255_255_255/0.9)] dark:shadow-[0_0_0_1px_rgb(0_0_0/0.5),inset_0_1px_0_rgb(255_255_255/0.08)] drawn:outline drawn:outline-1 drawn:outline-(--device-draw-line)" />
            <div
              className="absolute inset-0 rounded-full drawn:[background:conic-gradient(from_calc(var(--a)-3.5deg),var(--device-draw-ink)_0_7deg,transparent_7deg)]!"
              style={{
                background: "conic-gradient(from calc(var(--a) - 4deg), var(--device-key-ink) 0 8deg, transparent 8deg)",
                mask: "radial-gradient(circle closest-side, transparent 28%, #000 30%, #000 64%, transparent 66%)",
              }}
            />
          </div>
        </div>
      </div>

      <span
        ref={readoutRef}
        aria-hidden
        data-part="lcd"
        className="min-h-[1.45em] min-w-[4.6em] rounded-[0.45em] px-[0.4em] py-[0.26em] text-center text-[0.68em] leading-none tabular-nums text-(--device-lcd-ink) [background:var(--device-lcd)] shadow-(--device-lcd-edge)"
      >
        {spec.format(value)}
      </span>
      <span
        aria-hidden
        data-part="lettering"
        className="block text-[0.58em] font-semibold uppercase leading-none tracking-[0.14em] text-(--device-label) [text-shadow:var(--device-engrave)]"
      >
        {spec.label}
      </span>
    </div>
  );
}

/* --- TitleCrawl: the reusable 3D perspective stage ------------------------ */

export type TitleCrawlProps = {
  /** The copy projected onto the 3D plane. */
  text: string;
  /** The motion path through perspective space. */
  preset: CrawlPreset;
  /** Controlled perspective parameters. */
  values: PerspectiveValues;
  /** Mutable live camera ref updated at 60 fps by the knobs' springs (optional for standalone use). */
  liveRef?: { current: PerspectiveValues };
  /** Assigned by TitleCrawl so external knob springs can repaint the camera even while paused. */
  syncRef?: { current: () => void };
  /** Whether the text advances along its path. */
  playing?: boolean;
  /** Called when a hand drags the vanishing point on the screen. */
  onOriginChange?: (ox: number, oy: number) => void;
  /** Called when a hand scrolls over the screen to bend the Depth lens. */
  onDepthDelta?: (deltaEm: number) => void;
  /** Called when double-clicking or pressing Home on the stage to reset the vanishing point. */
  onResetOrigin?: () => void;
  /** Called when Space is pressed on the focused stage. */
  onTogglePlay?: () => void;
  /** Called on any direct interaction with the stage. */
  onInteract?: () => void;
  className?: string;
};

/**
 * An anamorphic 2.35:1 3D perspective stage. Drag anywhere on the screen to
 * move the vanishing point under a subtle optical crosshair, scroll to zoom
 * the focal length, or double-click to return the vanishing point home.
 */
export function TitleCrawl({
  text,
  preset,
  values,
  liveRef,
  syncRef,
  playing = true,
  onOriginChange,
  onDepthDelta,
  onResetOrigin,
  onTogglePlay,
  onInteract,
  className = "",
}: TitleCrawlProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const crosshairRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const [draggingOrigin, setDraggingOrigin] = useState(false);

  const anim = useRef({
    preset,
    prevPreset: preset,
    phase: 0,
    prevPhase: 0,
    morph: 1,
    playing,
    lineEm: 4.5,
    ox: values.ox,
    oy: values.oy,
    visible: false,
    raf: 0,
    last: 0,
  });

  const vpSprings = useRef<{ ox: Spring; oy: Spring } | null>(null);
  const drag = useRef<{ id: number; lastX: number; lastY: number; ticked: number } | null>(null);
  const callbacks = useRef({ onOriginChange, onDepthDelta, onResetOrigin, onTogglePlay, onInteract, values });
  useLayoutEffect(() => {
    callbacks.current = { onOriginChange, onDepthDelta, onResetOrigin, onTogglePlay, onInteract, values };
  });

  const wakeRef = useRef<() => void>(() => {});
  const applyCameraRef = useRef<() => void>(() => {});

  const measure = useEffectEvent(() => {
    const slot = slotRefs.current[0];
    const stage = stageRef.current;
    if (!slot || !stage) return;
    const fs = parseFloat(getComputedStyle(stage).fontSize) || 13;
    anim.current.lineEm = Math.max(3.6, slot.offsetHeight / fs);
    wakeRef.current();
  });

  useLayoutEffect(() => {
    const a = anim.current;
    const screen = screenRef.current!;
    const stage = stageRef.current!;
    const camera = cameraRef.current!;
    const reduced = reducedMotion();

    function applyCamera() {
      const v = liveRef ? liveRef.current : callbacks.current.values;
      stage.style.perspective = `${v.depth.toFixed(2)}em`;
      stage.style.perspectiveOrigin = `${a.ox.toFixed(1)}% ${a.oy.toFixed(1)}%`;
      camera.style.transform = `rotateX(${v.tilt.toFixed(2)}deg) rotateY(${v.turn.toFixed(2)}deg) rotateZ(${v.roll.toFixed(2)}deg)`;
      if (crosshairRef.current) {
        crosshairRef.current.style.setProperty("--ox", `${a.ox.toFixed(1)}%`);
        crosshairRef.current.style.setProperty("--oy", `${a.oy.toFixed(1)}%`);
      }
    }

    function applySlots() {
      const m = a.morph >= 1 ? 1 : 1 - Math.pow(1 - a.morph, 3);
      for (let i = 0; i < SLOTS; i++) {
        const el = slotRefs.current[i];
        if (!el) continue;
        const next = slotAt(a.preset, i, a.phase, a.lineEm);
        let x = next.x;
        let y = next.y;
        let z = next.z;
        let scale = next.scale;
        let opacity = next.opacity;
        if (m < 1) {
          const prev = slotAt(a.prevPreset, i, a.prevPhase, a.lineEm);
          x = lerp(prev.x, next.x, m);
          y = lerp(prev.y, next.y, m);
          z = lerp(prev.z, next.z, m);
          scale = lerp(prev.scale, next.scale, m);
          opacity = lerp(prev.opacity, next.opacity, m);
        }
        el.style.transform = `translate3d(${x.toFixed(3)}em, ${y.toFixed(3)}em, ${z.toFixed(3)}em) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
      }
    }

    function frame(now: number) {
      const dt = Math.min(0.05, (now - (a.last || now)) / 1000);
      a.last = now;
      if (a.playing && !reduced) {
        a.phase += dt;
      }
      if (a.morph < 1) {
        a.morph = reduced ? 1 : Math.min(1, a.morph + dt / MORPH_S);
      }
      applyCamera();
      applySlots();
      const running = (a.playing && !reduced) || a.morph < 1;
      a.raf = a.visible && running ? requestAnimationFrame(frame) : 0;
    }

    function wake() {
      applyCamera();
      applySlots();
      const running = (a.playing && !reduced) || a.morph < 1;
      if (!a.raf && a.visible && running) {
        a.last = 0;
        a.raf = requestAnimationFrame(frame);
      }
    }

    const sp = {
      ox: createSpring(a.ox, springs.gentle, (v) => {
        a.ox = v;
        applyCamera();
      }),
      oy: createSpring(a.oy, springs.gentle, (v) => {
        a.oy = v;
        applyCamera();
      }),
    };
    vpSprings.current = sp;
    wakeRef.current = wake;
    applyCameraRef.current = applyCamera;
    if (syncRef) syncRef.current = applyCamera;

    const visibility = new IntersectionObserver(([entry]) => {
      a.visible = entry.isIntersecting;
      if (a.visible) wake();
      else if (a.raf) {
        cancelAnimationFrame(a.raf);
        a.raf = 0;
      }
    });
    visibility.observe(screen);

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(stage);

    applyCamera();
    applySlots();

    return () => {
      cancelAnimationFrame(a.raf);
      a.raf = 0;
      a.visible = false;
      sp.ox.stop();
      sp.oy.stop();
      vpSprings.current = null;
      if (syncRef) syncRef.current = () => {};
      visibility.disconnect();
      resizeObserver.disconnect();
    };
  }, [liveRef, syncRef]);

  useLayoutEffect(() => {
    measure();
  }, [text, preset]);

  useEffect(() => {
    anim.current.playing = playing;
    wakeRef.current();
  }, [playing]);

  // Apply updated knob values immediately even when playback is paused.
  useEffect(() => {
    applyCameraRef.current();
  }, [values.depth, values.tilt, values.turn, values.roll]);

  // Spring vanishing point when changed from outside (preset recall or reset); jump under a hand.
  useEffect(() => {
    const sp = vpSprings.current;
    if (!sp) return;
    if (drag.current || reducedMotion()) {
      sp.ox.jump(values.ox);
      sp.oy.jump(values.oy);
    } else {
      sp.ox.set(values.ox);
      sp.oy.set(values.oy);
    }
  }, [values.ox, values.oy]);

  // Preset path change: smoothly blend slot trajectories over 450 ms.
  const prevPresetProp = useRef(preset);
  useEffect(() => {
    if (prevPresetProp.current === preset) return;
    const a = anim.current;
    a.prevPreset = prevPresetProp.current;
    a.prevPhase = a.phase;
    a.preset = preset;
    a.phase = 0;
    a.morph = reducedMotion() ? 1 : 0;
    prevPresetProp.current = preset;
    wakeRef.current();
  }, [preset]);

  // Wheel over the screen bends the Depth lens directly.
  const onWheelDepth = useEffectEvent((deltaY: number) => {
    callbacks.current.onInteract?.();
    callbacks.current.onDepthDelta?.(deltaY > 0 ? 1 : -1);
  });
  useEffect(() => {
    const el = screenRef.current!;
    let acc = 0;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) < 28) return;
      onWheelDepth(acc);
      acc = 0;
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  function pointToOrigin(clientX: number, clientY: number) {
    const rect = screenRef.current!.getBoundingClientRect();
    const ox = Math.round(clamp(((clientX - rect.left) / rect.width) * 100, VP_MIN, VP_MAX));
    const oy = Math.round(clamp(((clientY - rect.top) / rect.height) * 100, VP_MIN, VP_MAX));
    return { ox, oy };
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    focusQuietly(e.currentTarget);
    e.currentTarget.setPointerCapture(e.pointerId);
    callbacks.current.onInteract?.();
    const { ox, oy } = pointToOrigin(e.clientX, e.clientY);
    drag.current = { id: e.pointerId, lastX: ox, lastY: oy, ticked: 0 };
    setDraggingOrigin(true);
    vpSprings.current?.ox.jump(ox);
    vpSprings.current?.oy.jump(oy);
    callbacks.current.onOriginChange?.(ox, oy);
    play("press", { gain: 0.5 });
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const { ox, oy } = pointToOrigin(e.clientX, e.clientY);
    const moved = Math.hypot(ox - d.lastX, oy - d.lastY);
    if (moved < 0.5) return;
    d.lastX = ox;
    d.lastY = oy;
    vpSprings.current?.ox.jump(ox);
    vpSprings.current?.oy.jump(oy);
    callbacks.current.onOriginChange?.(ox, oy);
    d.ticked += moved;
    if (d.ticked >= VP_TICK) {
      d.ticked %= VP_TICK;
      play("tick", { gain: 0.4, pitch: 0.92 + (1 - oy / 100) * 0.2 });
    }
  }

  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    setDraggingOrigin(false);
    play("release", { gain: 0.5 });
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === " ") {
      e.preventDefault();
      callbacks.current.onInteract?.();
      callbacks.current.onTogglePlay?.();
      return;
    }
    if (e.key === "Home" || e.key === "0") {
      e.preventDefault();
      callbacks.current.onInteract?.();
      callbacks.current.onResetOrigin?.();
      play("select", { gain: 0.5 });
      return;
    }
    const step = 6;
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;
    e.preventDefault();
    callbacks.current.onInteract?.();
    const ox = clamp(Math.round(anim.current.ox + dx), VP_MIN, VP_MAX);
    const oy = clamp(Math.round(anim.current.oy + dy), VP_MIN, VP_MAX);
    if (ox === Math.round(anim.current.ox) && oy === Math.round(anim.current.oy)) {
      play("bump", { gain: 0.45 });
      return;
    }
    callbacks.current.onOriginChange?.(ox, oy);
    play("tick", { gain: 0.48, pitch: detentPitch() });
  }

  const [initial] = useState(() => ({
    values,
    slots: Array.from({ length: SLOTS }, (_, i) => slotAt(preset, i, 0, 4.5)),
  }));

  const display = text.trim() || DEFAULT_TEXT;
  const wrapLong = display.length > 34;

  return (
    <div
      data-part="bezel"
      className={cx(
        "rounded-[0.7em] bg-(--device-rim) p-[0.28em] shadow-[0_1px_0_rgb(255_255_255/0.7),inset_0_1px_2px_rgb(0_0_0/0.6)] dark:shadow-[0_1px_0_rgb(255_255_255/0.06),inset_0_1px_2px_rgb(0_0_0/0.6)]",
        className,
      )}
    >
      <div
        ref={screenRef}
        role="group"
        tabIndex={0}
        aria-label="Perspective stage — drag or use arrow keys to move vanishing point, scroll to adjust depth, Space to pause, Home to reset"
        data-part="screen"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDoubleClick={() => {
          callbacks.current.onInteract?.();
          callbacks.current.onResetOrigin?.();
          play("select", { gain: 0.5 });
        }}
        onKeyDown={onKeyDown}
        className="relative block aspect-[2.35/1] cursor-crosshair touch-none rounded-[0.45em] bg-panel text-ink outline-offset-2"
      >
        {/* All 3D transforms and the optical crosshair live inside this clipped leaf wrapper. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          <div
            ref={stageRef}
            className="relative flex size-full items-center justify-center"
            style={{
              perspective: `${initial.values.depth}em`,
              perspectiveOrigin: `${initial.values.ox}% ${initial.values.oy}%`,
            }}
          >
            <div
              ref={cameraRef}
              className="relative flex size-full items-center justify-center [transform-style:preserve-3d]"
              style={{
                transform: `rotateX(${initial.values.tilt}deg) rotateY(${initial.values.turn}deg) rotateZ(${initial.values.roll}deg)`,
              }}
            >
              {initial.slots.map((init, i) => (
                <span
                  key={i}
                  ref={(el) => {
                    slotRefs.current[i] = el;
                  }}
                  className={cx(
                    "absolute text-center text-[4.2em] font-normal leading-[1.12] tracking-[-0.03em] [backface-visibility:hidden]",
                    wrapLong ? "max-w-[22ch] text-balance" : "whitespace-nowrap",
                  )}
                  style={{
                    transform: `translate3d(${init.x.toFixed(3)}em, ${init.y.toFixed(3)}em, ${init.z.toFixed(3)}em) scale(${init.scale.toFixed(3)})`,
                    opacity: Number(init.opacity.toFixed(3)),
                  } as CSSProperties}
                >
                  {display}
                </span>
              ))}
            </div>
          </div>

          {/* Optical vanishing-point crosshair: appears while a hand pulls the horizon across the screen. */}
          <div
            ref={crosshairRef}
            className={cx(
              "pointer-events-none absolute inset-0 transition-opacity ease-out",
              draggingOrigin ? "opacity-100 duration-75" : "opacity-0 duration-(--duration-exit)",
            )}
            style={{ "--ox": `${initial.values.ox}%`, "--oy": `${initial.values.oy}%` } as CSSProperties}
          >
            <span className="absolute inset-x-0 top-(--oy) h-px bg-ink/15 drawn:bg-(--device-draw-line)!" />
            <span className="absolute inset-y-0 left-(--ox) w-px bg-ink/15 drawn:bg-(--device-draw-line)!" />
            <span className="absolute left-(--ox) top-(--oy) size-[0.42em] -translate-x-1/2 -translate-y-1/2 rounded-full bg-(--device-hold) drawn:bg-(--device-draw-ink)!" />
          </div>
        </div>

        {/* Glass sheen over the screen, and its recessed edge. */}
        <span
          aria-hidden
          data-part="glass"
          className="pointer-events-none absolute inset-0 rounded-[inherit] [background:var(--screen-glass)] shadow-(--device-lcd-edge)"
        />
      </div>
    </div>
  );
}

/* --- Preset icons: three perspective silhouettes -------------------------- */

function PresetGlyph({ id }: { id: CrawlPreset }) {
  if (id === "wedge") {
    return (
      <svg viewBox="0 0 12 12" className="size-[0.85em] fill-none stroke-current" strokeWidth="1.35" strokeLinejoin="round">
        <path d="M2 4.3L10 2V10L2 7.7Z" />
      </svg>
    );
  }
  if (id === "crawl") {
    return (
      <svg viewBox="0 0 12 12" className="size-[0.85em] fill-none stroke-current" strokeWidth="1.35" strokeLinejoin="round">
        <path d="M3.6 2.4H8.4L10.3 9.6H1.7Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 12 12" className="size-[0.85em] fill-none stroke-current" strokeWidth="1.35" strokeLinecap="round">
      <path d="M2.2 3.8L9.8 8.2" />
      <path d="M3.6 7.8L8.4 10.2" opacity="0.45" />
    </svg>
  );
}

/* --- Demo: perspective playground with four motorized knobs --------------- */

export default function Demo() {
  const [text, setText] = useState(DEFAULT_TEXT);
  const [preset, setPreset] = useState<CrawlPreset>("wedge");
  const [values, setValues] = useState<PerspectiveValues>(PRESET_MAP.wedge);
  const [playing, setPlaying] = useState(false);
  const [cycling, setCycling] = useState(false);
  const [edited, setEdited] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const rootRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<PerspectiveValues>({ ...PRESET_MAP.wedge });
  const syncRef = useRef<() => void>(() => {});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const touched = useRef(false);

  function claimHand() {
    if (!touched.current) {
      touched.current = true;
      setCycling(false);
    }
  }

  /** Recalls a preset: motors all four knobs with a 70 ms stagger and springs the vanishing point. */
  function recall(next: CrawlPreset, byHand: boolean) {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (byHand) claimHand();
    const target = PRESET_MAP[next];
    setPreset(next);
    setEdited(false);
    if (byHand && !playing && !reducedMotion()) setPlaying(true);

    // Move vanishing point immediately on its springs, then stagger the four motorized knobs.
    setValues((v) => ({ ...v, ox: target.ox, oy: target.oy }));
    const keys: KnobParam[] = ["depth", "tilt", "turn", "roll"];
    if (reducedMotion()) {
      setValues(target);
    } else {
      timers.current = keys.map((k, i) =>
        setTimeout(() => {
          setValues((v) => ({ ...v, [k]: target[k] }));
        }, i * STAGGER_MS),
      );
    }
    if (byHand) {
      const label = PRESETS.find((p) => p.id === next)?.label ?? next;
      setAnnouncement(`${label} preset`);
    }
  }

  const powerUp = useEffectEvent(() => {
    if (hostTransport(rootRef.current) === "stop" || touched.current) return;
    if (reducedMotion()) return;
    setPlaying(true);
    setCycling(true);
  });

  useEffect(() => {
    const root = rootRef.current;
    const raf = requestAnimationFrame(powerUp);
    const host = root?.closest("[data-transport]");
    const observer = new MutationObserver(() => {
      if (hostTransport(root) === "play") powerUp();
    });
    if (host) observer.observe(host, { attributes: true, attributeFilter: ["data-transport"] });
    const pending = timers;
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      pending.current.forEach(clearTimeout);
    };
  }, []);

  const stepPreset = useEffectEvent(() => {
    const idx = PRESETS.findIndex((p) => p.id === preset);
    const next = PRESETS[(idx + 1) % PRESETS.length].id;
    recall(next, false);
  });

  useEffect(() => {
    if (!cycling) return;
    const id = setTimeout(stepPreset, CYCLE_MS);
    return () => clearTimeout(id);
  }, [cycling, preset]);

  function togglePlay() {
    claimHand();
    setPlaying((p) => {
      const next = !p;
      setAnnouncement(next ? "Playing" : "Paused");
      return next;
    });
  }

  function onPresetKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const next = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: PRESETS.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (next < 0 || next >= PRESETS.length || next === i) {
      play("bump", { gain: 0.5 });
      return;
    }
    play("tick", { pitch: detentPitch() });
    recall(PRESETS[next].id, true);
    rootRef.current?.querySelector<HTMLElement>(`[data-preset-key="${next}"]`)?.focus();
  }

  const chipState = !playing ? "hold" : edited ? "edit" : "run";
  const chipLabel = chipState === "hold" ? "Hold" : chipState === "edit" ? "Edit" : "Run";

  return (
    <div ref={rootRef} className="@container w-full max-w-[450px] select-none">
      <div
        data-part="plate"
        className="relative isolate animate-enter overflow-hidden rounded-[1.25em] p-[0.8em] text-[clamp(10px,3.4cqw,13px)] [background:var(--device-body)] shadow-[var(--device-body-edge),0_1px_2px_rgb(0_0_0/0.06),0_16px_32px_-18px_rgb(0_0_0/0.3)] @[26rem]:p-[0.95em]"
      >
        <div aria-hidden className="device-grain pointer-events-none absolute inset-0 -z-10 rounded-[inherit]" />

        <TitleCrawl
          text={text}
          preset={preset}
          values={values}
          liveRef={liveRef}
          syncRef={syncRef}
          playing={playing}
          onInteract={claimHand}
          onTogglePlay={togglePlay}
          onOriginChange={(ox, oy) => {
            setEdited(true);
            liveRef.current.ox = ox;
            liveRef.current.oy = oy;
            setValues((v) => ({ ...v, ox, oy }));
          }}
          onResetOrigin={() => {
            const target = PRESET_MAP[preset];
            setValues((v) => ({ ...v, ox: target.ox, oy: target.oy }));
            setAnnouncement("Vanishing point reset");
          }}
          onDepthDelta={(step) => {
            setEdited(true);
            const depthSpec = KNOBS[0];
            setValues((v) => {
              const cur = indexOf(v.depth, depthSpec.min, depthSpec.max, depthSpec.detents);
              const next = clamp(cur + step, 0, depthSpec.detents);
              if (next === cur) {
                play("bump", { gain: 0.4 });
                return v;
              }
              return { ...v, depth: valueAt(next, depthSpec.min, depthSpec.max, depthSpec.detents) };
            });
          }}
        />

        {/* Black-glass text LCD beside the three preset keys and play/pause. */}
        <div className="mt-[0.55em] flex items-stretch gap-[0.38em]">
          <div
            data-part="lcd"
            className="flex h-[2.5em] min-w-0 flex-1 items-center gap-[0.48em] rounded-[0.7em] px-[0.55em] text-(--device-lcd-ink) [background:var(--device-lcd)] shadow-(--device-lcd-edge) has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-(--focus)"
          >
            <span
              aria-hidden
              data-part="chip"
              className="inline-flex shrink-0 items-center gap-[0.3em] rounded-[0.4em] bg-white px-[0.4em] py-[0.22em] text-black"
            >
              {chipState === "hold" ? (
                <span className="inline-flex items-center gap-[0.14em]">
                  <span className="h-[0.5em] w-[0.15em] rounded-[0.06em] bg-black drawn:bg-(--device-draw-ink)!" />
                  <span className="h-[0.5em] w-[0.15em] rounded-[0.06em] bg-black drawn:bg-(--device-draw-ink)!" />
                </span>
              ) : (
                <span
                  className={cx(
                    "size-[0.5em] rounded-full",
                    chipState === "run"
                      ? "animate-pulse bg-(--device-rec) drawn:bg-(--device-rec)!"
                      : "bg-(--device-hold) drawn:bg-(--device-draw-ink)!",
                  )}
                />
              )}
              <span className="text-[0.56em] font-semibold uppercase leading-none tracking-[0.02em]">{chipLabel}</span>
            </span>

            <input
              type="text"
              data-quiet
              value={text}
              maxLength={140}
              spellCheck={false}
              aria-label="Crawl text"
              placeholder="Type a line…"
              onFocus={claimHand}
              onChange={(e) => {
                claimHand();
                setText(e.target.value);
                play("tick", { gain: 0.3, pitch: detentPitch() });
              }}
              className="min-w-0 flex-1 select-text bg-transparent text-[0.86em] font-light leading-none tracking-[-0.01em] text-(--device-lcd-ink) placeholder:text-(--device-lcd-dim) outline-none"
            />
          </div>

          <div role="radiogroup" aria-label="Perspective preset" className="flex shrink-0 items-stretch gap-[0.35em]">
            {PRESETS.map((p, i) => {
              const active = preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`${p.label} preset`}
                  title={p.label}
                  tabIndex={active ? 0 : -1}
                  data-preset-key={i}
                  data-sound="key"
                  data-part="key"
                  onPointerDown={(e) => e.button === 0 && focusQuietly(e.currentTarget)}
                  onClick={() => recall(p.id, true)}
                  onKeyDown={(e) => onPresetKeyDown(e, i)}
                  className="group/key w-[2.45em] rounded-[0.7em] outline-offset-2"
                >
                  <span className="relative flex h-full flex-col items-center justify-center rounded-[0.7em] text-(--device-key-ink) [background:var(--device-key-face)] shadow-(--device-key-shadow) transition-[transform,box-shadow] duration-(--duration-exit) ease-out group-active/key:translate-y-[2px] group-active/key:shadow-(--device-key-shadow-pressed) group-active/key:duration-75">
                    <span
                      aria-hidden
                      data-part="light"
                      className={cx(
                        "absolute inset-x-[28%] top-[0.34em] h-[0.2em] rounded-full transition-[background-color]",
                        active
                          ? "bg-(--device-meter-on) duration-0 drawn:bg-(--device-draw-ink)!"
                          : "bg-(--device-meter-off) duration-(--duration-exit)",
                      )}
                    />
                    <span
                      aria-hidden
                      data-part="lettering"
                      className="mt-[0.42em] grid place-items-center [filter:var(--device-engrave-glyph)] drawn:filter-none!"
                    >
                      <PresetGlyph id={p.id} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-sound="key"
            data-part="key"
            aria-label={playing ? "Pause crawl" : "Play crawl"}
            aria-pressed={!playing}
            onPointerDown={(e) => e.button === 0 && focusQuietly(e.currentTarget)}
            onClick={togglePlay}
            className="group/key w-[2.45em] shrink-0 rounded-[0.7em] outline-offset-2"
          >
            <span className="grid h-full place-items-center rounded-[0.7em] text-(--device-key-ink) [background:var(--device-key-face)] shadow-(--device-key-shadow) transition-[transform,box-shadow] duration-(--duration-exit) ease-out group-active/key:translate-y-[2px] group-active/key:shadow-(--device-key-shadow-pressed) group-active/key:duration-75">
              <span
                aria-hidden
                data-part="lettering"
                className="grid place-items-center [filter:var(--device-engrave-glyph)] drawn:filter-none!"
              >
                {playing ? (
                  <svg viewBox="0 0 12 12" className="size-[0.82em] fill-current">
                    <rect x="2.2" y="2" width="2.6" height="8" rx="0.6" />
                    <rect x="7.2" y="2" width="2.6" height="8" rx="0.6" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 12 12" className="size-[0.82em] translate-x-[0.05em] fill-current">
                    <path d="M3 2.1L10.2 6L3 9.9Z" />
                  </svg>
                )}
              </span>
            </span>
          </button>
        </div>

        {/* Four motorized rotary knobs for Depth, Tilt, Turn and Roll. */}
        <div className="mt-[0.65em] grid grid-cols-4 gap-[0.35em]">
          {KNOBS.map((spec) => (
            <DialKnob
              key={spec.key}
              spec={spec}
              value={values[spec.key]}
              canMotorSound={() => touched.current || hostTransport(rootRef.current) === "play"}
              onLive={(liveVal) => {
                liveRef.current[spec.key] = liveVal;
                syncRef.current();
              }}
              onChange={(nextVal) => {
                claimHand();
                timers.current.forEach(clearTimeout);
                timers.current = [];
                setEdited(true);
                liveRef.current[spec.key] = nextVal;
                setValues((prev) => ({ ...prev, [spec.key]: nextVal }));
              }}
            />
          ))}
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </div>
    </div>
  );
}
