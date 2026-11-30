import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

import type { VisualExplanation } from "@/types/paper";
import { makeVisual } from "@/lib/visuals/testData";
import { flowSteps } from "./steps";
import {
  initialStepper,
  sampleFrames,
  stepperReducer,
  tickDelay,
  useStepper,
  type StepperState,
} from "./stepper";

const run = (s: StepperState, ...types: Parameters<typeof stepperReducer>[1][]) =>
  types.reduce(stepperReducer, s);

describe("stepperReducer", () => {
  const s0 = initialStepper(4);

  it("next/prev clamp at both ends and stop playback", () => {
    expect(run(s0, { type: "prev" }).step).toBe(0);
    expect(run(s0, { type: "next" }, { type: "next" }).step).toBe(2);
    expect(run(s0, { type: "goto", step: 99 }).step).toBe(3);
    expect(run(s0, { type: "next" }, { type: "next" }, { type: "next" }, { type: "next" }).step).toBe(3);
    expect(run(s0, { type: "play" }, { type: "next" }).playing).toBe(false);
  });

  it("tick advances only while playing and stops itself at the last step", () => {
    expect(run(s0, { type: "tick" }).step).toBe(0);
    let s = run(s0, { type: "play" });
    s = run(s, { type: "tick" }, { type: "tick" });
    expect(s.step).toBe(2);
    expect(s.playing).toBe(true);
    s = run(s, { type: "tick" });
    expect(s).toMatchObject({ step: 3, playing: false });
  });

  it("play from the end starts over; restart goes to step 0 paused", () => {
    const end = run(s0, { type: "goto", step: 3 });
    expect(run(end, { type: "play" })).toMatchObject({ step: 0, playing: true });
    expect(run(end, { type: "restart" })).toMatchObject({ step: 0, playing: false });
  });

  it("pause keeps the step; speed accepts only known values", () => {
    const s = run(s0, { type: "play" }, { type: "tick" }, { type: "pause" });
    expect(s).toMatchObject({ step: 1, playing: false });
    expect(run(s0, { type: "setSpeed", speed: 2 }).speed).toBe(2);
    expect(run(s0, { type: "setSpeed", speed: 3 as never }).speed).toBe(1);
  });

  it("a single-step animation cannot play; shrinking the count clamps the step", () => {
    expect(run(initialStepper(1), { type: "play" }).playing).toBe(false);
    const s = run(run(s0, { type: "goto", step: 3 }), { type: "setCount", count: 2 });
    expect(s).toMatchObject({ step: 1, count: 2 });
  });

  it("is deterministic: the same actions always give the same state", () => {
    const acts = [{ type: "play" }, { type: "tick" }, { type: "tick" }, { type: "prev" }] as const;
    expect(run(s0, ...acts)).toEqual(run(s0, ...acts));
  });

  it("tickDelay scales with speed", () => {
    expect(tickDelay(1000, 0.5)).toBe(2000);
    expect(tickDelay(1000, 2)).toBe(500);
  });
});

describe("useStepper timers", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("auto-plays at the interval, then stops at the end", () => {
    const { result } = renderHook(() => useStepper(3, 1000, false));
    act(() => result.current.dispatch({ type: "play" }));
    act(() => void vi.advanceTimersByTime(999));
    expect(result.current.state.step).toBe(0);
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current.state.step).toBe(1);
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current.state).toMatchObject({ step: 2, playing: false });
  });

  it("pause stops the timer; speed changes the interval", () => {
    const { result } = renderHook(() => useStepper(10, 1000, false));
    act(() => {
      result.current.dispatch({ type: "setSpeed", speed: 2 });
      result.current.dispatch({ type: "play" });
    });
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current.state.step).toBe(2);
    act(() => result.current.dispatch({ type: "pause" }));
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current.state.step).toBe(2);
  });

  it("reduced motion never auto-plays but stepping by hand works", () => {
    const { result } = renderHook(() => useStepper(5, 1000, true));
    act(() => result.current.dispatch({ type: "play" }));
    act(() => void vi.advanceTimersByTime(10_000));
    expect(result.current.state.step).toBe(0);
    act(() => result.current.dispatch({ type: "next" }));
    expect(result.current.state.step).toBe(1);
  });
});

describe("sampleFrames", () => {
  it("returns every iteration when there are few", () => {
    expect(sampleFrames(4)).toEqual([0, 1, 2, 3, 4]);
  });
  it("caps the count and always keeps the first and last iteration", () => {
    const f = sampleFrames(1000, 100);
    expect(f.length).toBeLessThanOrEqual(100);
    expect(f[0]).toBe(0);
    expect(f[f.length - 1]).toBe(1000);
    expect([...f].sort((a, b) => a - b)).toEqual(f);
  });
});

describe("flowSteps", () => {
  const node = (id: string, extra = {}) => ({ id, label: id.toUpperCase(), ...extra });

  it("orders pipeline steps along the edges, whatever the node order", () => {
    const v: VisualExplanation = {
      ...makeVisual("pipeline", 3),
      nodes: [node("c"), node("a"), node("b")],
      edges: [
        { from_id: "a", to_id: "b" },
        { from_id: "b", to_id: "c" },
      ],
    };
    const steps = flowSteps(v)!;
    expect(steps.map((s) => s.nodeId)).toEqual(["a", "b", "c"]);
    expect(steps.map((s) => s.fromId)).toEqual([null, "a", "b"]);
  });

  it("visits every node once even with a cycle", () => {
    const v: VisualExplanation = {
      ...makeVisual("architecture", 3),
      nodes: [node("a"), node("b"), node("c")],
      edges: [
        { from_id: "a", to_id: "b" },
        { from_id: "b", to_id: "c" },
        { from_id: "c", to_id: "a" },
      ],
    };
    expect(flowSteps(v)!.map((s) => s.nodeId).sort()).toEqual(["a", "b", "c"]);
  });

  it("each caption carries its own node's source", () => {
    const src = { page_number: 3, quote: "q", section_index: 0, verified: true };
    const v: VisualExplanation = {
      ...makeVisual("pipeline", 2),
      nodes: [node("a", { detail: "does a" }), node("b", { source: src })],
      edges: [{ from_id: "a", to_id: "b" }],
    };
    const steps = flowSteps(v)!;
    expect(steps[0]).toMatchObject({ caption: "A: does a", source: null });
    expect(steps[1].source).toEqual(src);
  });

  it("does not animate other kinds, the paper outline, or tiny graphs", () => {
    expect(flowSteps(makeVisual("concept_map"))).toBeNull();
    expect(flowSteps(makeVisual("timeline"))).toBeNull();
    expect(flowSteps(makeVisual("before_after"))).toBeNull();
    expect(flowSteps({ ...makeVisual("pipeline"), origin: "outline" })).toBeNull();
    const one = makeVisual("pipeline", 4);
    expect(flowSteps({ ...one, nodes: one.nodes.slice(0, 1) })).toBeNull();
  });
});

describe("animation code safety", () => {
  it("never evaluates code", () => {
    for (const f of ["src/lib/animation/stepper.ts", "src/lib/animation/steps.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toMatch(/\beval\s*\(|new Function|\bFunction\s*\(/);
    }
  });
});
