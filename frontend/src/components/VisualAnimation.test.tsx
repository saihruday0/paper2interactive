import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import { makeVisual } from "@/lib/visuals/testData";
import type { VisualExplanation as VisualData } from "@/types/paper";
import VisualExplanation from "./VisualExplanation";

const demo = DEMO_PAPER.visuals![0];

function reduceMotion(on: boolean) {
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
  reduceMotion(false);
  vi.useRealTimers();
});

const active = () => document.querySelector('[data-active="true"]')?.getAttribute("data-node");

describe("diagram animation", () => {
  it("starts static, then Next walks the nodes in edge order with a sourced caption", async () => {
    reduceMotion(false);
    render(<VisualExplanation visual={demo} />);
    expect(active()).toBeUndefined();
    expect(screen.getByTestId("step-caption")).toHaveTextContent(/press play or next/i);

    await userEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(active()).toBe("loss");
    expect(screen.getByTestId("step-caption")).toHaveTextContent("Least-squares loss");
    expect(screen.getByTestId("step-caption")).toHaveTextContent(/we minimize L\(w\)/);

    await userEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(active()).toBe("grad");
    expect(screen.getByTestId("flow-dot")).toBeInTheDocument();
    expect(document.querySelector('[data-node="loss"]')).toHaveAttribute("data-state", "done");
    expect(document.querySelector('[data-node="update"]')).toHaveAttribute("data-state", "pending");
    expect(screen.getByTestId("animation-readout")).toHaveTextContent("Step 2 of 4");
  });

  it("Previous, Restart and the end of the walk behave", async () => {
    render(<VisualExplanation visual={demo} />);
    const next = screen.getByRole("button", { name: "Next step" });
    for (let i = 0; i < 4; i++) await userEvent.click(next);
    expect(active()).toBe("check");
    expect(next).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Previous step" }));
    expect(active()).toBe("update");
    await userEvent.click(screen.getByRole("button", { name: /restart/i }));
    expect(active()).toBe("loss");
    await userEvent.click(screen.getByRole("button", { name: /show full diagram/i }));
    expect(active()).toBeUndefined();
  });

  it("auto-plays on a timer, pauses, and stops at the last step", () => {
    reduceMotion(false);
    vi.useFakeTimers();
    render(<VisualExplanation visual={demo} />);
    act(() => screen.getByRole("button", { name: /^play$/i }).click());
    expect(active()).toBe("loss");
    act(() => void vi.advanceTimersByTime(1400));
    expect(active()).toBe("grad");
    act(() => screen.getByRole("button", { name: /^pause$/i }).click());
    act(() => void vi.advanceTimersByTime(10_000));
    expect(active()).toBe("grad");
    act(() => screen.getByRole("button", { name: /^play$/i }).click());
    act(() => void vi.advanceTimersByTime(10_000));
    expect(active()).toBe("check");
    expect(screen.getByRole("button", { name: /^play$/i })).toBeInTheDocument();
  });

  it("labels steps whose source is unverified or missing", async () => {
    const v: VisualData = makeVisual("pipeline", 3);
    v.nodes[0].source = { page_number: 2, quote: "maybe", section_index: 0, verified: false };
    v.nodes[1].source = null;
    render(<VisualExplanation visual={v} />);
    const next = screen.getByRole("button", { name: "Next step" });
    await userEvent.click(next);
    expect(within(screen.getByTestId("step-caption")).getByText("Unverified source")).toBeInTheDocument();
    await userEvent.click(next);
    expect(screen.getByTestId("step-caption")).toHaveTextContent("No source for this step");
  });

  it("reduced motion: Play and speed are disabled, stepping still works", async () => {
    reduceMotion(true);
    render(<VisualExplanation visual={demo} />);
    expect(screen.getByRole("button", { name: /^play$/i })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: /speed/i })).toBeDisabled();
    expect(screen.getByText(/auto-play is off/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(active()).toBe("loss");
  });

  it("controls are reachable and operable by keyboard", async () => {
    render(<VisualExplanation visual={demo} />);
    screen.getByRole("button", { name: "Next step" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(active()).toBe("loss");
  });

  it("no controls for kinds that do not flow, and none for the paper outline", () => {
    for (const kind of ["concept_map", "timeline", "before_after"] as const) {
      const { unmount } = render(<VisualExplanation visual={makeVisual(kind)} />);
      expect(screen.queryByTestId("animation-controls")).toBeNull();
      unmount();
    }
    render(<VisualExplanation visual={{ ...makeVisual("pipeline"), origin: "outline" }} />);
    expect(screen.queryByTestId("animation-controls")).toBeNull();
  });
});
