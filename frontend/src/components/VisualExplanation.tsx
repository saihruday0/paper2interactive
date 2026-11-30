'use client';

import { useId, useMemo, useState } from 'react';
import AnimationControls, { useReducedMotion } from './AnimationControls';
import { SourceChip } from './SourceChip';
import { flowSteps } from '@/lib/animation/steps';
import { useStepper } from '@/lib/animation/stepper';
import {
  NODE_H,
  NODE_W,
  edgeEndpoints,
  layoutVisual,
  wrapLabel,
} from '@/lib/visuals/layout';
import type { VisualExplanation as VisualData } from '@/types/paper';

const INK = '#404040';
const SOFT = '#a3a3a3';
const ACCENT = '#059669';
const WARM = '#d97706';

/**
 * Renders a validated, data-only diagram as SVG. The picture is for sighted
 * readers; `alt_text` and the node list below carry the same information (and
 * each node's source chip) for everyone else.
 */
export default function VisualExplanation({
  visual,
  testId = 'visual-explanation',
}: {
  visual: VisualData;
  testId?: string;
}) {
  const markerId = useId();
  const layout = layoutVisual(visual);
  const pos = new Map(layout.nodes.map((p) => [p.id, p]));
  const isOutline = visual.origin === 'outline';
  const drawEdges = visual.kind !== 'timeline';

  // Step-by-step animation (feature 11): only for diagrams where data flows.
  const steps = useMemo(() => flowSteps(visual), [visual]);
  const reduced = useReducedMotion();
  const { state, dispatch } = useStepper(steps?.length ?? 1, 1400, reduced);
  // The diagram stays static until the reader first touches a control.
  const [engaged, setEngaged] = useState(false);
  const active = steps && engaged ? steps[state.step] : null;
  const stepOf = new Map((steps ?? []).map((st, i) => [st.nodeId, i]));
  const send: typeof dispatch = (a) => {
    // The first Next/Previous only reveals step 1; later ones move.
    const reveal = !engaged && (a.type === 'next' || a.type === 'prev');
    setEngaged(true);
    if (!reveal) dispatch(a);
  };
  const nodeState = (id: string): 'active' | 'done' | 'pending' | 'idle' => {
    if (!active) return 'idle';
    const i = stepOf.get(id) ?? 0;
    return i === state.step ? 'active' : i < state.step ? 'done' : 'pending';
  };
  const fade = reduced ? undefined : 'opacity 0.3s ease, stroke 0.3s ease';

  return (
    <figure
      data-testid={testId}
      data-kind={visual.kind}
      data-origin={visual.origin}
      className="mt-4 rounded-md border border-neutral-200/80 bg-white p-3"
    >
      <figcaption className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-neutral-900">{visual.title}</span>
        {isOutline && (
          <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] text-neutral-600">
            Structure only, not the paper&apos;s method
          </span>
        )}
      </figcaption>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="img"
          aria-label={visual.alt_text}
          className="h-auto w-full"
          style={{ minWidth: Math.min(layout.width, 520), maxWidth: layout.width }}
        >
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0 0 L10 5 L0 10 z" fill={SOFT} />
            </marker>
          </defs>
          <rect x="0" y="0" width={layout.width} height={layout.height} fill="#fafafa" />

          {layout.axisY !== undefined && (
            <line x1="12" y1={layout.axisY + 15} x2={layout.width - 12} y2={layout.axisY + 15} stroke={SOFT} strokeWidth="2" />
          )}
          {layout.lanes.map((l) => (
            <text key={`${l.label}-${l.y}`} x={l.x} y={l.y} fontSize="11" fontWeight="600" fill={INK}>
              {l.label}
            </text>
          ))}

          {drawEdges &&
            visual.edges.map((e, i) => {
              const a = pos.get(e.from_id);
              const b = pos.get(e.to_id);
              if (!a || !b) return null;
              const { from, to } = edgeEndpoints(a, b);
              const toStep = stepOf.get(e.to_id);
              const arrivesNow =
                !!active && active.nodeId === e.to_id && active.fromId === e.from_id;
              const reached =
                !!active &&
                toStep !== undefined &&
                toStep <= state.step &&
                steps![toStep].fromId === e.from_id;
              return (
                <g
                  key={`${e.from_id}-${e.to_id}-${i}`}
                  data-edge-state={!active ? 'idle' : arrivesNow ? 'active' : reached ? 'done' : 'pending'}
                  style={{ opacity: active && !reached ? 0.35 : 1, transition: fade }}
                >
                  <line
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={SOFT}
                    strokeWidth={arrivesNow ? 2.5 : 1.5}
                    markerEnd={`url(#${markerId})`}
                  />
                  {arrivesNow && (
                    <circle data-testid="flow-dot" cx={to.x} cy={to.y} r="4.5" fill={ACCENT} />
                  )}
                  {e.label && (
                    <text
                      x={(from.x + to.x) / 2}
                      y={(from.y + to.y) / 2 - 4}
                      fontSize="9"
                      textAnchor="middle"
                      fill={INK}
                    >
                      {e.label}
                    </text>
                  )}
                </g>
              );
            })}

          {visual.nodes.map((n) => {
            const p = pos.get(n.id);
            if (!p) return null;
            const lines = wrapLabel(n.label);
            const verified = n.source?.verified === true;
            const st = nodeState(n.id);
            return (
              <g
                key={n.id}
                data-node={n.id}
                data-active={st === 'active' ? 'true' : undefined}
                data-state={st}
                style={{ opacity: st === 'pending' ? 0.4 : 1, transition: fade }}
              >
                <rect
                  x={p.x}
                  y={p.y}
                  width={NODE_W}
                  height={NODE_H}
                  rx="8"
                  fill={st === 'active' ? '#ecfdf5' : '#ffffff'}
                  stroke={verified || st === 'active' ? ACCENT : WARM}
                  strokeWidth={st === 'active' ? 3 : 1.5}
                />
                {lines.map((line, k) => (
                  <text
                    key={k}
                    x={p.x + NODE_W / 2}
                    y={p.y + NODE_H / 2 + (lines.length === 1 ? 4 : k === 0 ? -2 : 12)}
                    fontSize="11"
                    textAnchor="middle"
                    fill={INK}
                  >
                    {line}
                  </text>
                ))}
                {visual.kind === 'timeline' && n.group && (
                  <text
                    x={p.x + NODE_W / 2}
                    y={p.y < (layout.axisY ?? 0) ? p.y + NODE_H + 14 : p.y - 6}
                    fontSize="10"
                    fontWeight="600"
                    textAnchor="middle"
                    fill={ACCENT}
                  >
                    {n.group}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {visual.caption && (
        <p className="mt-2 text-xs leading-relaxed text-neutral-600">{visual.caption}</p>
      )}

      {steps && (
        <div className="mt-3 space-y-2 rounded-md border border-neutral-200/80 bg-neutral-50/60 p-3">
          <AnimationControls
            state={state}
            dispatch={send}
            reducedMotion={reduced}
            unit="step"
          />
          <div aria-live="polite" data-testid="step-caption" className="min-h-[2.5rem] text-sm text-neutral-800">
            {active ? (
              <>
                <p>
                  <span className="font-medium">Step {state.step + 1}.</span> {active.caption}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                  {active.source?.verified && (
                    <q className="font-serif text-neutral-700">{active.source.quote}</q>
                  )}
                  {active.source ? (
                    <SourceChip source={active.source} />
                  ) : (
                    <span>No source for this step</span>
                  )}
                </p>
              </>
            ) : (
              <p className="text-neutral-500">
                Press Play or Next to walk through this diagram one step at a time.
              </p>
            )}
          </div>
          {engaged && (
            <button
              type="button"
              onClick={() => {
                dispatch({ type: 'restart' });
                setEngaged(false);
              }}
              className="text-xs text-neutral-600 underline hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
            >
              Show full diagram
            </button>
          )}
        </div>
      )}

      <ol aria-label="Diagram nodes and their sources" className="mt-3 space-y-1.5 text-xs text-neutral-700">
        {visual.nodes.map((n) => (
          <li key={n.id} data-node-item={n.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-neutral-900">{n.label}</span>
            {n.group && visual.kind !== 'pipeline' && (
              <span className="text-neutral-500">({n.group})</span>
            )}
            {n.detail && <span className="text-neutral-500">{n.detail}</span>}
            <SourceChip source={n.source} />
          </li>
        ))}
      </ol>
    </figure>
  );
}
