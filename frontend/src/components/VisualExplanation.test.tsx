import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import { makeVisual } from "@/lib/visuals/testData";
import type { SourceRef, VisualKind } from "@/types/paper";
import PaperViewer from "./PaperViewer";
import VisualExplanation from "./VisualExplanation";

const KINDS: VisualKind[] = ["pipeline", "architecture", "concept_map", "timeline", "before_after"];

describe("VisualExplanation", () => {
  it.each(KINDS)("%s renders an SVG with alt text, a caption and its nodes", (kind) => {
    const v = makeVisual(kind);
    render(<VisualExplanation visual={v} />);
    expect(screen.getByRole("img", { name: v.alt_text })).toBeInTheDocument();
    expect(screen.getByText("cap")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-node]")).toHaveLength(v.nodes.length);
    expect(screen.getByTestId("visual-explanation")).toHaveAttribute("data-kind", kind);
  });

  it("labels the paper outline so it is not mistaken for the method", () => {
    const v = {
      ...makeVisual("pipeline"),
      title: "Paper outline (from section headings)",
      origin: "outline" as const,
    };
    render(<VisualExplanation visual={v} />);
    expect(screen.getByText("Paper outline (from section headings)")).toBeInTheDocument();
    expect(screen.getByText(/structure only, not the paper's method/i)).toBeInTheDocument();
  });

  it("does not show the outline note for LLM diagrams", () => {
    render(<VisualExplanation visual={makeVisual("pipeline")} />);
    expect(screen.queryByText(/structure only/i)).toBeNull();
  });

  it("shows a source chip per verified node and 'Unverified source' otherwise", () => {
    const ok: SourceRef = { page_number: 2, quote: "q", section_index: 0, verified: true };
    const bad: SourceRef = { page_number: 3, quote: "r", section_index: 0, verified: false };
    const v = makeVisual("pipeline", 3);
    v.nodes[0].source = ok;
    v.nodes[1].source = bad;
    render(<VisualExplanation visual={v} />);
    const items = document.querySelectorAll("[data-node-item]");
    expect(within(items[0] as HTMLElement).getByText(/Source · p\. 2/)).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText("Unverified source")).toBeInTheDocument();
    expect(within(items[2] as HTMLElement).queryByText(/source/i)).toBeNull();
  });
});

describe("visuals in the reader", () => {
  it("renders the demo pipeline inside its section and a node chip opens the quote", async () => {
    render(<PaperViewer paper={DEMO_PAPER} />);
    const v = DEMO_PAPER.visuals![0];
    const section = document.getElementById(`section-${v.section_index}`)!;
    expect(within(section).getByRole("img", { name: v.alt_text })).toBeInTheDocument();

    const item = section.querySelector('[data-node-item="update"]') as HTMLElement;
    await userEvent.click(within(item).getByRole("button", { name: /locate source/i }));
    const quoteSection = document.getElementById("section-2")!;
    expect(within(quoteSection).getByTestId("source-text")).toBeInTheDocument();
  });

  it("renders nothing, not a placeholder, when there are no visuals or they are invalid", () => {
    const none = { ...DEMO_PAPER, visuals: [] };
    const { unmount } = render(<PaperViewer paper={none} />);
    expect(screen.queryByTestId("visual-explanation")).toBeNull();
    unmount();

    const legacy = { ...DEMO_PAPER, visuals: undefined };
    const r2 = render(<PaperViewer paper={legacy} />);
    expect(screen.queryByTestId("visual-explanation")).toBeNull();
    r2.unmount();

    const bad = {
      ...DEMO_PAPER,
      visuals: [{ ...makeVisual("pipeline"), edges: [{ from_id: "n0", to_id: "ghost" }] }],
    };
    render(<PaperViewer paper={bad} />);
    expect(screen.queryByTestId("visual-explanation")).toBeNull();
  });
});

describe("renderer safety", () => {
  it("never evaluates code or injects raw HTML", () => {
    for (const f of [
      "src/components/VisualExplanation.tsx",
      "src/lib/visuals/layout.ts",
      "src/lib/visuals/validate.ts",
    ]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toMatch(/\beval\s*\(/);
      expect(src).not.toMatch(/new Function|\bFunction\s*\(/);
      expect(src).not.toMatch(/dangerouslySetInnerHTML/);
    }
  });
});
