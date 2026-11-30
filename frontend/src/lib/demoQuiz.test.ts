import { beforeEach, describe, expect, it } from "vitest";

import { getAnalytics, getExplainPrompts, getQuiz, submitQuiz, explainBack } from "@/lib/api";
import { DEMO_PAPER, DEMO_PAPER_ID } from "@/lib/demoPaper";
import { DEMO_QUESTIONS, resetDemoUnderstanding } from "@/lib/demoQuiz";

beforeEach(() => resetDemoUnderstanding());

describe("demo quiz", () => {
  it("has disjoint pre/post halves covering every section, with verbatim quotes", () => {
    const pre = DEMO_QUESTIONS.filter((q) => q.phase === "pre");
    const post = DEMO_QUESTIONS.filter((q) => q.phase === "post");
    expect(pre).toHaveLength(post.length);
    expect(new Set(DEMO_QUESTIONS.map((q) => q.id)).size).toBe(DEMO_QUESTIONS.length);
    expect(new Set(pre.map((q) => q.section))).toEqual(new Set(DEMO_PAPER.sections.map((_, i) => i)));
    for (const q of DEMO_QUESTIONS) {
      expect(q.choices).toHaveLength(4);
      expect(q.correct).toBeGreaterThanOrEqual(0);
      expect(q.correct).toBeLessThan(4);
      expect(DEMO_PAPER.sections[q.section].grounded_text).toContain(q.quote);
    }
  });

  it("serves questions without answers and scores a submission", async () => {
    const quiz = await getQuiz(DEMO_PAPER_ID, "pre");
    expect(JSON.stringify(quiz)).not.toContain("correct");
    const answers = Object.fromEntries(
      DEMO_QUESTIONS.filter((q) => q.phase === "pre").map((q) => [q.id, q.correct]),
    );
    const out = await submitQuiz(DEMO_PAPER_ID, "pre", answers);
    expect(out.score).toBe(1);
    expect(out.results.every((r) => r.correct && r.source.verified)).toBe(true);
    const none = await submitQuiz(DEMO_PAPER_ID, "pre", {});
    expect(none.score).toBe(0);
  });

  it("grades explanations deterministically and feeds the dashboard", async () => {
    const prompts = await getExplainPrompts(DEMO_PAPER_ID);
    expect(prompts).toHaveLength(DEMO_PAPER.sections.length);
    const short = await explainBack(DEMO_PAPER_ID, "e2", "too short");
    expect(short.score).toBe(0);
    const text = DEMO_PAPER.sections[2].grounded_text;
    const good = await explainBack(DEMO_PAPER_ID, "e2", text);
    expect(good.score).toBeGreaterThanOrEqual(0.7);
    expect(await explainBack(DEMO_PAPER_ID, "e2", text)).toMatchObject({ score: good.score });

    const post = Object.fromEntries(
      DEMO_QUESTIONS.filter((q) => q.phase === "post").map((q) => [q.id, q.correct]),
    );
    await submitQuiz(DEMO_PAPER_ID, "post", post);
    const a = await getAnalytics(DEMO_PAPER_ID);
    expect(a.post_score).toBe(1);
    expect(a.pre_score).toBeNull();
    expect(a.post_attempts).toBe(1);
    expect(a.concepts.find((c) => c.concept === "Convergence Analysis")?.status).toBe("understood");
  });

  it("starts empty", async () => {
    const a = await getAnalytics(DEMO_PAPER_ID);
    expect(a.pre_score).toBeNull();
    expect(a.concepts.every((c) => c.status === "untested")).toBe(true);
  });
});
