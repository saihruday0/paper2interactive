'use client';

import { useState } from 'react';
import { Loader2, MessageSquare } from 'lucide-react';
import { askPaper } from '@/lib/api';
import type { AskResponse, AskTurn } from '@/types/paper';
import { SourceChip } from '@/components/SourceChip';

const MAX_QUESTION = 500;
const MAX_HISTORY = 6;

interface Entry {
  question: string;
  result: AskResponse;
}

/** Chat box that answers only from the paper; every citation is a SourceChip. */
export default function AskPanel({ paperId }: { paperId: string }) {
  const [question, setQuestion] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || loading) return;
    setLoading(true);
    setError(null);
    const history: AskTurn[] = entries
      .filter((x) => x.result.answered)
      .slice(-MAX_HISTORY)
      .map((x) => ({ question: x.question, answer: x.result.answer }));
    askPaper(paperId, q, history)
      .then((result) => {
        setEntries((prev) => [...prev, { question: q, result }]);
        setQuestion('');
      })
      .catch((err: unknown) => {
        setError(err instanceof Error && err.message ? err.message : 'The question failed.');
      })
      .finally(() => setLoading(false));
  };

  return (
    <section
      aria-labelledby="ask-heading"
      className="mt-10 rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
    >
      <h2
        id="ask-heading"
        className="flex items-center gap-2 text-lg font-semibold text-neutral-900"
      >
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        Ask the paper
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Answers come only from this paper&apos;s text, with the sentence they are based on.
      </p>

      <ul className="mt-4 space-y-4" aria-live="polite">
        {entries.map((x, i) => (
          <li key={i} className="space-y-1.5 text-sm">
            <p className="font-medium text-neutral-900">{x.question}</p>
            <p
              className={x.result.answered ? 'text-neutral-700' : 'italic text-neutral-500'}
              data-testid="ask-answer"
            >
              {x.result.answer}
            </p>
            {x.result.citations.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {x.result.citations.map((c, j) => (
                  <SourceChip key={j} source={c} />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      <form onSubmit={submit} className="mt-4 flex gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <input
          id="ask-input"
          value={question}
          maxLength={MAX_QUESTION}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. What learning rate does the paper use?"
          className="min-w-0 flex-1 rounded-md border border-neutral-200 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 3}
          className="inline-flex items-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? 'Asking…' : 'Ask'}
        </button>
      </form>
    </section>
  );
}
