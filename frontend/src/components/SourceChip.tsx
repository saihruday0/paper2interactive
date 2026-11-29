'use client';

import { createContext, useContext } from 'react';
import { Quote } from 'lucide-react';
import type { SourceRef } from '@/types/paper';

/**
 * Lets any component under `PaperViewer` (the demo, diagrams, ...) pick a source
 * and have the reader highlight it. Without a provider the chip is a plain label.
 */
export interface SourceContextValue {
  selected: SourceRef | null;
  select: (source: SourceRef) => void;
}

export const SourceContext = createContext<SourceContextValue | null>(null);

export function SourceChip({ source }: { source?: SourceRef | null }) {
  const ctx = useContext(SourceContext);
  if (!source) return null;

  if (!source.verified) {
    return (
      <span
        title="This quote could not be matched verbatim in the PDF text."
        className="inline-flex items-center rounded-full border border-dashed border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
      >
        Unverified source
      </span>
    );
  }

  const label = `Source · p. ${source.page_number}`;
  if (!ctx) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-600">
        <Quote className="h-3 w-3" aria-hidden="true" />
        {label}
      </span>
    );
  }

  const active =
    ctx.selected !== null &&
    ctx.selected.quote === source.quote &&
    ctx.selected.page_number === source.page_number;

  return (
    <button
      type="button"
      onClick={() => ctx.select(source)}
      aria-pressed={active}
      aria-label={`Locate source (p. ${source.page_number})`}
      data-source-chip
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
        active
          ? 'border-amber-300 bg-amber-100 text-amber-900'
          : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400 hover:text-neutral-900'
      }`}
    >
      <Quote className="h-3 w-3" aria-hidden="true" />
      {label}
    </button>
  );
}
