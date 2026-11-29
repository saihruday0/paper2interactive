import type { DiagramSpec } from '@/types/paper';

/**
 * Small static concept diagrams. The picture is decorative for assistive tech:
 * the figure's text alternative (`alt_text`) and caption carry the meaning.
 */

const INK = '#404040';
const SOFT = '#a3a3a3';
const ACCENT = '#059669';
const WARM = '#d97706';

function LossLandscape() {
  const steps: [number, number][] = [
    [50, 66],
    [80, 96],
    [104, 108],
    [120, 110],
  ];
  return (
    <>
      <path d="M20 20 Q120 200 220 20" fill="none" stroke={INK} strokeWidth="2" />
      <line x1="20" y1="128" x2="220" y2="128" stroke={SOFT} />
      {steps.slice(0, -1).map(([x, y], i) => (
        <line
          key={i}
          x1={x}
          y1={y}
          x2={steps[i + 1][0]}
          y2={steps[i + 1][1]}
          stroke={WARM}
          strokeWidth="1.5"
          strokeDasharray="3 3"
        />
      ))}
      {steps.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === steps.length - 1 ? 5 : 3.5} fill={i === steps.length - 1 ? ACCENT : WARM} />
      ))}
      <text x="124" y="124" fontSize="9" fill={INK}>minimum</text>
      <text x="30" y="52" fontSize="9" fill={INK}>start</text>
    </>
  );
}

function RegressionFit() {
  const pts: [number, number, number][] = [
    [35, 100, 12],
    [65, 90, -14],
    [95, 78, 10],
    [125, 66, -12],
    [155, 52, 14],
    [185, 42, -10],
    [210, 30, 9],
  ];
  const lineY = (x: number) => 110 - (x - 20) * 0.4;
  return (
    <>
      <line x1="20" y1={lineY(20)} x2="220" y2={lineY(220)} stroke={ACCENT} strokeWidth="2" />
      {pts.map(([x, , off], i) => {
        const y = lineY(x) - off;
        return (
          <g key={i}>
            <line x1={x} y1={y} x2={x} y2={lineY(x)} stroke={WARM} strokeWidth="1.2" />
            <circle cx={x} cy={y} r="3.5" fill={INK} />
          </g>
        );
      })}
      <text x="150" y="124" fontSize="9" fill={INK}>y = w·x + b</text>
    </>
  );
}

function DecisionBoundary() {
  const a: [number, number][] = [[40, 100], [58, 112], [70, 90], [48, 78], [80, 108], [35, 118]];
  const b: [number, number][] = [[160, 40], [180, 28], [195, 52], [170, 58], [205, 34], [150, 26]];
  return (
    <>
      <line x1="60" y1="132" x2="190" y2="8" stroke={ACCENT} strokeWidth="2" strokeDasharray="5 3" />
      {a.map(([x, y], i) => (
        <circle key={`a${i}`} cx={x} cy={y} r="4" fill={INK} />
      ))}
      {b.map(([x, y], i) => (
        <rect key={`b${i}`} x={x - 4} y={y - 4} width="8" height="8" fill={WARM} />
      ))}
      <text x="22" y="132" fontSize="9" fill={INK}>class 0</text>
      <text x="180" y="82" fontSize="9" fill={INK}>class 1</text>
    </>
  );
}

const DRAWINGS = {
  loss_landscape: LossLandscape,
  regression_fit: RegressionFit,
  decision_boundary: DecisionBoundary,
} as const;

export default function ConceptDiagram({ diagram }: { diagram: DiagramSpec }) {
  const Drawing = DRAWINGS[diagram.kind];
  if (!Drawing) return null;
  return (
    <figure
      data-testid="concept-diagram"
      className="mt-4 max-w-sm rounded-md border border-neutral-200/80 bg-white p-3"
    >
      <svg
        viewBox="0 0 240 140"
        role="img"
        aria-label={diagram.alt_text}
        className="h-auto w-full"
      >
        <rect x="0" y="0" width="240" height="140" fill="#fafafa" />
        <Drawing />
      </svg>
      <figcaption className="mt-2 text-xs leading-relaxed text-neutral-600">
        {diagram.caption}
      </figcaption>
    </figure>
  );
}
