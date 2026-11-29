import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalyticsOut, QuizAttemptOut, QuizOut } from "@/types/paper";

const getQuiz = vi.fn();
const submitQuiz = vi.fn();
const getExplainPrompts = vi.fn();
const explainBack = vi.fn();
vi.mock("@/lib/api", () => ({
  getQuiz: (...a: unknown[]) => getQuiz(...a),
  submitQuiz: (...a: unknown[]) => submitQuiz(...a),
  getExplainPrompts: (...a: unknown[]) => getExplainPrompts(...a),
  explainBack: (...a: unknown[]) => explainBack(...a),
}));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import ExplainItBack from "./ExplainItBack";
import QuizPanel from "./QuizPanel";
import UnderstandingDashboard from "./UnderstandingDashboard";
import { PreQuizBanner } from "./UnderstandingSteps";

const src = {
  page_number: 3,
  quote: "Gradient descent updates parameters.",
  section_index: 1,
  verified: true,
};

const quiz: QuizOut = {
  paper_id: "p",
  phase: "pre",
  source: "mock",
  questions: [
    {
      id: "q1",
      concept: "Methods",
      prompt: "Fill in the blank: _____ descent",
      choices: ["a", "b", "c", "d"],
      source_page: 3,
    },
  ],
};
const attempt: QuizAttemptOut = {
  attempt_id: 1,
  paper_id: "p",
  phase: "pre",
  score: 1,
  correct: 1,
  total: 1,
  results: [
    {
      question_id: "q1",
      concept: "Methods",
      prompt: "Fill in the blank: _____ descent",
      chosen_index: 1,
      correct_index: 1,
      correct: true,
      source: src,
    },
  ],
};

beforeEach(() => {
  [getQuiz, submitQuiz, getExplainPrompts, explainBack].forEach((m) => m.mockReset());
});

describe("QuizPanel", () => {
  it("loads questions, submits the chosen answers and shows score with sources", async () => {
    getQuiz.mockResolvedValue(quiz);
    submitQuiz.mockResolvedValue(attempt);
    const onSubmitted = vi.fn();
    render(<QuizPanel paperId="p" phase="pre" onSubmitted={onSubmitted} />);

    await screen.findAllByText(/Fill in the blank/);
    expect(getQuiz).toHaveBeenCalledWith("p", "pre");
    fireEvent.click(screen.getByLabelText("b"));
    fireEvent.click(screen.getByRole("button", { name: "Submit answers" }));

    await waitFor(() => expect(submitQuiz).toHaveBeenCalledWith("p", "pre", { q1: 1 }));
    expect(await screen.findByText(/Score: 1 \/ 1 \(100%\)/)).toBeInTheDocument();
    expect(screen.getByText(src.quote)).toBeInTheDocument();
    expect(screen.getByText(/p\. 3/)).toBeInTheDocument();
    expect(onSubmitted).toHaveBeenCalledWith(attempt);
  });

  it("shows an error when the quiz cannot load", async () => {
    getQuiz.mockRejectedValue(new Error("Paper is processing; wait until it is complete."));
    render(<QuizPanel paperId="p" phase="post" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/wait until it is complete/);
  });
});

describe("PreQuizBanner", () => {
  it("can be skipped without loading the quiz", () => {
    render(<PreQuizBanner paperId="p" />);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.queryByRole("button", { name: "Take pre-reading quiz" })).toBeNull();
    expect(getQuiz).not.toHaveBeenCalled();
  });

  it("opens the quiz on request", async () => {
    getQuiz.mockResolvedValue(quiz);
    render(<PreQuizBanner paperId="p" />);
    fireEvent.click(screen.getByRole("button", { name: "Take pre-reading quiz" }));
    await screen.findAllByText(/Fill in the blank/);
  });
});

describe("ExplainItBack", () => {
  it("submits free text and shows grade, feedback and cited evidence", async () => {
    getExplainPrompts.mockResolvedValue([
      { id: "e1", concept: "Methods", prompt: "Explain Methods", source: src },
    ]);
    explainBack.mockResolvedValue({
      attempt_id: 1,
      prompt_id: "e1",
      concept: "Methods",
      score: 0.5,
      feedback: "Partly there. Try to address: gradient.",
      evidence: src,
      graded_by: "mock",
    });
    render(<ExplainItBack paperId="p" />);

    const box = await screen.findByLabelText("Explain Methods");
    const button = screen.getByRole("button", { name: "Grade my explanation" });
    expect(button).toBeDisabled();
    fireEvent.change(box, { target: { value: "It moves downhill step by step" } });
    fireEvent.click(button);

    await waitFor(() =>
      expect(explainBack).toHaveBeenCalledWith("p", "e1", "It moves downhill step by step"),
    );
    expect(await screen.findByText("Score: 50%")).toBeInTheDocument();
    expect(screen.getByText(/Partly there/)).toBeInTheDocument();
    expect(screen.getByText(src.quote)).toBeInTheDocument();
  });
});

describe("UnderstandingDashboard", () => {
  const analytics = (over: Partial<AnalyticsOut> = {}): AnalyticsOut => ({
    paper_id: "p",
    pre_score: 0.2,
    post_score: 0.8,
    pre_attempts: 1,
    post_attempts: 2,
    explain_attempts: 1,
    concepts: [
      { concept: "Methods", pre_score: 0, post_score: 1, explain_score: 0.6, status: "understood" },
      { concept: "Results", pre_score: 0.5, post_score: 0.5, explain_score: null, status: "weak" },
      { concept: "Intro", pre_score: null, post_score: null, explain_score: null, status: "untested" },
    ],
    ...over,
  });

  it("renders pre vs post and per-concept status from stored results", () => {
    render(<UnderstandingDashboard analytics={analytics()} />);
    expect(screen.getByRole("img", { name: "Pre score 20%" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Post score 80%" })).toBeInTheDocument();
    expect(screen.getByTestId("change")).toHaveTextContent("+60 percentage points");
    const rows = screen.getAllByRole("row");
    expect(rows[1]).toHaveTextContent(/Methods.*Understood/);
    expect(rows[2]).toHaveTextContent(/Results.*Weak/);
    expect(rows[3]).toHaveTextContent(/Intro.*Untested/);
  });

  it("asks for both quizzes when scores are missing", () => {
    render(<UnderstandingDashboard analytics={analytics({ pre_score: null, post_score: null })} />);
    expect(screen.getByTestId("change")).toHaveTextContent(/Take both quizzes/);
    expect(screen.getByRole("img", { name: "Pre score —" })).toBeInTheDocument();
  });
});
