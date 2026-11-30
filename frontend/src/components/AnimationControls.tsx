'use client';

import { useSyncExternalStore } from 'react';
import type { Dispatch } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { SPEEDS, type Speed, type StepperAction, type StepperState } from '@/lib/animation/stepper';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void) {
  const mq = window.matchMedia?.(QUERY);
  mq?.addEventListener?.('change', onChange);
  return () => mq?.removeEventListener?.('change', onChange);
}

/** True when the reader asked the OS for less motion: no auto-play, no transitions. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(QUERY).matches ?? false,
    () => false,
  );
}

const BTN =
  'inline-flex h-8 items-center gap-1 rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-neutral-200';

export interface AnimationControlsProps {
  state: StepperState;
  dispatch: Dispatch<StepperAction>;
  reducedMotion: boolean;
  /** Names the thing being stepped, e.g. "step" or "iteration". */
  unit?: string;
  /** Label shown instead of "n of N", e.g. an iteration number. */
  readout?: string;
}

export default function AnimationControls({
  state,
  dispatch,
  reducedMotion,
  unit = 'step',
  readout,
}: AnimationControlsProps) {
  const atEnd = state.step >= state.count - 1;
  const canPlay = !reducedMotion && state.count > 1;
  return (
    <div
      role="group"
      aria-label="Animation controls"
      data-testid="animation-controls"
      className="flex flex-wrap items-center gap-2"
    >
      <button type="button" className={BTN} onClick={() => dispatch({ type: 'restart' })}>
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Restart
      </button>
      <button
        type="button"
        className={BTN}
        disabled={state.step === 0}
        onClick={() => dispatch({ type: 'prev' })}
        aria-label={`Previous ${unit}`}
      >
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Previous
      </button>
      {state.playing ? (
        <button type="button" className={BTN} onClick={() => dispatch({ type: 'pause' })}>
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          Pause
        </button>
      ) : (
        <button
          type="button"
          className={BTN}
          disabled={!canPlay}
          title={reducedMotion ? 'Auto-play is off because your system prefers reduced motion. Use Next and Previous.' : undefined}
          onClick={() => dispatch({ type: 'play' })}
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          Play
        </button>
      )}
      <button
        type="button"
        className={BTN}
        disabled={atEnd}
        onClick={() => dispatch({ type: 'next' })}
        aria-label={`Next ${unit}`}
      >
        Next
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <label className="flex items-center gap-1.5 text-xs text-neutral-600">
        Speed
        <select
          value={state.speed}
          disabled={reducedMotion}
          onChange={(e) => dispatch({ type: 'setSpeed', speed: Number(e.target.value) as Speed })}
          className="h-8 rounded-md border border-neutral-200 bg-white px-1.5 text-xs text-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-40"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </label>
      <span data-testid="animation-readout" className="text-xs tabular-nums text-neutral-600">
        {readout ?? `${unit[0].toUpperCase()}${unit.slice(1)} ${state.step + 1} of ${state.count}`}
      </span>
      {reducedMotion && (
        <span className="text-xs text-neutral-500">Auto-play is off (reduced motion).</span>
      )}
    </div>
  );
}
