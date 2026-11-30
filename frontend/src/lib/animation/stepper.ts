/**
 * Pure state machine behind every step-by-step animation.
 *
 * Everything drawn is a function of `step`; a timer may only dispatch `tick`,
 * so stepping by hand and auto-play always show exactly the same frames.
 */
import { useEffect, useReducer } from "react";

export const SPEEDS = [0.5, 1, 2] as const;
export type Speed = (typeof SPEEDS)[number];

export interface StepperState {
  /** Index of the current step, 0..count-1. */
  step: number;
  playing: boolean;
  speed: Speed;
  count: number;
}

export type StepperAction =
  | { type: "play" }
  | { type: "pause" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "restart" }
  | { type: "goto"; step: number }
  | { type: "tick" }
  | { type: "setSpeed"; speed: Speed }
  | { type: "setCount"; count: number };

export function initialStepper(count: number, step = 0): StepperState {
  const n = Math.max(1, Math.floor(count));
  return { step: Math.min(Math.max(0, step), n - 1), playing: false, speed: 1, count: n };
}

export function stepperReducer(s: StepperState, a: StepperAction): StepperState {
  const last = s.count - 1;
  switch (a.type) {
    case "play":
      // Playing from the end starts over, like a video player.
      return s.step >= last ? { ...s, step: 0, playing: last > 0 } : { ...s, playing: true };
    case "pause":
      return { ...s, playing: false };
    case "next":
      return { ...s, step: Math.min(last, s.step + 1), playing: false };
    case "prev":
      return { ...s, step: Math.max(0, s.step - 1), playing: false };
    case "restart":
      return { ...s, step: 0, playing: false };
    case "goto":
      return { ...s, step: Math.min(last, Math.max(0, Math.floor(a.step))), playing: false };
    case "tick": {
      if (!s.playing) return s;
      const step = Math.min(last, s.step + 1);
      return { ...s, step, playing: step < last };
    }
    case "setSpeed":
      return SPEEDS.includes(a.speed) ? { ...s, speed: a.speed } : s;
    case "setCount": {
      const n = Math.max(1, Math.floor(a.count));
      return { ...s, count: n, step: Math.min(s.step, n - 1), playing: s.playing && n > 1 };
    }
    default:
      return s;
  }
}

/** Interval between auto-play ticks for a base duration and a speed. */
export function tickDelay(baseMs: number, speed: Speed): number {
  return Math.round(baseMs / speed);
}

export function useStepper(count: number, baseMs: number, reducedMotion: boolean) {
  const [state, dispatch] = useReducer(stepperReducer, count, (c) => initialStepper(c));

  useEffect(() => {
    dispatch({ type: "setCount", count });
  }, [count]);

  useEffect(() => {
    if (!state.playing || reducedMotion) return;
    const id = setInterval(() => dispatch({ type: "tick" }), tickDelay(baseMs, state.speed));
    return () => clearInterval(id);
  }, [state.playing, state.speed, baseMs, reducedMotion]);

  // Reduced motion never auto-plays, even if play was requested.
  useEffect(() => {
    if (reducedMotion) dispatch({ type: "pause" });
  }, [reducedMotion]);

  return { state, dispatch };
}

/** Evenly spaced iteration indices 0..total, always including both ends. */
export function sampleFrames(total: number, max = 100): number[] {
  const t = Math.max(0, Math.floor(total));
  if (t + 1 <= max) return Array.from({ length: t + 1 }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < max; i++) out.push(Math.round((i * t) / (max - 1)));
  return Array.from(new Set(out));
}
