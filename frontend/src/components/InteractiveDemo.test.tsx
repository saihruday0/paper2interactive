import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import type { InteractiveConfig } from "@/types/paper";
import InteractiveDemo from "./InteractiveDemo";

const config = DEMO_PAPER.interactive_config;

function renderDemo(cfg = config) {
  return render(<InteractiveDemo config={cfg} />);
}

describe("InteractiveDemo", () => {
  it("renders a slider per parameter at its default", () => {
    renderDemo();
    const lr = screen.getByLabelText("Learning Rate (α)") as HTMLInputElement;
    expect(lr.type).toBe("range");
    expect(Number(lr.value)).toBeCloseTo(0.05);
    expect(screen.getByLabelText("Gradient Noise (σ)")).toBeInTheDocument();
  });

  it("starts in the converging regime", () => {
    renderDemo();
    expect(screen.getByText("Converging")).toBeInTheDocument();
  });

  it("reports divergence above the critical learning rate (2/L = 0.5)", () => {
    renderDemo();
    fireEvent.change(screen.getByLabelText("Learning Rate (α)"), {
      target: { value: "0.6" },
    });
    expect(screen.getByText("Diverging")).toBeInTheDocument();
  });

  it("flags oscillating convergence between 1/L and 2/L", () => {
    renderDemo();
    fireEvent.change(screen.getByLabelText("Learning Rate (α)"), {
      target: { value: "0.4" },
    });
    expect(screen.getByText("Converging (oscillating)")).toBeInTheDocument();
  });

  it("Reset restores default parameter values", () => {
    renderDemo();
    const lr = screen.getByLabelText("Learning Rate (α)") as HTMLInputElement;
    fireEvent.change(lr, { target: { value: "0.6" } });
    fireEvent.click(screen.getByRole("button", { name: /reset/i }));
    expect(Number(lr.value)).toBeCloseTo(0.05);
    expect(screen.getByText("Converging")).toBeInTheDocument();
  });

  it("only offers a new noise sample when noise is non-zero", () => {
    renderDemo();
    expect(screen.getByRole("button", { name: /new noise sample/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Gradient Noise (σ)"), {
      target: { value: "0" },
    });
    expect(screen.queryByRole("button", { name: /new noise sample/i })).toBeNull();
  });

  it("marks unrecognised parameters as unused", () => {
    renderDemo({
      ...config,
      parameters: [
        ...config.parameters,
        { name: "mystery", label: "Mystery", min: 0, max: 1, default: 0.5, step: 0.1 },
      ],
    });
    expect(screen.getByText("Not used by this model")).toBeInTheDocument();
  });

  it("handles a paper with no parameters", () => {
    renderDemo({ ...config, parameters: [] });
    expect(screen.getByText(/defines no adjustable parameters/i)).toBeInTheDocument();
  });

  it("always shows assumptions and limitations", () => {
    renderDemo();
    expect(screen.getByText(/Assumptions & Limitations/)).toBeInTheDocument();
  });
});

/* -------------------------------------------------------------------------- */
/*  Model specs (roadmap #5)                                                   */
/* -------------------------------------------------------------------------- */

const spec0 = DEMO_PAPER.interactive_config.model_spec!;
const dataParams: InteractiveConfig["parameters"] = [
  { name: "lr", label: "Step size", min: 0.001, max: 2, default: 0.1, step: 0.001, role: "learning_rate" },
  { name: "T", label: "Rounds", min: 1, max: 300, default: 200, step: 1, role: "iterations" },
  { name: "noise", label: "Spread", min: 0, max: 2, default: 0.3, step: 0.05, role: "noise" },
];

function dataConfig(
  type: "linear_regression" | "logistic_classification",
  over: Partial<InteractiveConfig> = {},
): InteractiveConfig {
  return {
    ...config,
    parameters: dataParams,
    model_spec: { ...spec0, model_type: type, equation_text: "y = w x + b" },
    ...over,
  };
}

describe("InteractiveDemo with a model spec", () => {
  it("shows no generic-model notice when the spec is valid", () => {
    renderDemo();
    expect(screen.queryByTestId("generic-model-notice")).toBeNull();
    expect(screen.getByText(/Paper's rule:/)).toBeInTheDocument();
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["unknown type", { ...spec0, model_type: "neural_net" }],
    ["empty equation", { ...spec0, equation_text: "" }],
  ])("falls back to the stand-in with a visible notice when the spec is %s", (_n, bad) => {
    renderDemo({ ...config, model_spec: bad as never });
    expect(screen.getByTestId("generic-model-notice")).toHaveTextContent(/generic model/i);
    // The stand-in still works.
    expect(screen.getByText("Converging")).toBeInTheDocument();
  });

  it("falls back when a data model lacks learning-rate / iterations sliders", () => {
    renderDemo({
      ...dataConfig("linear_regression"),
      parameters: dataParams.filter((p) => p.role !== "iterations"),
    });
    expect(screen.getByTestId("generic-model-notice")).toBeInTheDocument();
    expect(screen.queryByTestId("data-model-demo")).toBeNull();
  });

  it("ties the equation to its source", () => {
    renderDemo();
    const rule = screen.getByText(/Paper's rule:/).parentElement!;
    expect(rule).toHaveTextContent("Source · p. 4");
    // The learning-rate slider carries its own source chip too.
    expect(screen.getAllByText("Source · p. 4").length).toBeGreaterThanOrEqual(2);
  });

  it("an explicit role drives the model even when the name is unrecognisable", () => {
    renderDemo({
      ...config,
      parameters: [
        { name: "zeta", label: "Zeta", min: 0.001, max: 1, default: 0.05, step: 0.01, role: "learning_rate" },
      ],
    });
    expect(screen.getByText("Converging")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Zeta"), { target: { value: "0.6" } });
    expect(screen.getByText("Diverging")).toBeInTheDocument();
  });
});

describe("linear regression demo", () => {
  it("renders the data model, not the quadratic, and converges by default", () => {
    renderDemo(dataConfig("linear_regression"));
    expect(screen.getByTestId("data-model-demo")).toBeInTheDocument();
    expect(screen.getByTestId("model-status")).toHaveTextContent("Converged");
    expect(screen.getByText(/Slope w/)).toBeInTheDocument();
  });

  it("updates results live when a slider moves", () => {
    renderDemo(dataConfig("linear_regression"));
    const loss = () => screen.getByText("Final loss").nextElementSibling!.textContent;
    const before = loss();
    fireEvent.change(screen.getByLabelText("Rounds"), { target: { value: "2" } });
    expect(loss()).not.toBe(before);
    expect(screen.getByTestId("model-status")).toHaveTextContent("Still converging");
  });

  it("reports divergence for a learning rate that is too large", () => {
    renderDemo(dataConfig("linear_regression"));
    fireEvent.change(screen.getByLabelText("Step size"), { target: { value: "2" } });
    expect(screen.getByTestId("model-status")).toHaveTextContent("Diverging");
  });

  it("is deterministic until a new sample is drawn, and Reset restores defaults", () => {
    renderDemo(dataConfig("linear_regression"));
    const slope = () => screen.getByText(/Slope w/).nextElementSibling!.textContent;
    const initial = slope();
    fireEvent.change(screen.getByLabelText("Spread"), { target: { value: "0.3" } });
    expect(slope()).toBe(initial);
    fireEvent.click(screen.getByRole("button", { name: /new data sample/i }));
    expect(slope()).not.toBe(initial);
    fireEvent.click(screen.getByRole("button", { name: /reset/i }));
    expect(slope()).toBe(initial);
  });

  it("states its assumptions and limitations", () => {
    renderDemo({
      ...dataConfig("linear_regression"),
      model_spec: { ...spec0, model_type: "linear_regression", equation_text: "y", assumptions: ["Paper-specific assumption."] },
    });
    expect(screen.getByText(/Assumptions & Limitations/)).toBeInTheDocument();
    expect(screen.getByText(/Paper-specific assumption/)).toBeInTheDocument();
    expect(screen.getByText(/Synthetic data stand in/)).toBeInTheDocument();
  });
});

describe("logistic classification demo", () => {
  it("renders accuracy and a converged status", () => {
    renderDemo(dataConfig("logistic_classification"));
    expect(screen.getByTestId("data-model-demo")).toBeInTheDocument();
    expect(screen.getByText("Accuracy").nextElementSibling!.textContent).toMatch(/^\d+\.\d%$/);
  });

  it("gets a lower loss with more iterations", () => {
    renderDemo(dataConfig("logistic_classification"));
    const loss = () =>
      Number(screen.getByText("Final log-loss").nextElementSibling!.textContent);
    fireEvent.change(screen.getByLabelText("Rounds"), { target: { value: "3" } });
    const short = loss();
    fireEvent.change(screen.getByLabelText("Rounds"), { target: { value: "300" } });
    expect(loss()).toBeLessThan(short);
  });
});
