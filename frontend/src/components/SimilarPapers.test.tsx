import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SimilarPapersOut } from "@/types/paper";

const getSimilarPapers = vi.fn();
vi.mock("@/lib/api", () => ({
  getSimilarPapers: (...a: unknown[]) => getSimilarPapers(...a),
}));

import SimilarPapers from "./SimilarPapers";

const out = (over: Partial<SimilarPapersOut> = {}): SimilarPapersOut => ({
  paper_id: "p",
  status: "ok",
  message: "",
  papers: [],
  ...over,
});

beforeEach(() => {
  getSimilarPapers.mockReset();
});

describe("SimilarPapers", () => {
  it("lists title, authors and year with safe external links", async () => {
    getSimilarPapers.mockResolvedValue(
      out({
        papers: [
          { title: "Adaptive Step Sizes", authors: ["Ada", "Bo"], year: 2021, url: "https://www.semanticscholar.org/paper/r1" },
          { title: "No Meta", authors: [], year: null, url: "https://www.semanticscholar.org/paper/r2" },
        ],
      }),
    );
    render(<SimilarPapers paperId="p" />);

    const link = await screen.findByRole("link", { name: "Adaptive Step Sizes" });
    expect(getSimilarPapers).toHaveBeenCalledWith("p");
    expect(link).toHaveAttribute("href", "https://www.semanticscholar.org/paper/r1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("Ada, Bo · 2021")).toBeInTheDocument();
    expect(screen.getByText("Unknown authors")).toBeInTheDocument();
  });

  it("shows a skeleton while loading", () => {
    getSimilarPapers.mockReturnValue(new Promise(() => {}));
    render(<SimilarPapers paperId="p" />);
    expect(screen.getByRole("status", { name: "Loading similar papers" })).toBeInTheDocument();
  });

  it("shows the server's message when the paper is unmatched", async () => {
    getSimilarPapers.mockResolvedValue(
      out({ status: "unmatched", message: "This paper could not be matched to Semantic Scholar." }),
    );
    render(<SimilarPapers paperId="p" />);
    expect(await screen.findByText(/could not be matched/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows the message when the lookup is unavailable", async () => {
    getSimilarPapers.mockResolvedValue(
      out({ status: "unavailable", message: "Similar papers are unavailable right now. Try again later." }),
    );
    render(<SimilarPapers paperId="p" />);
    expect(await screen.findByText(/unavailable right now/)).toBeInTheDocument();
  });

  it("degrades to a short message when the request itself fails", async () => {
    getSimilarPapers.mockRejectedValue(new Error("Unable to reach the server."));
    render(<SimilarPapers paperId="p" />);
    expect(await screen.findByText(/unavailable right now/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull(); // optional section: no error banner
  });

  it("says so when there are no suggestions", async () => {
    getSimilarPapers.mockResolvedValue(out());
    render(<SimilarPapers paperId="p" />);
    expect(await screen.findByText("No similar papers found.")).toBeInTheDocument();
  });
});
