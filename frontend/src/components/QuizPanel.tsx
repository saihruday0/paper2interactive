'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { getQuiz, submitQuiz } from '@/lib/api';
import type { QuizAttemptOut, QuizOut, QuizPhase } from '@/types/paper';
import { SourceChip } from '@/components/SourceChip';

const TITLES: Record<QuizPhase, string> = {
  pre: 'Pre-reading quiz',
  post: 'Post-reading quiz',
};

interface Props {
  paperId: string;
  phase: QuizPhase;
  /** Called once with the graded attempt after submitting. */
  onSubmitted?: (attempt: QuizAttemptOut) => void;
}

export default function QuizPanel({ paperId, phase, onSubmitted }: Props) {
  const [quiz, setQuiz] = useState<QuizOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<QuizAttemptOut | null>(null);

  useEffect(() => {
    let cancelled = false;
    getQuiz(paperId, phase)
      .then((q) => !cancelled && setQuiz(q))
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the quiz.');
      });
    return () => {
      cancelled = true;
    };
  }, [paperId, phase]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const attempt = await submitQuiz(paperId, phase, answers);
      setResult(attempt);
      onSubmitted?.(attempt);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not submit the quiz.');
    } finally {
      setBusy(false);
    }
  };

  const retake = () => {
    setResult(null);
    setAnswers({});
  };

  return (
    <section
      aria-label={TITLES[phase]}
      className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <h2 className="text-base font-semibold text-neutral-900">{TITLES[phase]}</h2>

      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-700">
          {error}
        </p>
      )}
      {!quiz && !error && (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading questions&hellip;
        </p>
      )}

      {quiz && !result && (
        <form
          className="mt-4 space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {quiz.questions.map((q, n) => (
            <fieldset key={q.id}>
              <legend className="text-sm font-medium text-neutral-900">
                {n + 1}. {q.prompt}
              </legend>
              <p className="mt-0.5 text-xs text-neutral-500">Concept: {q.concept}</p>
              <div className="mt-2 space-y-1.5">
                {q.choices.map((c, i) => (
                  <label
                    key={i}
                    className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1 text-sm text-neutral-800 hover:bg-neutral-50"
                  >
                    <input
                      type="radio"
                      name={`${phase}-${q.id}`}
                      checked={answers[q.id] === i}
                      onChange={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
                      className="mt-1"
                    />
                    <span>{c}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white transition-colors hover:bg-black disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
          >
            {busy ? 'Submitting…' : 'Submit answers'}
          </button>
        </form>
      )}

      {result && (
        <div className="mt-4">
          <p className="text-sm font-medium text-neutral-900" data-testid={`${phase}-score`}>
            Score: {result.correct} / {result.total} ({Math.round(result.score * 100)}%)
          </p>
          <ul className="mt-4 space-y-4">
            {result.results.map((r) => (
              <li key={r.question_id} className="text-sm">
                <p className="flex items-start gap-2 text-neutral-900">
                  {r.correct ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Correct" />
                  ) : (
                    <X className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-label="Incorrect" />
                  )}
                  {r.prompt}
                </p>
                <blockquote className="ml-6 mt-1 border-l-2 border-neutral-200 pl-3 text-neutral-600">
                  {r.source.quote}
                </blockquote>
                <div className="ml-6 mt-1">
                  <SourceChip source={r.source} />
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={retake}
            className="mt-4 rounded-md border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700 hover:border-neutral-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
          >
            Retake
          </button>
        </div>
      )}
    </section>
  );
}
