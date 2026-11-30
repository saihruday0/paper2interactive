import { DEMO_PAPER, DEMO_PAPER_ID } from "@/lib/demoPaper";
import type {
  AnalyticsOut,
  ConceptAnalytics,
  ExplainGrade,
  ExplainPrompt,
  QuizAttemptOut,
  QuizOut,
  QuizPhase,
  QuizQuestion,
  SourceRef,
} from "@/types/paper";

/**
 * Quiz, explain-it-back and analytics for the bundled demo paper, computed in the
 * browser so `/paper/demo-gradient-descent/understanding` works with no backend.
 * Every question's quote is a verbatim sentence of the demo section it tests
 * (a test enforces it). Attempts live in sessionStorage for the tab.
 */

const UNDERSTOOD = 0.7;
const STORE_KEY = "p2i-demo-understanding";

interface DemoQuestion {
  id: string;
  section: number; // concept = that section's name
  phase: QuizPhase;
  prompt: string;
  choices: string[];
  correct: number;
  quote: string;
}

export const DEMO_QUESTIONS: DemoQuestion[] = [
  { id: "q0", section: 0, phase: "pre", correct: 1,
    prompt: "According to the introduction, what chiefly governs gradient descent's behavior?",
    choices: ["The batch size", "The learning rate α", "The number of features", "The random seed"],
    quote: "Its behavior is governed chiefly by the learning rate α: too small and progress stalls, too large and the iterates diverge." },
  { id: "q1", section: 0, phase: "post", correct: 2,
    prompt: "What happens if the learning rate is too large?",
    choices: ["Progress stalls", "The loss becomes zero", "The iterates diverge", "The gradient vanishes"],
    quote: "Its behavior is governed chiefly by the learning rate α: too small and progress stalls, too large and the iterates diverge." },
  { id: "q2", section: 1, phase: "pre", correct: 0,
    prompt: "Which objective do the authors minimize?",
    choices: ["Least-squares loss L(w) = (1/2n)‖Xw − y‖²", "Cross-entropy", "Hinge loss", "An L1 penalty"],
    quote: "Given data (X, y), we minimize L(w) = (1/2n)‖Xw − y‖²." },
  { id: "q3", section: 1, phase: "post", correct: 3,
    prompt: "What is true of the Hessian H = (1/n)XᵀX?",
    choices: ["It changes every step", "It depends on α", "It is always zero", "It is constant"],
    quote: "and the Hessian H = (1/n)XᵀX is constant." },
  { id: "q4", section: 2, phase: "pre", correct: 1,
    prompt: "Which range of α guarantees convergence?",
    choices: ["α > 2/λ_max", "0 < α < 2/λ_max", "α = 1 always", "α < 0"],
    quote: "Convergence therefore requires 0 < α < 2/λ_max" },
  { id: "q5", section: 2, phase: "post", correct: 2,
    prompt: "What is the optimal step size?",
    choices: ["α* = 1/λ_max", "α* = λ_min", "α* = 2/(λ_min + λ_max)", "α* = 2λ_max"],
    quote: "the optimal step is α* = 2/(λ_min + λ_max)." },
  { id: "q6", section: 3, phase: "pre", correct: 3,
    prompt: "What happens to the loss above the stability threshold?",
    choices: ["It decreases monotonically", "It oscillates around zero", "It stays constant", "It grows geometrically"],
    quote: "above it, loss grows geometrically." },
  { id: "q7", section: 3, phase: "post", correct: 1,
    prompt: "What kind of noise is injected into the gradient?",
    choices: ["Uniform noise", "Zero-mean Gaussian noise", "Salt-and-pepper noise", "No noise"],
    quote: "inject zero-mean Gaussian noise into the gradient." },
];

const concept = (section: number) => DEMO_PAPER.sections[section].section_name;

function ref(q: DemoQuestion): SourceRef {
  return {
    page_number: DEMO_PAPER.sections[q.section].page_number,
    quote: q.quote,
    section_index: q.section,
    verified: true,
  };
}

export function isDemo(paperId: string): boolean {
  return paperId === DEMO_PAPER_ID;
}

export function demoQuiz(phase: QuizPhase): QuizOut {
  const questions: QuizQuestion[] = DEMO_QUESTIONS.filter((q) => q.phase === phase).map((q) => ({
    id: q.id,
    concept: concept(q.section),
    prompt: q.prompt,
    choices: q.choices,
    source_page: DEMO_PAPER.sections[q.section].page_number,
  }));
  return { paper_id: DEMO_PAPER_ID, phase, source: "mock", questions };
}

/* ------------------------------ attempt storage ------------------------------ */

interface Store {
  attempts: { phase: QuizPhase; score: number; byConcept: Record<string, boolean[]> }[];
  grades: { promptId: string; concept: string; score: number }[];
}

function load(): Store {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    // fall through to an empty store
  }
  return { attempts: [], grades: [] };
}

function save(s: Store) {
  try {
    window.sessionStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    // storage unavailable: results last only for this call
  }
}

export function resetDemoUnderstanding() {
  save({ attempts: [], grades: [] });
}

