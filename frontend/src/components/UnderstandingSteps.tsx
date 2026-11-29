'use client';

import { useState } from 'react';
import Link from 'next/link';
import QuizPanel from '@/components/QuizPanel';
import ExplainItBack from '@/components/ExplainItBack';

/** Optional pre-reading quiz shown above the reader; can be skipped. */
export function PreQuizBanner({ paperId }: { paperId: string }) {
  const [step, setStep] = useState<'offer' | 'quiz' | 'hidden'>('offer');
  if (step === 'hidden') return null;
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      {step === 'offer' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-4">
          <p className="text-sm text-neutral-700">
            Test what you already know before reading (about 5 questions).
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep('quiz')}
              className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
            >
              Take pre-reading quiz
            </button>
            <button
              type="button"
              onClick={() => setStep('hidden')}
              className="rounded-md px-3 py-1.5 text-sm text-neutral-500 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
            >
              Skip
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <QuizPanel paperId={paperId} phase="pre" />
          <button
            type="button"
            onClick={() => setStep('hidden')}
            className="text-sm text-neutral-500 hover:text-neutral-900"
          >
            Hide quiz and start reading
          </button>
        </div>
      )}
    </div>
  );
}

/** Post-reading quiz and explain-it-back prompts, shown below the reader. */
export function PostReadingSection({ paperId }: { paperId: string }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 pb-16 sm:px-6">
      <QuizPanel paperId={paperId} phase="post" />
      <ExplainItBack paperId={paperId} />
      <Link
        href={`/paper/${paperId}/understanding`}
        className="inline-block text-sm text-neutral-700 underline underline-offset-2 hover:text-black"
      >
        View my understanding dashboard
      </Link>
    </div>
  );
}
