import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import PaperViewer from "./PaperViewer";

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
});
