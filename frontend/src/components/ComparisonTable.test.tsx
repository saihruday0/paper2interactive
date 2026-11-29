import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ComparisonPaper, Facet } from "@/types/paper";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import ComparisonTable from "./ComparisonTable";

const facet = (text: string, page = 2, verified = true): Facet => ({
  statement: text,
  source: { page_number: page, quote: `quote: ${text}`, section_index: 0, verified },
});

const paper = (id: string, over: Partial<ComparisonPaper["facets"]> = {}): ComparisonPaper => ({
  paper_id: id,
  title: `Paper ${id}`,
  authors: [`Author ${id}`],
  source: "mock",
  facets: {
    problem: facet(`problem ${id}`),
    method: facet(`method ${id}`, 3),
    results: facet(`results ${id}`, 6),
    limitations: facet(`limits ${id}`, 7),
    ...over,
  },
});

describe("ComparisonTable", () => {
  it("aligns four facet rows across two papers with source chips", () => {
    render(<ComparisonTable papers={[paper("a"), paper("b")]} />);
    expect(screen.getAllByRole("columnheader")).toHaveLength(3); // label + 2 papers
    expect(screen.getByRole("link", { name: "Paper a" })).toHaveAttribute("href", "/paper/a");
    for (const label of ["Problem", "Method", "Results", "Limitations"]) {
      expect(screen.getByRole("rowheader", { name: label })).toBeInTheDocument();
    }
    const results = screen.getAllByTestId("cell-results");
    expect(results).toHaveLength(2);
    expect(within(results[0]).getByText("results a")).toBeInTheDocument();
    expect(within(results[1]).getByText("results b")).toBeInTheDocument();
    expect(within(results[0]).getByText(/p\. 6/)).toBeInTheDocument();
  });

  it("handles three papers", () => {
    render(<ComparisonTable papers={[paper("a"), paper("b"), paper("c")]} />);
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
    expect(screen.getAllByTestId("cell-method")).toHaveLength(3);
    expect(screen.getByText("limits c")).toBeInTheDocument();
  });

  it("shows missing facets explicitly instead of inventing them", () => {
    render(<ComparisonTable papers={[paper("a", { limitations: null }), paper("b")]} />);
    const cells = screen.getAllByTestId("cell-limitations");
    expect(within(cells[0]).getByText("Not stated in paper")).toBeInTheDocument();
    expect(within(cells[1]).queryByText("Not stated in paper")).toBeNull();
    expect(within(cells[0]).queryByText(/Source/)).toBeNull();
  });

  it("reveals the source quote on demand and flags unverified sources", () => {
    render(
      <ComparisonTable
        papers={[paper("a", { results: facet("shaky", 4, false) }), paper("b")]}
      />,
    );
    const cell = screen.getAllByTestId("cell-problem")[0];
    expect(within(cell).queryByText("quote: problem a")).toBeNull();
    fireEvent.click(within(cell).getByRole("button", { name: "Show quote" }));
    expect(within(cell).getByText("quote: problem a")).toBeInTheDocument();
    expect(within(screen.getAllByTestId("cell-results")[0]).getByText("Unverified source")).toBeInTheDocument();
  });
});
