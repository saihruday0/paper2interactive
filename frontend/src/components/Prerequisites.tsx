'use client';

import { useEffect, useState } from 'react';
import { getPrerequisites } from '@/lib/api';
import { validateVisual } from '@/lib/visuals/validate';
import type { VisualExplanation as VisualData } from '@/types/paper';
import { SourceChip } from '@/components/SourceChip';
import VisualExplanation from '@/components/VisualExplanation';

/** "What to know before reading". Renders nothing when there is no honest map or on error. */
export default function Prerequisites({ paperId }: { paperId: string }) {
  const [visual, setVisual] = useState<VisualData | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPrerequisites(paperId)
      .then((out) => {
        if (!cancelled) setVisual(out.visual ? validateVisual(out.visual, 1) : null);
      })
      .catch(() => {
        if (!cancelled) setVisual(null);
      });
    return () => {
      cancelled = true;
    };
  }, [paperId]);

  if (!visual) return null;
  const concepts = visual.nodes.filter((n) => n.detail);

  return (
    <section
      aria-labelledby="prereq-heading"
      data-testid="prerequisites"
      className="mx-auto max-w-3xl px-4 pt-6 sm:px-6"
    >
      <h2 id="prereq-heading" className="text-lg font-semibold text-neutral-900">
        Before you read
      </h2>
      <VisualExplanation visual={visual} testId="prerequisite-map" />
      <ul className="mt-3 space-y-2 text-sm">
        {concepts.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-neutral-900">{n.label}</span>
            <span className="text-neutral-600">{n.detail}</span>
            {n.origin === 'general' ? (
              <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] text-neutral-600">
                General background
              </span>
            ) : (
              <SourceChip source={n.source} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
