'use client';

import { useEffect, useState } from 'react';
import { getSimilarPapers } from '@/lib/api';
import type { SimilarPapersOut } from '@/types/paper';

const UNAVAILABLE = 'Similar papers are unavailable right now. Try again later.';

/**
 * Optional "Similar papers" list. It loads on its own and every failure degrades
 * to a muted one-line message, so it can never affect the reader around it.
 */
export default function SimilarPapers({ paperId }: { paperId: string }) {
  const [data, setData] = useState<SimilarPapersOut | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getSimilarPapers(paperId).then(
      (d) => !cancelled && setData(d),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [paperId]);

  return (
    <section
      aria-label="Similar papers"
      className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <h2 className="text-base font-semibold text-neutral-900">Similar papers</h2>

      {!data && !failed && (
        <div role="status" aria-label="Loading similar papers" className="mt-3 animate-pulse space-y-2">
          <div className="h-4 w-2/3 rounded bg-neutral-100" />
          <div className="h-4 w-1/2 rounded bg-neutral-100" />
        </div>
      )}

      {failed && <p className="mt-3 text-sm text-neutral-500">{UNAVAILABLE}</p>}

      {data && data.status !== 'ok' && (
        <p className="mt-3 text-sm text-neutral-500">{data.message || UNAVAILABLE}</p>
      )}

      {data && data.status === 'ok' && data.papers.length === 0 && (
        <p className="mt-3 text-sm text-neutral-500">No similar papers found.</p>
      )}

      {data && data.status === 'ok' && data.papers.length > 0 && (
        <ul className="mt-3 space-y-3">
          {data.papers.map((p) => (
            <li key={p.url} className="text-sm">
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-neutral-900 underline-offset-2 hover:underline"
              >
                {p.title}
              </a>
              <p className="mt-0.5 text-xs text-neutral-500">
                {p.authors.length > 0 ? p.authors.join(', ') : 'Unknown authors'}
                {p.year !== null && ` · ${p.year}`}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[11px] text-neutral-400">
        Suggestions from Semantic Scholar, matched by this paper&apos;s title.
      </p>
    </section>
  );
}
