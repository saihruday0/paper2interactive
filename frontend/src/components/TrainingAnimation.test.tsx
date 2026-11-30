import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import { sampleFrames } from "@/lib/animation/stepper";
import { runLinear } from "@/lib/models/linearRegression";
import { runLogistic } from "@/lib/models/logistic";
import type { InteractiveConfig } from "@/types/paper";
import InteractiveDemo from "./InteractiveDemo";

const config = DEMO_PAPER.interactive_config;
const spec0 = config.model_spec!;
const dataParams: InteractiveConfig["parameters"] = [
  { name: "lr", label: "Step size", min: 0.001, max: 2, default: 0.1, step: 0.001, role: "learning_rate" },
  { name: "T", label: "Rounds", min: 1, max: 300, default: 200, step: 1, role: "iterations" },
  { name: "noise", label: "Spread", min: 0, max: 2, default: 0.3, step: 0.05, role: "noise" },
];
const dataConfig = (type: "linear_regression" | "logistic_classification"): InteractiveConfig => ({
  ...config,
  parameters: dataParams,
  model_spec: { ...spec0, model_type: type, equation_text: "y = w x + b" },
});

function setReduced(on: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes("reduce"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  setReduced(false);
  vi.useRealTimers();
});

const player = () => screen.getByTestId("training-player");
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));

describe("model trajectories", () => {
  it("linear: one frame per iteration and the last frame is the final fit", () => {
    const r = runLinear({
      learningRate: 0.1, iterations: 50, noise: 0.3, nPoints: 40, regularization: 0,
      seed: 7, trueSlope: 2, trueIntercept: 1,
    });
    expect(r.trajectory).toHaveLength(51);
    expect(r.trajectory).toHaveLength(r.curve.length);
    expect(r.trajectory[0]).toEqual({ w: 0, b: 0 });
    expect(r.trajectory[50]).toEqual({ w: r.w, b: r.b });
  });

  it("linear: a diverging run keeps full-length, finite frames", () => {
    const r = runLinear({
      learningRate: 5, iterations: 60, noise: 0.3, nPoints: 40, regularization: 0,
      seed: 7, trueSlope: 2, trueIntercept: 1,
    });
    expect(r.trajectory).toHaveLength(61);
    expect(r.trajectory.every((t) => Number.isFinite(t.w) && Number.isFinite(t.b))).toBe(true);
    expect(r.trajectory[60]).toEqual({ w: r.w, b: r.b });
  });

  it("logistic: one frame per iteration and the last frame is the final boundary", () => {
    const r = runLogistic({
      learningRate: 0.5, iterations: 40, noise: 0.5, nPoints: 60, regularization: 0,
      seed: 3, separation: 3,
    });
    expect(r.trajectory).toHaveLength(41);
    expect(r.trajectory[40]).toEqual({ w1: r.w1, w2: r.w2, b: r.b });
  });
});

describe("training animation: quadratic stand-in", () => {
  it("shows the final result until a control is used, then steps frame by frame", () => {
    render(<InteractiveDemo config={{ ...config, model_spec: null as never }} />);
    expect(player()).toHaveAttribute("data-engaged", "false");
    const finalIter = Number(player().getAttribute("data-iteration"));
    expect(finalIter).toBeGreaterThan(1);

    click(/next frame/i);
    expect(player()).toHaveAttribute("data-engaged", "true");
    expect(player()).toHaveAttribute("data-iteration", "0");
    click(/next frame/i);
    expect(player()).toHaveAttribute("data-iteration", "1");
    click(/previous frame/i);
    expect(player()).toHaveAttribute("data-iteration", "0");

    click(/show final result/i);
    expect(player()).toHaveAttribute("data-engaged", "false");
    expect(player()).toHaveAttribute("data-iteration", String(finalIter));
  });

  it("moving a slider returns to the final view", () => {
    render(<InteractiveDemo config={{ ...config, model_spec: null as never }} />);
    click(/next frame/i);
    expect(player()).toHaveAttribute("data-engaged", "true");
    fireEvent.change(screen.getByLabelText("Learning Rate (α)"), { target: { value: "0.2" } });
    expect(player()).toHaveAttribute("data-engaged", "false");
  });

  it("auto-play reaches the last frame, which is the non-animated final iteration", () => {
    vi.useFakeTimers();
    render(<InteractiveDemo config={{ ...config, model_spec: null as never }} />);
    const finalIter = player().getAttribute("data-iteration");
    act(() => void click(/^play$/i));
    expect(player()).toHaveAttribute("data-iteration", "0");
    act(() => void vi.advanceTimersByTime(60_000));
    expect(player()).toHaveAttribute("data-iteration", finalIter!);
    expect(screen.getByRole("button", { name: /^play$/i })).toBeInTheDocument();
  });

  it("restart returns to iteration 0 and pause holds the frame", () => {
    vi.useFakeTimers();
    render(<InteractiveDemo config={{ ...config, model_spec: null as never }} />);
    act(() => void click(/^play$/i));
    act(() => void vi.advanceTimersByTime(90 * 3));
    act(() => void click(/^pause$/i));
    const held = player().getAttribute("data-iteration");
    expect(Number(held)).toBeGreaterThan(0);
    act(() => void vi.advanceTimersByTime(5000));
    expect(player()).toHaveAttribute("data-iteration", held!);
    click(/restart/i);
    expect(player()).toHaveAttribute("data-iteration", "0");
  });
});

describe("training animation: data models", () => {
  it.each(["linear_regression", "logistic_classification"] as const)(
    "%s: stepping changes the readout and the last frame matches the final result",
    (type) => {
      render(<InteractiveDemo config={dataConfig(type)} />);
      const finalIter = player().getAttribute("data-iteration")!;
      expect(player()).toHaveTextContent(/final result/i);

      click(/next frame/i);
      expect(player()).toHaveTextContent(/iteration 0 of/i);
      click(/next frame/i);
      // 200 iterations are shown as at most 100 evenly spaced frames.
      expect(player()).toHaveTextContent(new RegExp(`iteration ${sampleFrames(200)[1]} of`, "i"));

      // Jump to the end by playing with timers.
      vi.useFakeTimers();
      act(() => void click(/^play$/i));
      act(() => void vi.advanceTimersByTime(60_000));
      expect(player()).toHaveAttribute("data-iteration", finalIter);
    },
  );

  it("reduced motion: Play is disabled but frames can still be stepped", () => {
    setReduced(true);
    render(<InteractiveDemo config={dataConfig("linear_regression")} />);
    expect(screen.getByRole("button", { name: /^play$/i })).toBeDisabled();
    click(/next frame/i);
    click(/next frame/i);
    expect(player()).toHaveAttribute("data-iteration", String(sampleFrames(200)[1]));
  });

  it("changing a slider drops back to the final result", () => {
    render(<InteractiveDemo config={dataConfig("linear_regression")} />);
    click(/next frame/i);
    expect(player()).toHaveAttribute("data-engaged", "true");
    fireEvent.change(screen.getByLabelText("Step size"), { target: { value: "0.2" } });
    expect(player()).toHaveAttribute("data-engaged", "false");
  });
});
