import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PaperSummary } from "@/types/paper";

const listPapers = vi.fn();
const deletePaper = vi.fn();
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  listPapers: (...a: unknown[]) => listPapers(...a),
  deletePaper: (...a: unknown[]) => deletePaper(...a),
}));

import { ApiError } from "@/lib/api";
import PaperLibrary from "./PaperLibrary";

const paper = (over: Partial<PaperSummary> = {}): PaperSummary => ({
  paper_id: "a1",
  title: "Gradient Descent Paper",
  authors: ["Ada Lovelace", "Alan Turing"],
  page_count: 7,
  status: "complete",
  created_at: 1_700_000_000,
  sections_done: 5,
  sections_total: 5,
  ...over,
});

beforeEach(() => {
  listPapers.mockReset();
  deletePaper.mockReset();
});

describe("PaperLibrary", () => {
  it("shows an empty state", async () => {
    listPapers.mockResolvedValue([]);
    render(<PaperLibrary />);
    expect(await screen.findByText(/No papers yet/)).toBeInTheDocument();
  });

  it("renders a row per paper with a link to the reader", async () => {
    listPapers.mockResolvedValue([paper(), paper({ paper_id: "b2", title: "Second" })]);
    render(<PaperLibrary />);

    const rows = await screen.findAllByTestId("library-row");
    expect(rows).toHaveLength(2);
    const link = within(rows[0]).getByRole("link", { name: "Gradient Descent Paper" });
    expect(link).toHaveAttribute("href", "/paper/a1");
    expect(within(rows[0]).getByText(/Ada Lovelace, Alan Turing/)).toBeInTheDocument();
    expect(within(rows[0]).getByText(/7 pages/)).toBeInTheDocument();
    expect(within(rows[0]).getByText("Ready")).toBeInTheDocument();
  });

  it("shows progress for a paper that is still processing", async () => {
    listPapers.mockResolvedValue([
      paper({ status: "processing", sections_done: 2, sections_total: 5 }),
    ]);
    render(<PaperLibrary />);
    expect(await screen.findByText("Processing 2/5")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View progress" })).toHaveAttribute(
      "href",
      "/paper/a1",
    );
  });

  it("shows an error when the list cannot be loaded", async () => {
    listPapers.mockRejectedValue(new ApiError("Unable to reach the server."));
    render(<PaperLibrary />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to reach the server.");
  });

  it("asks for confirmation before deleting, and Cancel does nothing", async () => {
    listPapers.mockResolvedValue([paper()]);
    render(<PaperLibrary />);

    fireEvent.click(await screen.findByRole("button", { name: /Delete Gradient Descent Paper/ }));
    const dialog = screen.getByRole("dialog");
    expect(deletePaper).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deletePaper).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("library-row")).toHaveLength(1);
  });

  it("deletes after confirmation and removes the row", async () => {
    listPapers.mockResolvedValue([paper(), paper({ paper_id: "b2", title: "Second" })]);
    deletePaper.mockResolvedValue(undefined);
    render(<PaperLibrary />);

    fireEvent.click(await screen.findByRole("button", { name: /Delete Gradient Descent Paper/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.getAllByTestId("library-row")).toHaveLength(1));
    expect(deletePaper).toHaveBeenCalledWith("a1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Second")).toBeInTheDocument();
  });

  it("keeps the row and shows the error when delete fails", async () => {
    listPapers.mockResolvedValue([paper()]);
    deletePaper.mockRejectedValue(new ApiError("Paper 'a1' not found.", 404));
    render(<PaperLibrary />);

    fireEvent.click(await screen.findByRole("button", { name: /Delete Gradient Descent Paper/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(
      "not found",
    );
    expect(screen.getAllByTestId("library-row")).toHaveLength(1);
  });

  describe("compare selection", () => {
    const three = () => [
      paper({ paper_id: "a1", title: "Alpha" }),
      paper({ paper_id: "b2", title: "Beta" }),
      paper({ paper_id: "c3", title: "Gamma", status: "processing", sections_done: 1 }),
    ];

    it("needs two selected papers and links to the comparison page", async () => {
      listPapers.mockResolvedValue(three());
      render(<PaperLibrary />);
      await screen.findAllByTestId("library-row");

      expect(screen.getByRole("link", { name: "Compare (0)" })).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(screen.getByLabelText("Select Alpha for comparison"));
      expect(screen.getByRole("link", { name: "Compare (1)" })).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(screen.getByLabelText("Select Beta for comparison"));
      const go = screen.getByRole("link", { name: "Compare (2)" });
      expect(go).toHaveAttribute("href", "/compare?ids=a1,b2");
      expect(go).not.toHaveAttribute("aria-disabled");
    });

    it("does not allow selecting a paper that is still processing", async () => {
      listPapers.mockResolvedValue(three());
      render(<PaperLibrary />);
      await screen.findAllByTestId("library-row");
      expect(screen.getByLabelText("Select Gamma for comparison")).toBeDisabled();
    });

    it("caps the selection at four papers", async () => {
      listPapers.mockResolvedValue(
        ["a", "b", "c", "d", "e"].map((x) => paper({ paper_id: x, title: `P-${x}` })),
      );
      render(<PaperLibrary />);
      await screen.findAllByTestId("library-row");
      for (const x of ["a", "b", "c", "d"]) fireEvent.click(screen.getByLabelText(`Select P-${x} for comparison`));
      expect(screen.getByLabelText("Select P-e for comparison")).toBeDisabled();
      expect(screen.getByRole("link", { name: "Compare (4)" })).toBeInTheDocument();
    });
  });
});
