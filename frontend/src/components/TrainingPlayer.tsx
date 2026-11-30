'use client';

import { useMemo, useState } from 'react';
import AnimationControls, { useReducedMotion } from './AnimationControls';
import { sampleFrames, useStepper, type StepperAction } from '@/lib/animation/stepper';

const FRAME_MS = 90;

/**
 * Drives a training animation over iterations 0..`iterations`.
 *
 * The model is shown at its final state until the reader first uses a control.
 * `resetKey` identifies the current inputs: when any slider moves, the key
 * changes and the view returns to the final result. The shown iteration is a
 * pure function of the stepper's step, and the last frame is iteration
 * `iterations`, so it equals the non-animated result.
 */
export function useTrainingAnimation(iterations: number, resetKey: string) {
  const frames = useMemo(() => sampleFrames(iterations), [iterations]);
  const reducedMotion = useReducedMotion();
  const { state, dispatch } = useStepper(frames.length, FRAME_MS, reducedMotion);
  const [engagedKey, setEngagedKey] = useState<string | null>(null);
  const engaged = engagedKey === resetKey;

  const iter = engaged ? frames[Math.min(state.step, frames.length - 1)] : iterations;

  const send = (a: StepperAction) => {
    if (!engaged) {
      // First touch (or inputs changed since): start from iteration 0.
      setEngagedKey(resetKey);
      dispatch({ type: 'restart' });
      if (a.type === 'next' || a.type === 'prev') return; // just reveal frame 0
    }
    dispatch(a);
  };
  const showFinal = () => {
    dispatch({ type: 'pause' });
    setEngagedKey(null);
  };

  return { frames, state, send, showFinal, engaged, iter, reducedMotion };
}

export type TrainingAnimation = ReturnType<typeof useTrainingAnimation>;

export default function TrainingControls({
  anim,
  iterations,
  loss,
}: {
  anim: TrainingAnimation;
  iterations: number;
  /** Loss at the shown iteration, for the readout. */
  loss: string;
}) {
  const readout = anim.engaged
    ? `Iteration ${anim.iter} of ${iterations} · loss ${loss}`
    : `Final result (iteration ${iterations}) · loss ${loss}`;
  return (
    <div
      data-testid="training-player"
      data-iteration={anim.iter}
      data-engaged={anim.engaged ? 'true' : 'false'}
      className="space-y-2 rounded-md border border-neutral-200/80 bg-neutral-50/60 p-3"
    >
      <p className="text-xs font-medium text-neutral-700">Watch it train</p>
      <AnimationControls
        state={anim.state}
        dispatch={anim.send}
        reducedMotion={anim.reducedMotion}
        unit="frame"
        readout={readout}
      />
      {anim.engaged && (
        <button
          type="button"
          onClick={anim.showFinal}
          className="text-xs text-neutral-600 underline hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
        >
          Show final result
        </button>
      )}
    </div>
  );
}
