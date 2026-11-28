'use client';

import { AlertTriangle, Check, Circle, Loader2, RefreshCw } from 'lucide-react';
import type { PaperProgress, SectionStatus } from '@/types/paper';

const STATUS_LABEL: Record<SectionStatus, string> = {
  pending: 'Waiting',
  running: 'Processing',
  done: 'Done',
  failed: 'Failed',
};

function StatusIcon({ status }: { status: SectionStatus }) {
  const cls = 'h-4 w-4 shrink-0';
  if (status === 'done') return <Check className={`${cls} text-emerald-600`} aria-hidden="true" />;
  if (status === 'running')
    return <Loader2 className={`${cls} animate-spin text-neutral-600`} aria-hidden="true" />;
  if (status === 'failed')
    return <AlertTriangle className={`${cls} text-rose-600`} aria-hidden="true" />;
  return <Circle className={`${cls} text-neutral-300`} aria-hidden="true" />;
}

export interface ProcessingProgressProps {
  progress: PaperProgress;
  onRetry: (sectionIndex: number) => void;
  retrying?: boolean;
}

export default function ProcessingProgress({
  progress,
  onRetry,
  retrying = false,
}: ProcessingProgressProps) {
  const total = progress.sections.length;
  const done = progress.sections.filter((s) => s.status === 'done').length;
  const failed = progress.status === 'failed';

  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <h1 className="text-lg font-semibold text-neutral-900">
        {failed ? 'Processing stopped' : 'Processing your paper'}
      </h1>
      <p className="mt-1 text-sm text-neutral-500" role="status" aria-live="polite">
        {done} of {total} sections done
        {failed ? '. Retry the failed section to continue; finished sections are kept.' : '.'}
      </p>

      <ol className="mt-6 divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
        {progress.sections.map((s) => (
          <li key={s.index} className="flex items-center gap-3 px-4 py-3 text-sm">
            <StatusIcon status={s.status} />
            <span className="min-w-0 flex-1 truncate text-neutral-800">
              {s.section_name}
              <span className="ml-2 text-xs text-neutral-400">p. {s.page_number}</span>
            </span>
            <span
              className={`text-xs ${s.status === 'failed' ? 'text-rose-700' : 'text-neutral-500'}`}
            >
              {STATUS_LABEL[s.status]}
            </span>
            {s.status === 'failed' && (
              <button
                type="button"
                disabled={retrying}
                onClick={() => onRetry(s.index)}
                aria-label={`Retry ${s.section_name}`}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-800 hover:border-neutral-400 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Retry
              </button>
            )}
          </li>
        ))}
      </ol>

      {failed &&
        progress.sections.some((s) => s.status === 'failed' && s.error) && (
          <p className="mt-3 text-xs text-rose-700" role="alert">
            {progress.sections.find((s) => s.status === 'failed')?.error}
          </p>
        )}
    </div>
  );
}
