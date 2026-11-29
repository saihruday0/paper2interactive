import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import type { DiagramKind } from "@/types/paper";
import ConceptDiagram from "./ConceptDiagram";
import PaperViewer from "./PaperViewer";

const KINDS: DiagramKind[] = ["loss_landscape", "regression_fit", "decision_boundary"];

describe("ConceptDiagram", () => {
  it.each(KINDS)("%s has a text alternative and a caption", (kind) => {
    render(
      <ConceptDiagram
        diagram={{ kind, section_index: 0, caption: `Caption for ${kind}`, alt_text: `Alt for ${kind}` }}
      />,
    );
    expect(screen.getByRole("img", { name: `Alt for ${kind}` })).toBeInTheDocument();
    expect(screen.getByText(`Caption for ${kind}`).tagName).toBe("FIGCAPTION");
  });
});

describe("diagrams in the reader", () => {
  it("appear inside the section they illustrate", () => {
    render(<PaperViewer paper={DEMO_PAPER} />);
    const diagram = DEMO_PAPER.interactive_config.model_spec!.diagrams[0];
    const section = document.getElementById(`section-${diagram.section_index}`)!;
    expect(within(section).getByRole("img", { name: diagram.alt_text })).toBeInTheDocument();
    expect(screen.getAllByTestId("concept-diagram")).toHaveLength(1);
  });

  it("are not shown when the spec is invalid or points at a missing section", () => {
    const base = DEMO_PAPER.interactive_config;
    const noSpec = { ...DEMO_PAPER, interactive_config: { ...base, model_spec: null } };
    const { unmount } = render(<PaperViewer paper={noSpec} />);
    expect(screen.queryByTestId("concept-diagram")).toBeNull();
    unmount();

    const badSection = {
      ...DEMO_PAPER,
      interactive_config: {
        ...base,
        model_spec: {
          ...base.model_spec!,
          diagrams: [{ ...base.model_spec!.diagrams[0], section_index: 99 }],
        },
      },
    };
    render(<PaperViewer paper={badSection} />);
    expect(screen.queryByTestId("concept-diagram")).toBeNull();
  });
});
