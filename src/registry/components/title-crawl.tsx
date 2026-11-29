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
 * Perspective text on a bezel-framed screen: four 3D camera rigs you can
 * switch between, tilt by hand, scrub with the wheel and feed any line of
 * copy from the black-glass LCD below.
 *
 * Crawl leans the plane back 58° so lines march away toward a vanishing
 * point, as cinema opening titles do. Drift sets a single line on an oblique
 * diagonal (12° pitch, 36° yaw, 24° roll) gliding through space. Flyby sends
 * copies down a Z-axis corridor past the lens. Orbit arranges three lines on
 * a revolving 9.5 em cylinder, fading each as it curves behind the far side.
 *
 * Four springs (pitch, yaw, roll, perspective) carry camera changes so
 * switching scenes mid-flight keeps its velocity; dragging the screen lands
 * the camera directly under the hand and clicks every 12°. Every frame writes
 * transforms and opacities straight to the DOM from one requestAnimationFrame
 * loop — React never re-renders for motion — and the loop stops while paused
 * or off-screen. Every distance is in em of the plate, so the geometry holds
 * its proportions from a 282 px phone stage to the 702 px capture frame.
 */

export type CrawlScene = "crawl" | "drift" | "flyby" | "orbit";

type Pose = {
  /** RotateX in degrees (positive leans the top edge away into the screen). */
  pitch: number;
  /** RotateY in degrees (positive swings the right edge away). */
  yaw: number;
  /** RotateZ in degrees (positive slopes the baseline down-right). */
  roll: number;
  /** Perspective distance in em. */
  fov: number;
};

type SlotFrame = {
  x: number; // em
  y: number; // em
  z: number; // em
  ry: number; // deg
  opacity: number;
};

const SCENES: { id: CrawlScene; label: string; pose: Pose }[] = [
  { id: "crawl", label: "Crawl", pose: { pitch: 58, yaw: 0, roll: 0, fov: 22 } },
  { id: "drift", label: "Drift", pose: { pitch: 12, yaw: 36, roll: 24, fov: 24 } },
  { id: "flyby", label: "Flyby", pose: { pitch: 6, yaw: -16, roll: -6, fov: 18 } },
  { id: "orbit", label: "Orbit", pose: { pitch: 18, yaw: 0, roll: -6, fov: 25 } },
];

const POSE_BY_SCENE: Record<CrawlScene, Pose> = {
  crawl: SCENES[0].pose,
  drift: SCENES[1].pose,
  flyby: SCENES[2].pose,
  orbit: SCENES[3].pose,
};

const SLOTS = 5;
const MORPH_S = 0.42; // s to blend slot trajectories between scenes
const MAX_TILT = 72; // deg clamp for pitch and yaw under a hand
const TICK_DEG = 12; // deg of drag per detent click
const KEY_STEP = 6; // deg per arrow press on the focused stage
const SCRUB_TICK = 0.14; // phase units per wheel tick
const DRAG_SENSITIVITY = 0.42; // deg per px dragged
const DEFAULT_TEXT = "we are outside right now";
const CYCLE_MS = 3200; // ms per scene while untouched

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

/**
 * Computes one text slot's 3D pose in em/deg and its depth opacity for a given
 * scene and phase (in seconds). Slot 0 starts in the hero reading zone at
 * phase = 0 so mount and reduced-motion frames always open composed.
 */
