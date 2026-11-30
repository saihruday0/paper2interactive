import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import PaperViewer from "./PaperViewer";

// The demo diagram adds its own source chips; chip-counting tests use a paper without it.
const NO_VISUALS = { ...DEMO_PAPER, visuals: [] };

describe("PaperViewer", () => {
  it("renders title, authors, abstract and every section", () => {
    render(<PaperViewer paper={DEMO_PAPER} />);
    expect(
      screen.getByRole("heading", { level: 1, name: DEMO_PAPER.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(/A\. Researcher/)).toBeInTheDocument();
    expect(screen.getByText(/We study how the learning rate/)).toBeInTheDocument();
    for (const s of DEMO_PAPER.sections) {
      expect(screen.getAllByText(s.section_name).length).toBeGreaterThan(0);
    }
  });

  it("shows a page citation badge per section", () => {
    render(<PaperViewer paper={DEMO_PAPER} />);
    const first = DEMO_PAPER.sections[0];
    expect(
      screen.getAllByRole("button", { name: `Page ${first.page_number}` }).length,
    ).toBeGreaterThan(0);
  });

  it("reveals verbatim evidence on click and closes on Escape", () => {
    render(<PaperViewer paper={DEMO_PAPER} />);
    const first = DEMO_PAPER.sections[0];
    const badge = screen.getAllByRole("button", {
      name: `Page ${first.page_number}`,
    })[0];

    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(badge);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(first.grounded_text);
    expect(badge).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("links to the PDF page when sourceUrl is given", () => {
    render(<PaperViewer paper={DEMO_PAPER} sourceUrl="/files/p.pdf" />);
    const first = DEMO_PAPER.sections[0];
    fireEvent.click(
      screen.getAllByRole("button", { name: `Page ${first.page_number}` })[0],
    );
    expect(screen.getByRole("link", { name: /open in pdf/i })).toHaveAttribute(
      "href",
      `/files/p.pdf#page=${first.page_number}`,
    );
  });

  it("mounts children inside the simulation section", () => {
    render(
      <PaperViewer paper={DEMO_PAPER}>
        <div>sim-child</div>
      </PaperViewer>,
    );
    expect(screen.getByText("sim-child").closest("#interactive-simulation")).not.toBeNull();
  });

  describe("source traceability", () => {
    it("highlights the exact source sentence in the section when a source chip is clicked", () => {
      render(<PaperViewer paper={NO_VISUALS} />);
      expect(screen.queryByTestId("source-text")).toBeNull();

      const section = document.getElementById("section-2")!;
      const chip = within(section).getByRole("button", { name: "Locate source (p. 4)" });
      fireEvent.click(chip);

      const panel = screen.getByTestId("source-text");
      expect(panel).toHaveTextContent("Source text · page 4");
      const mark = panel.querySelector("mark");
      expect(mark).toHaveTextContent("Convergence therefore requires 0 < α < 2/λ_max");
      // The panel sits inside the cited section, and the chip reports its state.
      expect(panel.closest("#section-2")).not.toBeNull();
      expect(chip).toHaveAttribute("aria-pressed", "true");
    });

    it("moves the highlight when another source is picked and clears on request", () => {
      render(<PaperViewer paper={NO_VISUALS} />);
      fireEvent.click(
        within(document.getElementById("section-2")!).getByRole("button", {
          name: "Locate source (p. 4)",
        }),
      );
      fireEvent.click(
        within(document.getElementById("section-1")!).getByRole("button", {
          name: "Locate source (p. 2)",
        }),
      );

      expect(screen.getAllByTestId("source-text")).toHaveLength(1);
      expect(screen.getByTestId("source-text").closest("#section-1")).not.toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Clear highlight" }));
      expect(screen.queryByTestId("source-text")).toBeNull();
    });

    it("links methodology claims to their sources", () => {
      render(<PaperViewer paper={DEMO_PAPER} />);
      // The equation's chip is the first p. 4 chip on the page (methodology precedes
      // the sections); its source sentence lives in the Convergence Analysis section.
      fireEvent.click(screen.getAllByRole("button", { name: "Locate source (p. 4)" })[0]);
      expect(screen.getByTestId("source-text").closest("#section-2")).not.toBeNull();
      expect(screen.getByTestId("source-text").querySelector("mark")).toHaveTextContent(
        /error contracts by a factor/,
      );
    });

    it("shows an unverified source as a flagged label that cannot be clicked", () => {
      render(<PaperViewer paper={DEMO_PAPER} />);
      const flagged = screen.getByText("Unverified source");
      expect(flagged.tagName).toBe("SPAN");
      fireEvent.click(flagged);
      expect(screen.queryByTestId("source-text")).toBeNull();
    });

    it("renders papers without any sources (older data) without chips", () => {
      const bare = {
        ...DEMO_PAPER,
        visuals: [],
        sections: DEMO_PAPER.sections.map((s) => ({ ...s, source: undefined })),
        methodology: {
          ...DEMO_PAPER.methodology,
          problem_source: undefined,
          equation_source: undefined,
          assumption_sources: undefined,
        },
        interactive_config: {
          ...DEMO_PAPER.interactive_config,
          parameters: DEMO_PAPER.interactive_config.parameters.map((p) => ({
            ...p,
            source: undefined,
          })),
        },
      };
      render(<PaperViewer paper={bare} />);
      expect(screen.queryByRole("button", { name: /Locate source/ })).toBeNull();
      expect(screen.queryByText("Unverified source")).toBeNull();
    });

    it("has demo sources whose quotes really occur in the cited section text", () => {
      for (const s of DEMO_PAPER.sections) {
        const src = s.source!;
        expect(src.page_number).toBe(s.page_number);
        expect(s.grounded_text.replace(/\s+/g, " ")).toContain(src.quote);
      }
    });
  });
});
