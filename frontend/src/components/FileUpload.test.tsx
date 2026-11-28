import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PaperProgress } from "@/types/paper";

const PROGRESS: PaperProgress = {
  paper_id: "abc123",
  status: "processing",
  error: null,
  sections: [],
};

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const uploadPaper = vi.fn();
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  uploadPaper: (...a: unknown[]) => uploadPaper(...a),
}));

import { ApiError } from "@/lib/api";
import FileUpload from "./FileUpload";

const pdf = (name = "paper.pdf", type = "application/pdf", body = "%PDF-1.4 x") =>
  new File([body], name, { type });

const input = () =>
  screen.getByLabelText("Choose a research paper PDF") as HTMLInputElement;

beforeEach(() => {
  push.mockReset();
  uploadPaper.mockReset();
});

describe("FileUpload", () => {
  it("rejects non-PDF files without calling the API", async () => {
    render(<FileUpload />);
    fireEvent.change(input(), { target: { files: [pdf("notes.txt", "text/plain")] } });
    expect(await screen.findByText(/Only PDF files/)).toBeInTheDocument();
    expect(uploadPaper).not.toHaveBeenCalled();
  });

  it("rejects empty files", async () => {
    render(<FileUpload />);
    fireEvent.change(input(), { target: { files: [pdf("e.pdf", "application/pdf", "")] } });
    expect(await screen.findByText(/file is empty/i)).toBeInTheDocument();
    expect(uploadPaper).not.toHaveBeenCalled();
  });

  it("rejects files over 25 MB", async () => {
    render(<FileUpload />);
    const big = pdf();
    Object.defineProperty(big, "size", { value: 26 * 1024 * 1024 });
    fireEvent.change(input(), { target: { files: [big] } });
    expect(await screen.findByText(/too large/i)).toBeInTheDocument();
    expect(uploadPaper).not.toHaveBeenCalled();
  });

  it("uploads a valid PDF and calls the success callback with the progress", async () => {
    uploadPaper.mockResolvedValue(PROGRESS);
    const onUploadSuccess = vi.fn();
    render(<FileUpload onUploadSuccess={onUploadSuccess} />);

    fireEvent.change(input(), { target: { files: [pdf()] } });

    await waitFor(() => expect(onUploadSuccess).toHaveBeenCalledWith(PROGRESS));
    expect(uploadPaper).toHaveBeenCalledTimes(1);
  });

  it("shows the server's error message and returns to idle", async () => {
    uploadPaper.mockRejectedValue(new ApiError("No extractable text found.", 422));
    render(<FileUpload />);
    fireEvent.change(input(), { target: { files: [pdf()] } });
    expect(await screen.findByText("No extractable text found.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("redirects to the reader page when no callback is given", async () => {
    uploadPaper.mockResolvedValue(PROGRESS);
    render(<FileUpload />);
    fireEvent.change(input(), { target: { files: [pdf()] } });
    await waitFor(
      () => expect(push).toHaveBeenCalledWith(`/paper/${PROGRESS.paper_id}`),
      { timeout: 2000 },
    );
  });

  describe("multiple files", () => {
    const progress = (id: string): PaperProgress => ({ ...PROGRESS, paper_id: id });

    it("uploads each file independently and does not redirect", async () => {
      uploadPaper.mockImplementation(async (f: File) => progress(f.name));
      const onUploadSuccess = vi.fn();
      render(<FileUpload onUploadSuccess={onUploadSuccess} />);

      fireEvent.change(input(), { target: { files: [pdf("a.pdf"), pdf("b.pdf")] } });

      await waitFor(() => expect(onUploadSuccess).toHaveBeenCalledTimes(2));
      expect(uploadPaper).toHaveBeenCalledTimes(2);
      expect(await screen.findByText("Uploads finished")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View library" })).toHaveAttribute(
        "href",
        "/library",
      );
      expect(push).not.toHaveBeenCalled();
    });

    it("one failure does not block the others and shows its own error", async () => {
      uploadPaper.mockImplementation(async (f: File) => {
        if (f.name === "bad.pdf") throw new ApiError("This PDF has 2 pages; at least 5 are required.", 422);
        return progress(f.name);
      });
      render(<FileUpload />);

      fireEvent.change(input(), {
        target: { files: [pdf("good1.pdf"), pdf("bad.pdf"), pdf("good2.pdf")] },
      });

      expect(await screen.findByText("Uploads finished")).toBeInTheDocument();
      expect(uploadPaper).toHaveBeenCalledTimes(3);
      expect(screen.getByText("1 failed", { exact: false })).toBeInTheDocument();
      expect(screen.getByText(/at least 5 are required/)).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: "Open" })).toHaveLength(2);
    });

    it("rejects invalid files in a batch without calling the API for them", async () => {
      uploadPaper.mockImplementation(async (f: File) => progress(f.name));
      render(<FileUpload />);

      fireEvent.change(input(), {
        target: { files: [pdf("ok.pdf"), pdf("notes.txt", "text/plain")] },
      });

      expect(await screen.findByText(/Only PDF files/)).toBeInTheDocument();
      await waitFor(() => expect(uploadPaper).toHaveBeenCalledTimes(1));
      expect(uploadPaper.mock.calls[0][0].name).toBe("ok.pdf");
    });

    it("runs at most 3 uploads at once", async () => {
      let active = 0;
      let peak = 0;
      uploadPaper.mockImplementation(async (f: File) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 10));
        active -= 1;
        return progress(f.name);
      });
      render(<FileUpload />);

      const files = Array.from({ length: 6 }, (_, i) => pdf(`p${i}.pdf`));
      fireEvent.change(input(), { target: { files } });

      expect(await screen.findByText("Uploads finished")).toBeInTheDocument();
      expect(uploadPaper).toHaveBeenCalledTimes(6);
      expect(peak).toBe(3);
    });

    it("Upload more resets to the drop zone", async () => {
      uploadPaper.mockImplementation(async (f: File) => progress(f.name));
      render(<FileUpload />);
      fireEvent.change(input(), { target: { files: [pdf("a.pdf"), pdf("b.pdf")] } });

      fireEvent.click(await screen.findByRole("button", { name: "Upload more" }));
      expect(screen.getByText("Import or drop your paper PDF", { selector: "h2" })).toBeInTheDocument();
    });

    it("keeps the finished batch's links enabled (not under an aria-disabled zone)", async () => {
      uploadPaper.mockImplementation(async (f: File) => progress(f.name));
      render(<FileUpload />);
      fireEvent.change(input(), { target: { files: [pdf("a.pdf"), pdf("b.pdf")] } });

      const link = await screen.findByRole("link", { name: "View library" });
      expect(link.closest("[aria-disabled='true']")).toBeNull();
    });

    it("lets the input accept several files", () => {
      render(<FileUpload />);
      expect(input()).toHaveAttribute("multiple");
    });
  });
});