export function demoSubmit(phase: QuizPhase, answers: Record<string, number>): QuizAttemptOut {
  const mine = DEMO_QUESTIONS.filter((q) => q.phase === phase);
  const results = mine.map((q) => {
    const chosen = Number.isInteger(answers[q.id]) ? answers[q.id] : null;
    return {
      question_id: q.id,
      concept: concept(q.section),
      prompt: q.prompt,
      chosen_index: chosen,
      correct_index: q.correct,
      correct: chosen === q.correct,
      source: ref(q),
    };
  });
  const correct = results.filter((r) => r.correct).length;
  const score = correct / results.length;
  const byConcept: Record<string, boolean[]> = {};
  for (const r of results) (byConcept[r.concept] ??= []).push(r.correct);
  const store = load();
  store.attempts.push({ phase, score, byConcept });
  save(store);
  return {
    attempt_id: store.attempts.length,
    paper_id: DEMO_PAPER_ID,
    phase,
    score,
    correct,
    total: results.length,
    results,
  };
}

/* ------------------------------ explain it back ------------------------------ */

export function demoExplainPrompts(): ExplainPrompt[] {
  return DEMO_PAPER.sections.map((s, i) => ({
    id: `e${i}`,
    concept: s.section_name,
    prompt: `In your own words, explain the "${s.section_name}" section.`,
    source: {
      page_number: s.page_number,
      quote: s.source?.quote ?? s.grounded_text,
      section_index: i,
      verified: true,
    },
  }));
}

const STOP = new Set(["that", "this", "with", "from", "each", "along", "above", "below", "which", "their", "therefore"]);
const words = (t: string) => (t.toLowerCase().match(/[a-zα-ω]{4,}/g) ?? []).filter((w) => !STOP.has(w));

/** Deterministic keyword-coverage grader (same idea as the backend mock). */
export function demoExplain(promptId: string, text: string): ExplainGrade {
  const idx = Number(promptId.replace(/^e/, ""));
  const section = DEMO_PAPER.sections[idx];
  if (!section) throw new Error("Unknown explain prompt.");
  const name = section.section_name;
  const store = load();
  const attemptId = store.grades.length + 1;
  const finish = (score: number, feedback: string): ExplainGrade => {
    store.grades.push({ promptId, concept: name, score });
    save(store);
    return {
      attempt_id: attemptId,
      prompt_id: promptId,
      concept: name,
      score,
      feedback,
      evidence: { page_number: section.page_number, quote: section.source?.quote ?? "", section_index: idx, verified: true },
      graded_by: "mock",
    };
  };
  if (text.trim().split(/\s+/).length < 5) {
    return finish(0, "Your explanation is too short to grade; write a few full sentences.");
  }
  const counts = new Map<string, number>();
  for (const w of words(section.grounded_text)) counts.set(w, (counts.get(w) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 12).map(([w]) => w);
  const mentioned = new Set(words(text));
  const hits = top.filter((w) => mentioned.has(w));
  const missing = top.filter((w) => !mentioned.has(w));
  const needed = Math.min(6, Math.max(2, Math.floor(top.length / 2)));
  const score = Math.round(Math.min(1, hits.length / needed) * 100) / 100;
  if (score >= UNDERSTOOD) return finish(score, `Good: you covered key ideas such as ${hits.slice(0, 3).join(", ")}.`);
  const lead = score >= 0.4 ? "Partly there" : "This barely touches the section's main ideas";
  return finish(score, missing.length ? `${lead}. Try to address: ${missing.slice(0, 3).join(", ")}.` : `${lead}.`);
}

/* ---------------------------------- analytics --------------------------------- */

export function demoAnalytics(): AnalyticsOut {
  const { attempts, grades } = load();
  const latest = (phase: QuizPhase) => [...attempts].reverse().find((a) => a.phase === phase);
  const rate = (a: ReturnType<typeof latest>, c: string) => {
    const v = a?.byConcept[c];
    return v && v.length ? v.filter(Boolean).length / v.length : null;
  };
  const pre = latest("pre");
  const post = latest("post");
  const lastGrade = new Map(grades.map((g) => [g.promptId, g]));
  const rows: ConceptAnalytics[] = DEMO_PAPER.sections.map((s) => {
    const c = s.section_name;
    const g = [...lastGrade.values()].filter((x) => x.concept === c).map((x) => x.score);
    const explain = g.length ? g.reduce((a, b) => a + b, 0) / g.length : null;
    const postScore = rate(post, c);
    const parts = [postScore, explain].filter((x): x is number => x !== null);
    const status = !parts.length
      ? "untested"
      : parts.reduce((a, b) => a + b, 0) / parts.length >= UNDERSTOOD
        ? "understood"
        : "weak";
    return { concept: c, pre_score: rate(pre, c), post_score: postScore, explain_score: explain, status };
  });
  return {
    paper_id: DEMO_PAPER_ID,
    pre_score: pre?.score ?? null,
    post_score: post?.score ?? null,
    pre_attempts: attempts.filter((a) => a.phase === "pre").length,
    post_attempts: attempts.filter((a) => a.phase === "post").length,
    explain_attempts: grades.length,
    concepts: rows,
  };
}
