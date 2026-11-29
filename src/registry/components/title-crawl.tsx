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
 * Perspective text on a bezel-framed screen: four wide-angle 3D camera rigs
 * you can switch between, tilt by hand, zoom through the lens with the wheel
 * and feed any line of copy from the black-glass LCD below.
 *
 * Wedge sets bold type on a steeply receding wall (−54° yaw, 10 em lens,
 * upper-left vanishing point) so words emerge tiny in the distance and swell
 * threefold as they rush past the foreground right. Crawl leans the floor back
 * 64° under a 10.5 em lens for a steep opening-title horizon. Drift floats a
 * single oblique line across generous negative space. Orbit sweeps three lines
 * round a wide-angle 3D cylinder, fading each before it turns back-face.
 *
 * Six gentle springs (pitch, yaw, roll, perspective and vanishing-point X/Y)
 * carry camera changes so switching scenes mid-flight keeps its velocity.
 * Dragging the screen lands pitch and yaw directly under the hand (±76°,
 * clicking every 12°), and scrolling bends the focal length from an extreme
 * 14 mm wide-angle wedge up to a calm 67 mm telephoto while writing the mm
 * readout straight into the LCD. Every frame writes transforms and opacities
 * straight to the DOM from one requestAnimationFrame loop — React never
 * re-renders for motion — and stops while paused or off-screen.
 */

export type CrawlScene = "wedge" | "crawl" | "drift" | "orbit";

type Pose = {
  /** RotateX in degrees (positive leans the top edge away into the screen). */
  pitch: number;
  /** RotateY in degrees (negative swings the left edge away, right looms near). */
  yaw: number;
  /** RotateZ in degrees (positive slopes the baseline down-right). */
  roll: number;
  /** Perspective distance in em (smaller is a wider, more dramatic lens). */
  fov: number;
  /** Horizontal vanishing point in percent. */
  ox: number;
  /** Vertical vanishing point in percent. */
  oy: number;
};

type SlotFrame = {
  x: number; // em
  y: number; // em
  z: number; // em
  ry: number; // deg
  scale: number;
  opacity: number;
};

const SCENES: { id: CrawlScene; label: string; pose: Pose }[] = [
  { id: "wedge", label: "Wedge", pose: { pitch: 0, yaw: -54, roll: 14, fov: 10.0, ox: 36, oy: 34 } },
  { id: "crawl", label: "Crawl", pose: { pitch: 64, yaw: 0, roll: 0, fov: 10.5, ox: 50, oy: 24 } },
  { id: "drift", label: "Drift", pose: { pitch: 12, yaw: 40, roll: 24, fov: 15.0, ox: 50, oy: 48 } },
  { id: "orbit", label: "Orbit", pose: { pitch: 14, yaw: 0, roll: -6, fov: 14.5, ox: 50, oy: 50 } },
];

const POSE_BY_SCENE: Record<CrawlScene, Pose> = {
  wedge: SCENES[0].pose,
  crawl: SCENES[1].pose,
  drift: SCENES[2].pose,
  orbit: SCENES[3].pose,
};

const SLOTS = 5;
const MORPH_S = 0.45; // s to blend slot trajectories between scenes
const MAX_TILT = 76; // deg clamp for pitch and yaw under a hand
const MIN_FOV = 6.0; // em (~14 mm ultra-wide extreme perspective)
const MAX_FOV = 28; // em (~67 mm calm telephoto)
const TICK_DEG = 12; // deg of drag per detent click
const FOV_TICK = 1.4; // em of lens zoom per detent click
const KEY_STEP = 6; // deg per arrow press on the focused stage
const DRAG_SENSITIVITY = 0.45; // deg per px dragged
const DEFAULT_TEXT = "we are outside right now";
const CYCLE_MS = 3400; // ms per scene while untouched

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fract = (v: number) => ((v % 1) + 1) % 1;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const detent = () => 0.96 + Math.random() * 0.08;
/** Formats the em perspective distance as a 35 mm equivalent focal length. */
const formatLens = (fov: number) => `${Math.round(fov * 2.4)} mm`;

