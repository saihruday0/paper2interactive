'use client';

import { useCallback, useMemo, useState } from 'react';
import { Info, RotateCcw, Shuffle } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from 'recharts';
import { clampToParam, formatNum, formatParam, formatTick } from '@/lib/models/format';
import { runLinear } from '@/lib/models/linearRegression';
import { runLogistic } from '@/lib/models/logistic';
import { resolveRoles, valueForRole, type Role } from '@/lib/models/spec';
import type { InteractiveConfig, ModelSpec } from '@/types/paper';
import { SourceChip } from './SourceChip';
import TrainingControls, { useTrainingAnimation } from './TrainingPlayer';

const ROLE_HINT: Record<Role, string> = {
  learning_rate: 'Step size α',
  iterations: 'Number of updates',
  noise: 'Noise in the data',
  initial_value: 'Initial value',
  regularization: 'L2 penalty λ',
  n_points: 'Number of data points',
  unused: 'Not used by this model',
};

const STATUS_UI = {
  converged: { label: 'Converged', classes: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  converging: { label: 'Still converging', classes: 'border-amber-200 bg-amber-50 text-amber-800' },
  diverging: { label: 'Diverging', classes: 'border-rose-200 bg-rose-50 text-rose-800' },
} as const;

const TOOLTIP_STYLE = {
  background: '#ffffff',
  border: '1px solid #e5e5e5',
  borderRadius: 8,
  color: '#262626',
  fontSize: 12,
};

const BUILTIN: Record<'linear_regression' | 'logistic_classification', { assumptions: string[]; limitations: string[] }> = {
  linear_regression: {
    assumptions: [
      'The data are generated as y = w·x + b plus Gaussian noise, with the true line fixed by the spec.',
      'The loss is mean squared error (plus an optional L2 penalty on the slope), minimised by batch gradient descent from w = b = 0.',
    ],
    limitations: [
      'One input variable and a straight line only: no interactions, non-linearity or outliers.',
      'Synthetic data stand in for the paper’s dataset, so the numbers illustrate the method, not its results.',
    ],
  },
  logistic_classification: {
    assumptions: [
      'Two classes drawn from Gaussian blobs in two dimensions, with the separation fixed by the spec.',
      'The loss is log-loss (plus an optional L2 penalty), minimised by batch gradient descent from zero weights.',
    ],
    limitations: [
      'A linear decision boundary only; real classes are rarely this clean.',
      'Synthetic data stand in for the paper’s dataset, so accuracy here says nothing about the paper’s results.',
    ],
  },
};

export interface DataModelDemoProps {
  config: InteractiveConfig;
  spec: ModelSpec & { model_type: 'linear_regression' | 'logistic_classification' };
}

export default function DataModelDemo({ config, spec }: DataModelDemoProps) {
  const { parameters } = config;
  const isLinear = spec.model_type === 'linear_regression';

  const defaults = useMemo(() => {
    const d: Record<string, number> = {};
    for (const p of parameters) d[p.name] = clampToParam(p, p.default);
    return d;
  }, [parameters]);

  const [values, setValues] = useState<Record<string, number>>(defaults);
  const [seed, setSeed] = useState(spec.data.seed);

  const roles = useMemo(() => resolveRoles(parameters), [parameters]);
  const val = useCallback(
    (role: Parameters<typeof valueForRole>[3], fallback: number) =>
      valueForRole(parameters, roles, values, role, fallback),
    [parameters, roles, values],
  );

  const learningRate = Math.max(0, val('learning_rate', 0.1));
  const iterations = Math.max(1, Math.round(val('iterations', 100)));
  const noise = Math.max(0, val('noise', spec.data.noise));
  const nPoints = Math.max(10, Math.round(val('n_points', spec.data.n_points)));
  const regularization = Math.max(0, val('regularization', 0));

  const linear = useMemo(
    () =>
      isLinear
        ? runLinear({
            learningRate,
            iterations,
            noise,
            nPoints,
            regularization,
            seed,
            trueSlope: spec.data.true_slope,
            trueIntercept: spec.data.true_intercept,
          })
        : null,
    [isLinear, learningRate, iterations, noise, nPoints, regularization, seed, spec.data],
  );
  const logistic = useMemo(
    () =>
      isLinear
        ? null
        : runLogistic({
            learningRate,
            iterations,
            noise,
            nPoints,
            regularization,
            seed,
            separation: spec.data.separation,
          }),
    [isLinear, learningRate, iterations, noise, nPoints, regularization, seed, spec.data],
  );

  const result = (linear ?? logistic)!;

  // Training animation (feature 11): the shown iteration comes from the stepper.
  const anim = useTrainingAnimation(
    iterations,
    JSON.stringify([isLinear, learningRate, iterations, noise, nPoints, regularization, seed]),
  );
  const frame = Math.min(anim.iter, result.trajectory.length - 1);
  const shownLoss = result.curve[Math.min(frame, result.curve.length - 1)].loss;
  const lin = linear ? linear.trajectory[frame] : null;
  const log = logistic ? logistic.trajectory[frame] : null;
  const status = STATUS_UI[result.status];
  const hasDataRole = parameters.some(
    (p) => roles[p.name] === 'noise' || roles[p.name] === 'n_points',
  );

  /* ---- Data / fit series ------------------------------------------------- */

  const fitLine = useMemo(() => {
    if (linear && lin) {
      return [-3, 3].map((x) => ({ x, y: lin.w * x + lin.b }));
    }
    if (logistic && log) {
      const lim = Math.max(
        2,
        ...logistic.points.map((p) => Math.max(Math.abs(p.x1), Math.abs(p.x2))),
      );
      if (Math.abs(log.w2) > 1e-9) {
        return [-lim, lim].map((x) => ({ x, y: -(log.w1 * x + log.b) / log.w2 }));
      }
      const x = Math.abs(log.w1) > 1e-9 ? -log.b / log.w1 : 0;
      return [
        { x, y: -lim },
        { x, y: lim },
      ];
    }
    return [];
  }, [linear, logistic, lin, log]);

  const limit = useMemo(
    () =>
      logistic
        ? Math.ceil(
            Math.max(
              2,
              ...logistic.points.map((p) => Math.max(Math.abs(p.x1), Math.abs(p.x2))),
            ) + 0.5,
          )
        : 0,
    [logistic],
  );

  const reset = useCallback(() => {
    setValues(defaults);
    setSeed(spec.data.seed);
  }, [defaults, spec.data.seed]);

  const stats: [string, string][] = linear
    ? [
        ['Final loss', formatNum(linear.finalLoss)],
        ['Best possible loss', formatNum(linear.optimalLoss)],
        ['Slope w (true ' + spec.data.true_slope + ')', formatNum(linear.w)],
        ['Intercept b (true ' + spec.data.true_intercept + ')', formatNum(linear.b)],
      ]
    : [
        ['Final log-loss', formatNum(logistic!.finalLoss)],
        ['Accuracy', `${(logistic!.accuracy * 100).toFixed(1)}%`],
        ['Weights (w₁, w₂)', `${formatNum(logistic!.w1)}, ${formatNum(logistic!.w2)}`],
        ['Bias b', formatNum(logistic!.b)],
      ];

  const builtin = BUILTIN[spec.model_type as keyof typeof BUILTIN];

  const summary = linear
    ? `Scatter of ${linear.points.length} points with the fitted line y = ${formatNum(linear.w)}·x + ${formatNum(linear.b)}. Status: ${status.label}.`
    : `Scatter of two classes with the decision boundary; accuracy ${(logistic!.accuracy * 100).toFixed(1)}%. Status: ${status.label}.`;

  return (
    <div className="space-y-6 text-neutral-900" data-testid="data-model-demo">
      <div className="flex flex-wrap items-center gap-3">
        <span
          data-testid="model-status"
          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${status.classes}`}
        >
          {status.label}
        </span>
        <span className="text-xs text-neutral-500">
          {isLinear ? 'Linear regression' : 'Logistic classification'} on toy data
        </span>
      </div>

      <p className="flex flex-wrap items-center gap-2 text-sm text-neutral-700">
        <span className="text-neutral-500">Paper&apos;s rule:</span>
        <code className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">
          {spec.equation_text}
        </code>
        <SourceChip source={spec.source} />
      </p>

      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        {/* Controls */}
        <div className="space-y-5 rounded-2xl border border-neutral-200/80 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-neutral-900">Parameters</h3>
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          </div>

          {parameters.map((p) => {
            const id = `param-${p.name}`;
            const v = values[p.name] ?? p.default;
            const role = roles[p.name];
            return (
              <div key={p.name}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <label htmlFor={id} className="text-sm text-neutral-700">
                    {p.label}
                  </label>
                  <output htmlFor={id} className="font-mono text-sm tabular-nums text-neutral-900">
                    {formatParam(p, v)}
                  </output>
                </div>
                <input
                  id={id}
                  type="range"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={v}
                  onChange={(e) =>
                    setValues((cur) => ({ ...cur, [p.name]: Number(e.target.value) }))
                  }
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-neutral-200 accent-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                />
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-neutral-400">
                  <span>{formatParam(p, p.min)}</span>
                  <span className={role === 'unused' ? 'text-amber-500/80' : ''}>
                    {ROLE_HINT[role]}
                  </span>
                  <span>{formatParam(p, p.max)}</span>
                </div>
                {p.source && (
                  <div className="mt-1">
                    <SourceChip source={p.source} />
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-neutral-200 px-3 py-2 text-xs text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
          >
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            Draw a new data sample
          </button>
          {!hasDataRole && (
            <p className="text-xs text-neutral-500">
              Data noise and size are fixed by the model spec (this paper exposes no slider for them).
            </p>
          )}
        </div>

        {/* Charts */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-lg border border-neutral-200/80 bg-white p-3 sm:p-4">
            <p className="mb-2 text-xs font-medium text-neutral-600">
              {isLinear ? 'Data and fitted line' : 'Classes and decision boundary'}
            </p>
            <div className="h-72 w-full" role="img" aria-label={summary}>
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 16, bottom: 16, left: 8 }}>
                  <CartesianGrid stroke="#e5e5e5" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="x"
                    name="x"
                    domain={logistic ? [-limit, limit] : [-3, 3]}
                    allowDataOverflow
                    stroke="#a3a3a3"
                    tick={{ fill: '#737373', fontSize: 12 }}
                    tickFormatter={formatTick}
                  />
                  <YAxis
                    type="number"
                    dataKey="y"
                    name="y"
                    domain={logistic ? [-limit, limit] : ['auto', 'auto']}
                    allowDataOverflow
                    stroke="#a3a3a3"
                    width={48}
                    tick={{ fill: '#737373', fontSize: 12 }}
                    tickFormatter={formatTick}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: '3 3' }} />
                  {linear && (
                    <Scatter
                      name="data"
                      data={linear.points}
                      fill="#404040"
                      isAnimationActive={false}
                    />
                  )}
                  {logistic && (
                    <Scatter
                      name="class 0"
                      data={logistic.points
                        .filter((p) => p.label === 0)
                        .map((p) => ({ x: p.x1, y: p.x2 }))}
                      fill="#404040"
                      isAnimationActive={false}
                    />
                  )}
                  {logistic && (
                    <Scatter
                      name="class 1"
                      data={logistic.points
                        .filter((p) => p.label === 1)
                        .map((p) => ({ x: p.x1, y: p.x2 }))}
                      fill="#d97706"
                      isAnimationActive={false}
                    />
                  )}
                  <Scatter
                    name={isLinear ? 'fit' : 'boundary'}
                    data={fitLine}
                    line={{ stroke: '#059669', strokeWidth: 2 }}
                    shape={() => <g />}
                    legendType="none"
                    isAnimationActive={false}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200/80 bg-white p-3 sm:p-4">
            <p className="mb-2 text-xs font-medium text-neutral-600">Loss per iteration</p>
            <div
              className="h-56 w-full"
              role="img"
              aria-label={`Loss versus iteration, falling from ${formatNum(result.curve[0].loss)} to ${formatNum(result.finalLoss)}.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.curve} margin={{ top: 8, right: 16, bottom: 16, left: 8 }}>
                  <CartesianGrid stroke="#e5e5e5" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="iter"
                    type="number"
                    domain={[0, iterations]}
                    stroke="#a3a3a3"
                    tick={{ fill: '#737373', fontSize: 12 }}
                  />
                  <YAxis
                    stroke="#a3a3a3"
                    width={56}
                    domain={[0, 'auto']}
                    tick={{ fill: '#737373', fontSize: 12 }}
                    tickFormatter={formatTick}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelFormatter={(l) => `Iteration ${l}`}
                  />
                  <Line
                    type="monotone"
                    dataKey="loss"
                    stroke="#262626"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  {anim.engaged && (
                    <ReferenceDot
                      x={frame}
                      y={shownLoss}
                      r={5}
                      fill="#059669"
                      stroke="#ffffff"
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <TrainingControls anim={anim} iterations={iterations} loss={formatNum(shownLoss)} />

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map(([k, v]) => (
              <div key={k} className="rounded-md border border-neutral-200/80 bg-white px-3 py-2.5">
                <dt className="text-[11px] leading-tight text-neutral-500">{k}</dt>
                <dd className="mt-1 font-mono text-sm tabular-nums text-neutral-900">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <section
        aria-labelledby="assumptions-limitations"
        className="rounded-2xl border border-neutral-200/80 bg-white p-5"
      >
        <h3
          id="assumptions-limitations"
          className="mb-3 flex items-center gap-2 text-base font-semibold text-neutral-900"
        >
          <Info className="h-4 w-4 text-neutral-600" aria-hidden="true" />
          Assumptions &amp; Limitations
        </h3>
        <p className="mb-3 max-w-3xl text-sm leading-relaxed text-neutral-600">
          This widget does not re-run the paper&apos;s experiments. It fits a simple model to
          synthetic data so you can see how the paper&apos;s parameters behave.
        </p>
        <ul className="max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-neutral-700 marker:text-neutral-600">
          {[...builtin.assumptions, ...spec.assumptions].map((t) => (
            <li key={`a-${t}`}>
              <span className="text-neutral-900">Assumption.</span> {t}
            </li>
          ))}
          {[...builtin.limitations, ...spec.limitations].map((t) => (
            <li key={`l-${t}`}>
              <span className="text-neutral-900">Limitation.</span> {t}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
