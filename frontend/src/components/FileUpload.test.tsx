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
});
