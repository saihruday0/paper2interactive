import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import type { PaperProgress } from "@/types/paper";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "abc" }) }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/components/PaperViewer", () => ({
  default: () => <div>reader shown</div>,
}));
vi.mock("@/components/InteractiveDemo", () => ({ default: () => null }));
vi.mock("@/components/AskPanel", () => ({ default: () => null }));
vi.mock("@/components/Prerequisites", () => ({ default: () => null }));
vi.mock("@/components/LevelToggle", () => ({ default: () => null }));
vi.mock("@/components/SimilarPapers", () => ({ default: () => <div>similar papers</div> }));
vi.mock("@/components/UnderstandingSteps", () => ({
  PreQuizBanner: () => <div>pre quiz offer</div>,
  PostReadingSection: () => <div>post reading</div>,
}));

const getPaperStatus = vi.fn();
const getPaper = vi.fn();
const retrySection = vi.fn();
vi.mock("@/lib/api", () => ({
  getPaperStatus: (...a: unknown[]) => getPaperStatus(...a),
  getPaper: (...a: unknown[]) => getPaper(...a),
  retrySection: (...a: unknown[]) => retrySection(...a),
  getLevel: () => new Promise(() => {}),
}));

import PaperPage from "./page";

const prog = (
  status: PaperProgress["status"],
  sec: PaperProgress["sections"][number]["status"],
): PaperProgress => ({
  paper_id: "abc",
  status,
  error: null,
  sections: [{ index: 0, section_name: "Methods", page_number: 2, status: sec, error: null }],
});

beforeEach(() => {
  getPaperStatus.mockReset();
  getPaper.mockReset();
  retrySection.mockReset();
});

describe("reader page processing flow", () => {
  it("polls while processing, then shows the reader when complete", async () => {
    getPaperStatus
      .mockResolvedValueOnce(prog("processing", "running"))
      .mockResolvedValue(prog("complete", "done"));
    getPaper.mockResolvedValue(DEMO_PAPER);

    render(<PaperPage />);
    expect(await screen.findByText("Processing your paper")).toBeInTheDocument();

    // the page re-polls after ~1s
    expect(await screen.findByText("reader shown", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(getPaperStatus).toHaveBeenCalledTimes(2);
  });

  it("stops polling on a failed paper and retries the failed section", async () => {
    getPaperStatus
      .mockResolvedValueOnce(prog("failed", "failed"))
      .mockResolvedValue(prog("processing", "running"));
    retrySection.mockResolvedValue(prog("processing", "pending"));

    render(<PaperPage />);
    const btn = await screen.findByRole("button", { name: "Retry Methods" });
    expect(getPaperStatus).toHaveBeenCalledTimes(1);

    await new Promise((r) => setTimeout(r, 1500));
    expect(getPaperStatus).toHaveBeenCalledTimes(1); // no polling while failed

    fireEvent.click(btn);
    await waitFor(() => expect(retrySection).toHaveBeenCalledWith("abc", 0));
    await waitFor(() => expect(getPaperStatus).toHaveBeenCalledTimes(2));
  });

  it("shows an error when the paper does not exist", async () => {
    getPaperStatus.mockRejectedValue(new Error("Paper 'abc' not found."));
    render(<PaperPage />);
    expect(await screen.findByText("Paper 'abc' not found.")).toBeInTheDocument();
  });
});
