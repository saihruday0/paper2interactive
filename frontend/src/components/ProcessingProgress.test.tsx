import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PaperProgress } from "@/types/paper";
import ProcessingProgress from "./ProcessingProgress";

const progress = (over: Partial<PaperProgress> = {}): PaperProgress => ({
  paper_id: "p",
  status: "processing",
  error: null,
  sections: [
    { index: 0, section_name: "Abstract", page_number: 1, status: "done", error: null },
    { index: 1, section_name: "Methods", page_number: 2, status: "running", error: null },
    { index: 2, section_name: "Results", page_number: 4, status: "pending", error: null },
  ],
  ...over,
});

describe("ProcessingProgress", () => {
  it("shows each section's status and the done count", () => {
    render(<ProcessingProgress progress={progress()} onRetry={vi.fn()} />);
    expect(screen.getByText("Abstract")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("Processing")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 sections done/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
  });

  it("offers Retry only for failed sections and reports the index", () => {
    const onRetry = vi.fn();
    const p = progress({
      status: "failed",
      sections: [
        { index: 0, section_name: "Abstract", page_number: 1, status: "done", error: null },
        { index: 1, section_name: "Methods", page_number: 2, status: "failed", error: "RuntimeError: boom" },
      ],
    });
    render(<ProcessingProgress progress={p} onRetry={onRetry} />);

    expect(screen.getAllByRole("button", { name: /retry/i })).toHaveLength(1);
    expect(screen.getByText("RuntimeError: boom")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry Methods" }));
    expect(onRetry).toHaveBeenCalledWith(1);
  });

  it("disables Retry while a retry is in flight", () => {
    const p = progress({
      status: "failed",
      sections: [{ index: 0, section_name: "Abstract", page_number: 1, status: "failed", error: null }],
    });
    render(<ProcessingProgress progress={p} onRetry={vi.fn()} retrying />);
    expect(screen.getByRole("button", { name: /retry/i })).toBeDisabled();
  });
});
