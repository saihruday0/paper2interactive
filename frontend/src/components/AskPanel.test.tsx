import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const askPaper = vi.fn();
// A plain indirection so one test can reject without vitest's call tracking.
let impl: (...a: unknown[]) => Promise<unknown> = (...a) => askPaper(...a);
vi.mock("@/lib/api", () => ({ askPaper: (...a: unknown[]) => impl(...a) }));

import AskPanel from "./AskPanel";

const ask = (q: string) => {
  fireEvent.change(screen.getByLabelText("Your question"), { target: { value: q } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
};

beforeEach(() => {
  askPaper.mockReset();
  impl = (...a) => askPaper(...a);
});

describe("AskPanel", () => {
  it("shows a loading state, then the answer with its citation", async () => {
    let resolve!: (v: unknown) => void;
    askPaper.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AskPanel paperId="p" />);
    ask("What is the method?");
    expect(await screen.findByRole("button", { name: "Asking…" })).toBeDisabled();
    resolve({
      answer: "It uses gradient descent.",
      answered: true,
      source: "mock",
      citations: [{ page_number: 3, quote: "q", section_index: 1, verified: true }],
    });
    expect(await screen.findByText("It uses gradient descent.")).toBeTruthy();
    expect(screen.getByText("Source · p. 3")).toBeTruthy();
  });

  it("shows the refusal and sends only answered turns as history", async () => {
    askPaper.mockResolvedValueOnce({ answer: "A1", answered: true, source: "mock", citations: [] });
    askPaper.mockResolvedValueOnce({
      answer: "Not in the paper.",
      answered: false,
      source: "mock",
      citations: [],
    });
    askPaper.mockResolvedValueOnce({ answer: "A3", answered: true, source: "mock", citations: [] });
    render(<AskPanel paperId="p" />);
    ask("first question");
    await screen.findByText("A1");
    ask("second question");
    await screen.findByText("Not in the paper.");
    ask("third question");
    await screen.findByText("A3");
    expect(askPaper).toHaveBeenLastCalledWith("p", "third question", [
      { question: "first question", answer: "A1" },
    ]);
  });

  it("shows errors inline", async () => {
    impl = () => Promise.reject(new Error("Paper is not complete yet."));
    render(<AskPanel paperId="p" />);
    ask("anything here");
    expect(await screen.findByRole("alert")).toHaveTextContent("Paper is not complete yet.");
  });
});
