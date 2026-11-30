'use client';

import { LEVELS } from '@/lib/level';
import type { ReadingLevel } from '@/types/paper';

const LABELS: Record<ReadingLevel, string> = {
  beginner: 'Beginner',
  student: 'Student',
  expert: 'Expert',
};

/** Switches the depth of the section summaries. The paper's own text never changes. */
export default function LevelToggle({
  level,
  onChange,
  busy = false,
  error = null,
}: {
  level: ReadingLevel;
  onChange: (l: ReadingLevel) => void;
  busy?: boolean;
  error?: string | null;
}) {
  return (
    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 pt-4 sm:px-6">
      <span id="level-label" className="text-sm text-neutral-600">
        Summary level
      </span>
      <div role="radiogroup" aria-labelledby="level-label" className="inline-flex rounded-md border border-neutral-200 bg-white p-0.5">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={level === l}
            onClick={() => onChange(l)}
            className={`rounded px-3 py-1 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
              level === l ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            {LABELS[l]}
          </button>
        ))}
      </div>
      {busy && <span className="text-xs text-neutral-500">Loading…</span>}
      {error && (
        <span role="alert" className="text-xs text-rose-700">
          {error}
        </span>
      )}
    </div>
  );
}
