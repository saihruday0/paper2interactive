'use client';

import { useId } from 'react';
import { SourceChip } from './SourceChip';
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
export default function VisualExplanation({ visual }: { visual: VisualData }) {
  const markerId = useId();
  const layout = layoutVisual(visual);
  const pos = new Map(layout.nodes.map((p) => [p.id, p]));
  const isOutline = visual.origin === 'outline';
  const drawEdges = visual.kind !== 'timeline';

  return (
    <figure
      data-testid="visual-explanation"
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
              return (
                <g key={`${e.from_id}-${e.to_id}-${i}`}>
                  <line
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={SOFT}
                    strokeWidth="1.5"
                    markerEnd={`url(#${markerId})`}
                  />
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
            return (
              <g key={n.id} data-node={n.id}>
                <rect
                  x={p.x}
                  y={p.y}
                  width={NODE_W}
                  height={NODE_H}
                  rx="8"
                  fill="#ffffff"
                  stroke={verified ? ACCENT : WARM}
                  strokeWidth="1.5"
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