/**
 * Computes one text slot's 3D pose in em/deg and its depth opacity for a given
 * scene and phase (in seconds). Slots are rasterized at 4.2 em and scaled down
 * here so giant foreground letters stay sharp under wide-angle magnification.
 */
function slotAt(scene: CrawlScene, index: number, phase: number, lineEm: number): SlotFrame {
  if (scene === "wedge") {
    // Two alternating copies marching along a steeply angled vertical wall:
    // upright tall letters emerging small from the upper-left vanishing point
    // and looming ~3× larger as they sweep across the foreground right.
    if (index > 1) return { x: -12, y: 0.4, z: -12, ry: 0, scale: 0.56, opacity: 0 };
    const u = fract(0.5 + index * 0.5 + phase * 0.075);
    const x = lerp(-15, 11, u);
    const y = 0.4;
    const fadeIn = smoothstep(0.08, 0.28, u);
    const fadeOut = 1 - smoothstep(0.72, 0.94, u);
    return { x, y, z: 0, ry: 0, scale: 0.59, opacity: fadeIn * fadeOut };
  }

  if (scene === "crawl") {
    // Five copies marching up a steep 64° floor toward the top-centre vanishing point.
    const stride = Math.max(4.4, lineEm * 0.65 + 1.8);
    const span = stride * SLOTS;
    const u = fract(0.32 + index / SLOTS + phase * 0.07);
    const y = lerp(span * 0.36, -span * 0.64, u);
    const fadeIn = smoothstep(0.0, 0.14, u);
    const fadeOut = 1 - smoothstep(0.56, 0.98, u);
    return { x: 0, y, z: -1.8, ry: 0, scale: 0.49, opacity: fadeIn * fadeOut };
  }

  if (scene === "drift") {
    // Two alternating copies with non-overlapping envelopes so one sculptural
    // oblique line glides cleanly across the frame with no corner bleed.
    if (index > 1) return { x: 0, y: 0, z: -12, ry: 0, scale: 0.36, opacity: 0 };
    const u = fract(0.5 + index * 0.5 + phase * 0.078);
    const x = lerp(-16, 16, u);
    const y = lerp(-1.1, 1.1, u);
    const fadeIn = smoothstep(0.14, 0.32, u);
    const fadeOut = 1 - smoothstep(0.68, 0.86, u);
    return { x, y, z: -1.5, ry: 0, scale: 0.38, opacity: fadeIn * fadeOut };
  }

  // Orbit: three lines spaced 120° round a wide-angle horizontal 3D cylinder.
  const count = 3;
  if (index >= count) return { x: 0, y: 0, z: -12, ry: 0, scale: 0.37, opacity: 0 };
  const radius = 9.0;
  const angle = (index / count) * Math.PI * 2 + phase * 0.52;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const x = sin * radius;
  const z = cos * radius - radius * 0.68;
  const ry = (angle * 180) / Math.PI;
  // Fade out before reaching 90° so letters only appear on the front-facing arc.
  const opacity = smoothstep(0.12, 0.48, cos);
  return { x, y: 0, z, ry, scale: 0.37, opacity };
}

/* --- TitleCrawl: the reusable 3D stage ------------------------------------ */

export type TitleCrawlProps = {
  /** The copy projected onto the 3D plane. */
  text: string;
  /** The camera rig and path through perspective space. */
  scene: CrawlScene;
  /** Whether the text advances along its path. */
  playing?: boolean;
  /** Playback rate multiplier (1 is default cinema pace). */
  speed?: number;
  /** Fires when a hand tilts or zooms the camera off the scene's preset, or returns it. */
  onTiltChange?: (tilted: boolean) => void;
  /** Fires on every lens change so a host readout can display the focal length without React state. */
  onLensChange?: (fovEm: number) => void;
  /** Increment to motor the camera back to the active scene's preset pose. */
  resetSignal?: number;
  /** Called when Space is pressed on the focused stage. */
  onTogglePlay?: () => void;
  /** Called on any direct interaction (drag, wheel, key) so a demo can drop its ghost. */
  onInteract?: () => void;
  className?: string;
};

/**
 * A bezel-framed 3D perspective text stage. Drag to orbit pitch and yaw by
 * hand, scroll to zoom the focal length (bending the perspective wedge), or
 * double-click to motor the camera back to the scene's preset pose.
 */
