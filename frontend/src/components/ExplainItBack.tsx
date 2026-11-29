'use client';

import { useEffect, useState } from 'react';
import { explainBack, getExplainPrompts } from '@/lib/api';
import type { ExplainGrade, ExplainPrompt } from '@/types/paper';
import { SourceChip } from '@/components/SourceChip';

function PromptCard({ paperId, prompt }: { paperId: string; prompt: ExplainPrompt }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [grade, setGrade] = useState<ExplainGrade | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      setGrade(await explainBack(paperId, prompt.id, text));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not grade your explanation.');
    } finally {
      setBusy(false);
    }
  };

  const id = `explain-${prompt.id}`;
  return (
    <div className="rounded-md border border-neutral-200 p-4">
      <label htmlFor={id} className="text-sm font-medium text-neutral-900">
        {prompt.prompt}
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        maxLength={4000}
        className="mt-2 w-full rounded-md border border-neutral-200 p-2 text-sm text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
      />
      <button
        type="button"
        disabled={busy || !text.trim()}
        onClick={() => void submit()}
        className="mt-2 rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-black disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
      >
        {busy ? 'Grading…' : 'Grade my explanation'}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-rose-700">
          {error}
        </p>
      )}
      {grade && (
        <div className="mt-3 text-sm" data-testid={`grade-${prompt.id}`}>
          <p className="font-medium text-neutral-900">
            Score: {Math.round(grade.score * 100)}%
          </p>
          <p className="mt-1 text-neutral-700">{grade.feedback}</p>
          {grade.evidence && (
            <div className="mt-2">
              <blockquote className="border-l-2 border-neutral-200 pl-3 text-neutral-600">
                {grade.evidence.quote}
              </blockquote>
              <div className="mt-1">
                <SourceChip source={grade.evidence} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ExplainItBack({ paperId }: { paperId: string }) {
  const [prompts, setPrompts] = useState<ExplainPrompt[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getExplainPrompts(paperId)
      .then((p) => !cancelled && setPrompts(p))
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load prompts.');
      });
    return () => {
      cancelled = true;
    };
  }, [paperId]);

  if (error) {
    return (
      <p role="alert" className="text-sm text-rose-700">
        {error}
      </p>
    );
  }
  if (!prompts || prompts.length === 0) return null;

  return (
    <section
      aria-label="Explain it back"
      className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <h2 className="text-base font-semibold text-neutral-900">Explain it back</h2>
      <p className="mt-1 text-sm text-neutral-500">
        Write the idea in your own words; feedback is grounded in the paper&apos;s text.
      </p>
      <div className="mt-4 space-y-4">
        {prompts.map((p) => (
          <PromptCard key={p.id} paperId={paperId} prompt={p} />
        ))}
      </div>
    </section>
  );
}
