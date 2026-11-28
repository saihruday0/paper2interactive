import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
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