export function TitleCrawl({
  text,
  scene,
  playing = true,
  speed = 1,
  onTiltChange,
  onLensChange,
  resetSignal = 0,
  onTogglePlay,
  onInteract,
  className = "",
}: TitleCrawlProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // Mutable animation state read by the single rAF loop — never triggers React renders.
  const anim = useRef({
    scene,
    prevScene: scene,
    phase: 0,
    prevPhase: 0,
    morph: 1,
    playing,
    speed,
    lineEm: 2.6,
    pitch: POSE_BY_SCENE[scene].pitch,
    yaw: POSE_BY_SCENE[scene].yaw,
    roll: POSE_BY_SCENE[scene].roll,
    fov: POSE_BY_SCENE[scene].fov,
    ox: POSE_BY_SCENE[scene].ox,
    oy: POSE_BY_SCENE[scene].oy,
    tilted: false,
    visible: false,
    raf: 0,
    last: 0,
  });

  const springsRef = useRef<{
    pitch: Spring;
    yaw: Spring;
    roll: Spring;
    fov: Spring;
    ox: Spring;
    oy: Spring;
  } | null>(null);

  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    pitch: number;
    yaw: number;
    ticked: number;
    bumped: boolean;
  } | null>(null);

  const callbacks = useRef({ onTiltChange, onLensChange, onTogglePlay, onInteract });
  useLayoutEffect(() => {
    callbacks.current = { onTiltChange, onLensChange, onTogglePlay, onInteract };
  });

  const wakeRef = useRef<() => void>(() => {});

  // Measure the primary slot's height in em so multi-line text never overlaps in Crawl.
  const measure = useEffectEvent(() => {
    const slot = slotRefs.current[0];
    const stage = stageRef.current;
    if (!slot || !stage) return;
    const fs = parseFloat(getComputedStyle(stage).fontSize) || 14;
    anim.current.lineEm = Math.max(2.0, slot.offsetHeight / fs);
    wakeRef.current();
  });

  useLayoutEffect(() => {
    const a = anim.current;
    const screen = screenRef.current!;
    const stage = stageRef.current!;
    const camera = cameraRef.current!;
    const reduced = reducedMotion();

    function applyCamera() {
      stage.style.perspective = `${a.fov.toFixed(2)}em`;
      stage.style.perspectiveOrigin = `${a.ox.toFixed(1)}% ${a.oy.toFixed(1)}%`;
      camera.style.transform = `rotateX(${a.pitch.toFixed(2)}deg) rotateY(${a.yaw.toFixed(2)}deg) rotateZ(${a.roll.toFixed(2)}deg)`;
    }

    function applySlots() {
      const m = a.morph >= 1 ? 1 : 1 - Math.pow(1 - a.morph, 3);
      for (let i = 0; i < SLOTS; i++) {
        const el = slotRefs.current[i];
        if (!el) continue;
        const next = slotAt(a.scene, i, a.phase, a.lineEm);
        let x = next.x;
        let y = next.y;
        let z = next.z;
        let ry = next.ry;
        let scale = next.scale;
        let opacity = next.opacity;
        if (m < 1) {
          const prev = slotAt(a.prevScene, i, a.prevPhase, a.lineEm);
          x = lerp(prev.x, next.x, m);
          y = lerp(prev.y, next.y, m);
          z = lerp(prev.z, next.z, m);
          ry = lerp(prev.ry, next.ry, m);
          scale = lerp(prev.scale, next.scale, m);
          opacity = lerp(prev.opacity, next.opacity, m);
        }
        el.style.transform = `translate3d(${x.toFixed(3)}em, ${y.toFixed(3)}em, ${z.toFixed(3)}em) rotateY(${ry.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
      }
    }

    function frame(now: number) {
      const dt = Math.min(0.05, (now - (a.last || now)) / 1000);
      a.last = now;
      if (a.playing && !reduced) {
        a.phase += dt * a.speed;
      }
      if (a.morph < 1) {
        a.morph = reduced ? 1 : Math.min(1, a.morph + dt / MORPH_S);
      }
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

    // Six gentle springs carry scene transitions and resets while keeping velocity on reversal.
    const sp = {
      pitch: createSpring(a.pitch, springs.gentle, (v) => {
        a.pitch = v;
        applyCamera();
      }),
      yaw: createSpring(a.yaw, springs.gentle, (v) => {
        a.yaw = v;
        applyCamera();
      }),
      roll: createSpring(a.roll, springs.gentle, (v) => {
        a.roll = v;
        applyCamera();
      }),
      fov: createSpring(a.fov, springs.gentle, (v) => {
        a.fov = v;
        applyCamera();
        callbacks.current.onLensChange?.(v);
      }),
      ox: createSpring(a.ox, springs.gentle, (v) => {
        a.ox = v;
        applyCamera();
      }),
      oy: createSpring(a.oy, springs.gentle, (v) => {
        a.oy = v;
        applyCamera();
      }),
    };
    springsRef.current = sp;
    wakeRef.current = wake;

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
    callbacks.current.onLensChange?.(a.fov);

    return () => {
      cancelAnimationFrame(a.raf);
      a.raf = 0;
      a.visible = false;
      sp.pitch.stop();
      sp.yaw.stop();
      sp.roll.stop();
      sp.fov.stop();
      sp.ox.stop();
      sp.oy.stop();
      springsRef.current = null;
      visibility.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  // Re-measure slot height when copy changes so Crawl keeps clean vertical spacing.
  useLayoutEffect(() => {
    measure();
  }, [text, scene]);

  // Sync playing and speed into the rAF loop without restarting it.
  useEffect(() => {
    anim.current.playing = playing;
    anim.current.speed = speed;
    wakeRef.current();
  }, [playing, speed]);

  function motorTo(pose: Pose) {
    const sp = springsRef.current;
    if (!sp) return;
    const fn = reducedMotion() ? "jump" : "set";
    sp.pitch[fn](pose.pitch);
    sp.yaw[fn](pose.yaw);
    sp.roll[fn](pose.roll);
    sp.fov[fn](pose.fov);
    sp.ox[fn](pose.ox);
    sp.oy[fn](pose.oy);
  }

  // Scene change: motor camera springs to the new pose and morph slot trajectories.
  const prevSceneProp = useRef(scene);
  useEffect(() => {
    if (prevSceneProp.current === scene) return;
    const a = anim.current;
    a.prevScene = prevSceneProp.current;
    a.prevPhase = a.phase;
    a.scene = scene;
    a.phase = 0;
    a.morph = reducedMotion() ? 1 : 0;
    prevSceneProp.current = scene;

    const sp = springsRef.current;
    const pose = POSE_BY_SCENE[scene];
    if (sp) {
      const fn = reducedMotion() ? "jump" : "set";
      sp.pitch[fn](pose.pitch);
      sp.yaw[fn](pose.yaw);
      sp.roll[fn](pose.roll);
      sp.fov[fn](pose.fov);
      sp.ox[fn](pose.ox);
      sp.oy[fn](pose.oy);
    }
    if (a.tilted) {
      a.tilted = false;
      callbacks.current.onTiltChange?.(false);
    }
    wakeRef.current();
  }, [scene]);

  // External reset trigger (re-pressing the active scene key).
  const prevReset = useRef(resetSignal);
  useEffect(() => {
    if (prevReset.current === resetSignal) return;
    prevReset.current = resetSignal;
    const a = anim.current;
    const sp = springsRef.current;
    const pose = POSE_BY_SCENE[a.scene];
    if (sp) {
      const fn = reducedMotion() ? "jump" : "set";
      sp.pitch[fn](pose.pitch);
      sp.yaw[fn](pose.yaw);
      sp.roll[fn](pose.roll);
      sp.fov[fn](pose.fov);
      sp.ox[fn](pose.ox);
      sp.oy[fn](pose.oy);
    }
    if (a.tilted) {
      a.tilted = false;
      callbacks.current.onTiltChange?.(false);
    }
  }, [resetSignal]);

  // Wheel over the screen zooms the focal length, bending the perspective wedge with detent clicks.
  const onWheelZoom = useEffectEvent((deltaY: number) => {
    const sp = springsRef.current;
    if (!sp) return;
    callbacks.current.onInteract?.();
    const raw = anim.current.fov + deltaY * 0.015;
    const next = clamp(raw, MIN_FOV, MAX_FOV);
    if (next === anim.current.fov) {
      play("bump", { gain: 0.4 });
      return;
    }
    sp.fov.jump(next);
    if (!anim.current.tilted) {
      anim.current.tilted = true;
      callbacks.current.onTiltChange?.(true);
    }
  });
  useEffect(() => {
    const el = screenRef.current!;
    let acc = 0;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const prev = anim.current.fov;
      onWheelZoom(e.deltaY);
      const moved = Math.abs(anim.current.fov - prev);
      acc += moved;
      if (acc >= FOV_TICK) {
        acc %= FOV_TICK;
        const norm = (anim.current.fov - MIN_FOV) / (MAX_FOV - MIN_FOV);
        play("tick", { gain: 0.45, pitch: 0.88 + norm * 0.28 });
      }
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  function markTilted(next: boolean) {
    if (anim.current.tilted === next) return;
    anim.current.tilted = next;
    callbacks.current.onTiltChange?.(next);
  }

  function resetCamera() {
    motorTo(POSE_BY_SCENE[anim.current.scene]);
    markTilted(false);
    play("select", { gain: 0.5 });
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    focusQuietly(e.currentTarget);
    e.currentTarget.setPointerCapture(e.pointerId);
    callbacks.current.onInteract?.();
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      pitch: anim.current.pitch,
      yaw: anim.current.yaw,
      ticked: 0,
      bumped: false,
    };
    play("press", { gain: 0.5 });
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const sp = springsRef.current;
    if (!d || !sp || d.id !== e.pointerId) return;
    const rawYaw = d.yaw + (e.clientX - d.x) * DRAG_SENSITIVITY;
    const rawPitch = d.pitch - (e.clientY - d.y) * DRAG_SENSITIVITY;
    const nextYaw = clamp(rawYaw, -MAX_TILT, MAX_TILT);
    const nextPitch = clamp(rawPitch, -MAX_TILT, MAX_TILT);

    const moved = Math.hypot(nextYaw - anim.current.yaw, nextPitch - anim.current.pitch);
    if (moved > 0.05) {
      sp.yaw.jump(nextYaw);
      sp.pitch.jump(nextPitch);
      markTilted(true);
      d.ticked += moved;
      if (d.ticked >= TICK_DEG) {
        d.ticked %= TICK_DEG;
        const norm = (nextPitch + MAX_TILT) / (MAX_TILT * 2);
        play("tick", { gain: 0.45, pitch: 0.9 + norm * 0.22 });
      }
    }

    const hitEdge = rawYaw !== nextYaw || rawPitch !== nextPitch;
    if (hitEdge && !d.bumped) {
      d.bumped = true;
      play("bump", { gain: 0.45 });
    } else if (!hitEdge) {
      d.bumped = false;
    }
  }

  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    play("release", { gain: 0.5 });
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const sp = springsRef.current;
    if (!sp) return;
    const a = anim.current;

    if (e.key === " ") {
      e.preventDefault();
      callbacks.current.onInteract?.();
      callbacks.current.onTogglePlay?.();
      return;
    }
    if (e.key === "Home" || e.key === "0") {
      e.preventDefault();
      callbacks.current.onInteract?.();
      resetCamera();
      return;
    }
    if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
      e.preventDefault();
      callbacks.current.onInteract?.();
      const delta = e.key === "-" || e.key === "_" ? 1.8 : -1.8;
      const nextFov = clamp(a.fov + delta, MIN_FOV, MAX_FOV);
      if (nextFov === a.fov) {
        play("bump", { gain: 0.45 });
        return;
      }
      sp.fov[reducedMotion() ? "jump" : "set"](nextFov);
      markTilted(true);
      play("tick", { gain: 0.5, pitch: detent() });
      return;
    }

    let dp = 0;
    let dy = 0;
    if (e.key === "ArrowUp") dp = KEY_STEP;
    else if (e.key === "ArrowDown") dp = -KEY_STEP;
    else if (e.key === "ArrowRight") dy = KEY_STEP;
    else if (e.key === "ArrowLeft") dy = -KEY_STEP;
    else return;

    e.preventDefault();
    callbacks.current.onInteract?.();
    const nextPitch = clamp(a.pitch + dp, -MAX_TILT, MAX_TILT);
    const nextYaw = clamp(a.yaw + dy, -MAX_TILT, MAX_TILT);
    if (nextPitch === a.pitch && nextYaw === a.yaw) {
      play("bump", { gain: 0.45 });
      return;
    }
    const fn = reducedMotion() ? "jump" : "set";
    sp.pitch[fn](nextPitch);
    sp.yaw[fn](nextYaw);
    markTilted(true);
    play("tick", { gain: 0.5, pitch: detent() });
  }

  const [initial] = useState(() => ({
    pose: POSE_BY_SCENE[scene],
    slots: Array.from({ length: SLOTS }, (_, i) => slotAt(scene, i, 0, 2.6)),
  }));

  const display = text.trim() || DEFAULT_TEXT;
  const wrapLong = display.length > 34;

  return (
    <div
      data-part="bezel"
      className={cx(
        "rounded-[0.7em] bg-(--device-rim) p-[0.3em] shadow-[0_1px_0_rgb(255_255_255/0.7),inset_0_1px_2px_rgb(0_0_0/0.6)] dark:shadow-[0_1px_0_rgb(255_255_255/0.06),inset_0_1px_2px_rgb(0_0_0/0.6)]",
        className,
      )}
    >
      <div
        ref={screenRef}
        role="group"
        tabIndex={0}
        aria-label="Perspective stage — drag or use arrow keys to tilt camera, scroll or plus and minus to zoom lens, Space to pause, Home to reset"
        data-part="screen"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDoubleClick={() => {
          callbacks.current.onInteract?.();
          resetCamera();
        }}
        onKeyDown={onKeyDown}
        className="relative block aspect-[2/1] cursor-grab touch-none rounded-[0.45em] bg-panel text-ink outline-offset-2 active:cursor-grabbing"
      >
        {/* All 3D transforms live inside this clipped leaf wrapper, so nothing spills or flattens anatomy. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          <div
            ref={stageRef}
            className="relative flex size-full items-center justify-center"
            style={{
              perspective: `${initial.pose.fov}em`,
              perspectiveOrigin: `${initial.pose.ox}% ${initial.pose.oy}%`,
            }}
          >
            <div
              ref={cameraRef}
              className="relative flex size-full items-center justify-center [transform-style:preserve-3d]"
              style={{
                transform: `rotateX(${initial.pose.pitch}deg) rotateY(${initial.pose.yaw}deg) rotateZ(${initial.pose.roll}deg)`,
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
                    transform: `translate3d(${init.x.toFixed(3)}em, ${init.y.toFixed(3)}em, ${init.z.toFixed(3)}em) rotateY(${init.ry.toFixed(2)}deg) scale(${init.scale.toFixed(3)})`,
                    opacity: Number(init.opacity.toFixed(3)),
                  } as CSSProperties}
                >
                  {display}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Glass sheen over the screen, and its subtle recessed edge. */}
        <span
          aria-hidden
          data-part="glass"
          className="pointer-events-none absolute inset-0 rounded-[inherit] [background:var(--screen-glass)] shadow-(--device-lcd-edge)"
        />
      </div>
    </div>
  );
}

/* --- Demo: optical titler with live LCD input and four camera rigs -------- */

export default function Demo() {
  const [text, setText] = useState(DEFAULT_TEXT);
  const [scene, setScene] = useState<CrawlScene>("wedge");
  const [playing, setPlaying] = useState(false); // holds first frame until power-up checks host transport
  const [cycling, setCycling] = useState(false);
  const [tilted, setTilted] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [announcement, setAnnouncement] = useState("");

  const rootRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const touched = useRef(false);

  /** First hand interaction stops the automatic scene cycle for good. */
  function claimHand() {
    if (!touched.current) {
      touched.current = true;
      setCycling(false);
    }
  }

  // Power up: start running and cycle through scenes unless the player's tape is stopped.
  // Under reduced motion, show the composed still frame and never loop.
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
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  // Untouched demo steps Wedge → Crawl → Drift → Orbit every 3.4 s.
  useEffect(() => {
    if (!cycling) return;
    const root = rootRef.current;
    const id = setTimeout(() => {
      setScene((current) => {
        const idx = SCENES.findIndex((s) => s.id === current);
        return SCENES[(idx + 1) % SCENES.length].id;
      });
      if (hostTransport(root) === "play") play("tick", { gain: 0.4, pitch: detent() });
    }, CYCLE_MS);
    return () => clearTimeout(id);
  }, [cycling, scene]);

  function selectScene(next: CrawlScene, announce = true) {
    claimHand();
    if (next === scene) {
      if (tilted) {
        setResetSignal((n) => n + 1);
        if (announce) setAnnouncement(`${SCENES.find((s) => s.id === next)?.label} camera reset`);
      }
      return;
    }
    setScene(next);
    setTilted(false);
    if (!playing && !reducedMotion()) setPlaying(true);
    if (announce) setAnnouncement(`${SCENES.find((s) => s.id === next)?.label} scene`);
  }

  function togglePlay() {
    claimHand();
    setPlaying((p) => {
      const next = !p;
      setAnnouncement(next ? "Playing" : "Paused");
      return next;
    });
  }

  /** One tab stop across the four scene keys: arrows step, Home and End jump. */
  function onSceneKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const next = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: SCENES.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (next < 0 || next >= SCENES.length || next === i) {
      play("bump", { gain: 0.55 });
      return;
    }
    play("tick", { pitch: detent() });
    selectScene(SCENES[next].id);
    rootRef.current?.querySelector<HTMLElement>(`[data-scene-key="${next}"]`)?.focus();
  }

  const chipState = !playing ? "hold" : tilted ? "tilt" : "run";
  const chipLabel = chipState === "hold" ? "Hold" : chipState === "tilt" ? "Tilt" : "Run";

  return (
    <div ref={rootRef} className="@container w-full max-w-[460px] select-none">
      <div
        data-part="plate"
        className="relative isolate animate-enter overflow-hidden rounded-[1.25em] p-[0.85em] text-[clamp(11px,3.8cqw,14px)] [background:var(--device-body)] shadow-[var(--device-body-edge),0_1px_2px_rgb(0_0_0/0.06),0_16px_32px_-18px_rgb(0_0_0/0.3)] @[26rem]:p-[1.05em]"
      >
        <div aria-hidden className="device-grain pointer-events-none absolute inset-0 -z-10 rounded-[inherit]" />

        <TitleCrawl
          text={text}
          scene={scene}
          playing={playing}
          resetSignal={resetSignal}
          onTiltChange={setTilted}
          onLensChange={(fov) => {
            if (lensRef.current) lensRef.current.textContent = formatLens(fov);
          }}
          onTogglePlay={togglePlay}
          onInteract={claimHand}
        />

        {/* The text LCD (state chip, editable copy and live lens focal length) beside the play/pause key. */}
        <div className="mt-[0.65em] flex items-stretch gap-[0.5em]">
          <div
            data-part="lcd"
            className="flex h-[2.6em] min-w-0 flex-1 items-center gap-[0.55em] rounded-[0.7em] px-[0.6em] text-(--device-lcd-ink) [background:var(--device-lcd)] shadow-(--device-lcd-edge) has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-(--focus)"
          >
            <span
              aria-hidden
              data-part="chip"
              className="inline-flex shrink-0 items-center gap-[0.32em] rounded-[0.4em] bg-white px-[0.42em] py-[0.24em] text-black"
            >
              {chipState === "hold" ? (
                <span className="inline-flex items-center gap-[0.14em]">
                  <span className="h-[0.52em] w-[0.16em] rounded-[0.06em] bg-black drawn:bg-(--device-draw-ink)!" />
                  <span className="h-[0.52em] w-[0.16em] rounded-[0.06em] bg-black drawn:bg-(--device-draw-ink)!" />
                </span>
              ) : (
                <span
                  className={cx(
                    "size-[0.52em] rounded-full",
                    // Drawn, running keeps red (it fires); tilted turns to ink as orange is the drawing's pick.
                    chipState === "run"
                      ? "animate-pulse bg-(--device-rec) drawn:bg-(--device-rec)!"
                      : "bg-(--device-hold) drawn:bg-(--device-draw-ink)!",
                  )}
                />
              )}
              <span className="text-[0.58em] font-semibold uppercase leading-none tracking-[0.02em]">{chipLabel}</span>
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
                play("tick", { gain: 0.3, pitch: detent() });
              }}
              className="min-w-0 flex-1 select-text bg-transparent text-[0.88em] font-light leading-none tracking-[-0.01em] text-(--device-lcd-ink) placeholder:text-(--device-lcd-dim) outline-none"
            />

            <span
              ref={lensRef}
              aria-hidden
              className="shrink-0 text-[0.72em] font-light leading-none tabular-nums text-(--device-lcd-dim)"
            >
              {formatLens(POSE_BY_SCENE.wedge.fov)}
            </span>
          </div>

          <button
            type="button"
            data-sound="key"
            data-part="key"
            aria-label={playing ? "Pause crawl" : "Play crawl"}
            aria-pressed={!playing}
            onPointerDown={(e) => e.button === 0 && focusQuietly(e.currentTarget)}
            onClick={togglePlay}
            className="group/key w-[2.9em] shrink-0 rounded-[0.7em] outline-offset-2"
          >
            <span className="grid h-full place-items-center rounded-[0.7em] text-(--device-key-ink) [background:var(--device-key-face)] shadow-(--device-key-shadow) transition-[transform,box-shadow] duration-(--duration-exit) ease-out group-active/key:translate-y-[2px] group-active/key:shadow-(--device-key-shadow-pressed) group-active/key:duration-75">
              <span
                aria-hidden
                data-part="lettering"
                className="grid place-items-center [filter:var(--device-engrave-glyph)] drawn:filter-none!"
              >
                {playing ? (
                  <svg viewBox="0 0 12 12" className="size-[0.85em] fill-current">
                    <rect x="2.2" y="2" width="2.6" height="8" rx="0.6" />
                    <rect x="7.2" y="2" width="2.6" height="8" rx="0.6" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 12 12" className="size-[0.85em] translate-x-[0.05em] fill-current">
                    <path d="M3 2.1L10.2 6L3 9.9Z" />
                  </svg>
                )}
              </span>
            </span>
          </button>
        </div>

        {/* Four camera-rig scene keys as one radio group. */}
        <div role="radiogroup" aria-label="Scene" className="mt-[0.6em] grid grid-cols-4 gap-[0.45em]">
          {SCENES.map((s, i) => {
            const active = scene === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                data-scene-key={i}
                data-sound="key"
                data-part="key"
                onPointerDown={(e) => e.button === 0 && focusQuietly(e.currentTarget)}
                onClick={() => selectScene(s.id)}
                onKeyDown={(e) => onSceneKeyDown(e, i)}
                className="group/key rounded-[0.7em] outline-offset-2"
              >
                <span className="relative flex h-[2.7em] flex-col items-center justify-center rounded-[0.7em] text-(--device-key-ink) [background:var(--device-key-face)] shadow-(--device-key-shadow) transition-[transform,box-shadow] duration-(--duration-exit) ease-out group-active/key:translate-y-[2px] group-active/key:shadow-(--device-key-shadow-pressed) group-active/key:duration-75">
                  <span
                    aria-hidden
                    data-part="light"
                    className={cx(
                      "absolute inset-x-[30%] top-[0.42em] h-[0.22em] rounded-full transition-[background-color]",
                      active
                        ? "bg-(--device-meter-on) duration-0 drawn:bg-(--device-draw-ink)!"
                        : "bg-(--device-meter-off) duration-(--duration-exit)",
                    )}
                  />
                  <span
                    data-part="lettering"
                    className="mt-[0.52em] block text-[0.68em] font-semibold uppercase leading-none tracking-[0.08em] [text-shadow:var(--device-engrave)]"
                  >
                    {s.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </div>
    </div>
  );
}
