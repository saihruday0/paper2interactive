import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import { LEVEL_KEY, useReadingLevel, withSummaries } from "@/lib/level";
import LevelToggle from "./LevelToggle";

const getPrerequisites = vi.fn();
let failPrereq = false;
vi.mock("@/lib/api", () => ({
  getPrerequisites: (...a: unknown[]) =>
    failPrereq ? Promise.reject(new Error("x")) : getPrerequisites(...a),
}));

import Prerequisites from "./Prerequisites";

const src = { page_number: 2, quote: "Gradient descent is a method.", section_index: 0, verified: true };
const map = {
  kind: "concept_map",
  title: "What to know before reading",
  caption: "",
  alt_text: "Prerequisites",
  section_index: 0,
  origin: "llm",
  nodes: [
    { id: "gd", label: "Gradient descent", detail: "A method.", origin: "paper", source: src },
    { id: "calc", label: "Calculus", detail: "Derivatives.", origin: "general", source: null },
    { id: "this-paper", label: "This paper", origin: "paper" },
  ],
  edges: [
    { from_id: "gd", to_id: "this-paper" },
    { from_id: "calc", to_id: "this-paper" },
  ],
};

beforeEach(() => {
  window.localStorage.clear();
  getPrerequisites.mockReset();
  failPrereq = false;
});

describe("level toggle and persistence", () => {
  it("marks the selected level and reports changes", () => {
    const onChange = vi.fn();
    render(<LevelToggle level="student" onChange={onChange} />);
    expect(screen.getByRole("radio", { name: "Student" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Expert" }));
    expect(onChange).toHaveBeenCalledWith("expert");
  });

  it("remembers the level in localStorage and ignores junk", () => {
    window.localStorage.setItem(LEVEL_KEY, "expert");
    const { result } = renderHook(() => useReadingLevel());
    expect(result.current[0]).toBe("expert");
    act(() => result.current[1]("beginner"));
    expect(window.localStorage.getItem(LEVEL_KEY)).toBe("beginner");

    window.localStorage.setItem(LEVEL_KEY, "wizard");
    expect(renderHook(() => useReadingLevel()).result.current[0]).toBe("student");
  });

  it("swaps only summaries, and only when the lengths match", () => {
    const n = DEMO_PAPER.sections.length;
    const swapped = withSummaries(DEMO_PAPER, Array.from({ length: n }, (_, i) => `S${i}`));
    expect(swapped.sections[0].summary).toBe("S0");
    expect(swapped.sections[0].grounded_text).toBe(DEMO_PAPER.sections[0].grounded_text);
    expect(swapped.sections[0].page_number).toBe(DEMO_PAPER.sections[0].page_number);
    expect(withSummaries(DEMO_PAPER, ["only one"])).toBe(DEMO_PAPER);
    expect(withSummaries(DEMO_PAPER, null)).toBe(DEMO_PAPER);
  });
});

describe("Prerequisites", () => {
  it("shows a source chip for paper concepts and a General background label otherwise", async () => {
    getPrerequisites.mockResolvedValue({ visual: map, source: "mock" });
    render(<Prerequisites paperId="p" />);
    const list = await screen.findByTestId("prerequisites");
    expect(list).toHaveTextContent("Source · p. 2");
    expect(list).toHaveTextContent("General background");
    expect(list.textContent!.match(/General background/g)).toHaveLength(1);
  });

  it("renders nothing when there is no map or the request fails", async () => {
    getPrerequisites.mockResolvedValue({ visual: null, source: "mock" });
    const { container } = render(<Prerequisites paperId="p" />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();

    failPrereq = true;
    const second = render(<Prerequisites paperId="q" />);
    await act(async () => {});
    expect(second.container).toBeEmptyDOMElement();
  });
});