function slotAt(scene: CrawlScene, index: number, phase: number, lineEm: number): SlotFrame {
  if (scene === "crawl") {
    // Five copies spaced along the tilted floor, marching toward -Y (into distance).
    const stride = Math.max(4.6, lineEm + 2.4);
    const span = stride * SLOTS;
    // Offset so slot 0 sits cleanly in the lower reading zone at phase = 0.
    const u = fract(0.32 + index / SLOTS + phase * 0.066);
    const y = lerp(span * 0.35, -span * 0.65, u);
    const fadeIn = smoothstep(0.0, 0.15, u);
    const fadeOut = 1 - smoothstep(0.56, 0.98, u);
    return { x: 0, y, z: 0, ry: 0, opacity: fadeIn * fadeOut };
  }

  if (scene === "drift") {
    // Two alternating slots with non-overlapping envelopes so the screen stays
    // airy and single-line like an oblique title card, with no corner bleed.
    if (index > 1) return { x: 0, y: 0, z: -12, ry: 0, opacity: 0 };
    const u = fract(0.5 + index * 0.5 + phase * 0.075);
    const x = lerp(-18, 18, u);
    const y = lerp(-1.4, 1.4, u);
    const fadeIn = smoothstep(0.14, 0.32, u);
    const fadeOut = 1 - smoothstep(0.68, 0.86, u);
    return { x, y, z: 0, ry: 0, opacity: fadeIn * fadeOut };
  }

  if (scene === "flyby") {
    // Four copies surging along the Z axis from deep perspective past the lens.
    const count = 4;
    if (index >= count) return { x: 0, y: 0, z: -28, ry: 0, opacity: 0 };
    const u = fract(0.68 + index / count + phase * 0.13);
    const z = lerp(-30, 9.5, u);
    // Slight corridor stagger so consecutive copies separate in depth.
    const lane = (index % 2 === 0 ? -1 : 1) * 1.1;
    const x = lane * (1 - u * 0.5);
    const y = ((index % 3) - 1) * 0.9 * (1 - u * 0.4);
    const fadeIn = smoothstep(0.0, 0.28, u);
    const fadeOut = 1 - smoothstep(0.82, 0.99, u);
    return { x, y, z, ry: 0, opacity: fadeIn * fadeOut };
  }

  // Orbit: three lines spaced 120° round a horizontal 3D cylinder.
  const count = 3;
  if (index >= count) return { x: 0, y: 0, z: -10, ry: 0, opacity: 0 };
  const radius = 9.5;
  const angle = (index / count) * Math.PI * 2 + phase * 0.52;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const x = sin * radius;
  const z = cos * radius - radius * 0.52;
  const ry = (angle * 180) / Math.PI;
  // Fade out before reaching 90° so letters only appear on the front-facing arc.
  const opacity = smoothstep(0.1, 0.46, cos);
  return { x, y: 0, z, ry, opacity };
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
  /** Fires when a hand tilts the camera off the scene's preset, or returns it. */
  onTiltChange?: (tilted: boolean) => void;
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
 * hand, scroll to scrub along the path, or double-click to motor the camera
 * back to the scene's preset pose.
 */
export function TitleCrawl({
  text,
  scene,
  playing = true,
  speed = 1,
  onTiltChange,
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
    lineEm: 2.0,
    pitch: POSE_BY_SCENE[scene].pitch,
    yaw: POSE_BY_SCENE[scene].yaw,
    roll: POSE_BY_SCENE[scene].roll,
    fov: POSE_BY_SCENE[scene].fov,
    tilted: false,
    visible: false,
    raf: 0,
    last: 0,
  });

  const springsRef = useRef<{ pitch: Spring; yaw: Spring; roll: Spring; fov: Spring } | null>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    pitch: number;
    yaw: number;
    ticked: number;
    bumped: boolean;
  } | null>(null);

  const callbacks = useRef({ onTiltChange, onTogglePlay, onInteract });
  useLayoutEffect(() => {
    callbacks.current = { onTiltChange, onTogglePlay, onInteract };
  });

  const wakeRef = useRef<() => void>(() => {});

  // Measure the primary slot's height in em so multi-line text never overlaps in Crawl.
  const measure = useEffectEvent(() => {
    const slot = slotRefs.current[0];
    const stage = stageRef.current;
    if (!slot || !stage) return;
    const fs = parseFloat(getComputedStyle(stage).fontSize) || 14;
    anim.current.lineEm = Math.max(1.5, slot.offsetHeight / fs);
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
        let opacity = next.opacity;
        if (m < 1) {
          const prev = slotAt(a.prevScene, i, a.prevPhase, a.lineEm);
          x = lerp(prev.x, next.x, m);
          y = lerp(prev.y, next.y, m);
          z = lerp(prev.z, next.z, m);
          ry = lerp(prev.ry, next.ry, m);
          opacity = lerp(prev.opacity, next.opacity, m);
        }
        el.style.transform = `translate3d(${x.toFixed(3)}em, ${y.toFixed(3)}em, ${z.toFixed(3)}em) rotateY(${ry.toFixed(2)}deg)`;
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

    // Four gentle springs carry scene transitions and resets while keeping velocity on reversal.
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

    return () => {
      cancelAnimationFrame(a.raf);
      a.raf = 0;
      a.visible = false;
      sp.pitch.stop();
      sp.yaw.stop();
      sp.roll.stop();
      sp.fov.stop();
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

  // Scene change: motor camera springs to the new pose and morph slot trajectories.
  const prevSceneProp = useRef(scene);
  useEffect(() => {
    if (prevSceneProp.current === scene) return;
    const a = anim.current;
    const sp = springsRef.current;
    a.prevScene = prevSceneProp.current;
    a.prevPhase = a.phase;
    a.scene = scene;
    a.phase = 0;
    a.morph = reducedMotion() ? 1 : 0;
    prevSceneProp.current = scene;

    const pose = POSE_BY_SCENE[scene];
    if (sp) {
      if (reducedMotion()) {
        sp.pitch.jump(pose.pitch);
        sp.yaw.jump(pose.yaw);
        sp.roll.jump(pose.roll);
        sp.fov.jump(pose.fov);
      } else {
        sp.pitch.set(pose.pitch);
        sp.yaw.set(pose.yaw);
        sp.roll.set(pose.roll);
        sp.fov.set(pose.fov);
      }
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
      if (reducedMotion()) {
        sp.pitch.jump(pose.pitch);
        sp.yaw.jump(pose.yaw);
        sp.roll.jump(pose.roll);
        sp.fov.jump(pose.fov);
      } else {
        sp.pitch.set(pose.pitch);
        sp.yaw.set(pose.yaw);
        sp.roll.set(pose.roll);
        sp.fov.set(pose.fov);
      }
    }
    if (a.tilted) {
      a.tilted = false;
      callbacks.current.onTiltChange?.(false);
    }
  }, [resetSignal]);

  // Wheel over the screen scrubs the crawl forward or backward with detent clicks.
  const onWheelEvent = useEffectEvent((deltaY: number) => {
    callbacks.current.onInteract?.();
    anim.current.phase += deltaY * 0.0045;
    wakeRef.current();
  });
  useEffect(() => {
    const el = screenRef.current!;
    let acc = 0;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      onWheelEvent(e.deltaY);
      acc += Math.abs(e.deltaY * 0.0045);
      if (acc >= SCRUB_TICK) {
        acc %= SCRUB_TICK;
        play("tick", { gain: 0.4, pitch: detent() });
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
    const a = anim.current;
    const sp = springsRef.current;
    const pose = POSE_BY_SCENE[a.scene];
    if (!sp) return;
    if (reducedMotion()) {
      sp.pitch.jump(pose.pitch);
      sp.yaw.jump(pose.yaw);
      sp.roll.jump(pose.roll);
      sp.fov.jump(pose.fov);
    } else {
      sp.pitch.set(pose.pitch);
      sp.yaw.set(pose.yaw);
      sp.roll.set(pose.roll);
      sp.fov.set(pose.fov);
    }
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
    if (reducedMotion()) {
      sp.pitch.jump(nextPitch);
      sp.yaw.jump(nextYaw);
    } else {
      sp.pitch.set(nextPitch);
      sp.yaw.set(nextYaw);
    }
    markTilted(true);
    play("tick", { gain: 0.5, pitch: detent() });
  }

  const [initial] = useState(() => ({
    pose: POSE_BY_SCENE[scene],
    slots: Array.from({ length: SLOTS }, (_, i) => slotAt(scene, i, 0, 2)),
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
        aria-label="Perspective stage — drag or use arrow keys to tilt camera, scroll to scrub, Space to pause, Home to reset"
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
            style={{ perspective: `${initial.pose.fov}em`, perspectiveOrigin: "50% 50%" }}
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
                    "absolute text-center text-[1.28em] font-normal leading-[1.35] tracking-[-0.02em] [backface-visibility:hidden] will-change-transform",
                    wrapLong ? "max-w-[24ch] text-balance" : "whitespace-nowrap",
                  )}
                  style={{
                    transform: `translate3d(${init.x.toFixed(3)}em, ${init.y.toFixed(3)}em, ${init.z.toFixed(3)}em) rotateY(${init.ry.toFixed(2)}deg)`,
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
  const [scene, setScene] = useState<CrawlScene>("crawl");
  const [playing, setPlaying] = useState(false); // holds first frame until power-up checks host transport
  const [cycling, setCycling] = useState(false);
  const [tilted, setTilted] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [announcement, setAnnouncement] = useState("");

  const rootRef = useRef<HTMLDivElement>(null);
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

  // Untouched demo steps Crawl → Drift → Flyby → Orbit every 3.2 s.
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
          onTogglePlay={togglePlay}
          onInteract={claimHand}
        />

        {/* The text LCD and the play/pause key, level with each other. */}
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
