'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Info,
  RotateCcw,
  Shuffle,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { InteractiveConfig, SimulationParameter } from '@/types/paper';

/* -------------------------------------------------------------------------- */
/*  Model constants                                                            */
/* -------------------------------------------------------------------------- */

/** Curvature of J(θ) = ½·L·(θ − θ*)². Stability requires α < 2 / L. */
const CURVATURE = 4;
/** Location of the minimum θ*. */
const THETA_STAR = 2;
/** Defaults used when the paper's config does not expose a given knob. */
const FALLBACK_LR = 0.05;
const FALLBACK_ITERATIONS = 50;
const FALLBACK_THETA0 = -4;
const FALLBACK_NOISE = 0;
/** Numerical guards so diverging runs stay plottable. */
const THETA_CLAMP = 1e6;
const LOSS_CLAMP = 1e12;
const LOG_FLOOR = 1e-12;

/* -------------------------------------------------------------------------- */
/*  Parameter roles                                                            */
/* -------------------------------------------------------------------------- */

type Role = 'learning_rate' | 'iterations' | 'noise' | 'initial' | 'unused';

function roleOf(p: SimulationParameter): Role {
  const key = `${p.name} ${p.label}`.toLowerCase();
  if (/learning|\blr\b|alpha|α|\beta\b|η|step[_ ]?size/.test(key))
    return 'learning_rate';
  if (/iter|epoch|steps?\b|n_?steps/.test(key)) return 'iterations';
  if (/noise|sigma|σ|std|stochastic|variance/.test(key)) return 'noise';
  if (/init|theta_?0|θ_?0|start/.test(key)) return 'initial';
  return 'unused';
}

const ROLE_HINT: Record<Role, string> = {
  learning_rate: 'Step size α',
  iterations: 'Number of updates',
  noise: 'Gradient noise σ',
  initial: 'Initial θ₀',
  unused: 'Not used by this model',
};

/* -------------------------------------------------------------------------- */
/*  Deterministic RNG (so the curve is stable while dragging sliders)          */
/* -------------------------------------------------------------------------- */

function mulberry32(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number) {
  let u = 0;
  while (u === 0) u = rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/* -------------------------------------------------------------------------- */
/*  Simulation                                                                 */
/* -------------------------------------------------------------------------- */

interface SimPoint {
  iter: number;
  theta: number;
  loss: number;
}

type Regime = 'converging' | 'damped' | 'boundary' | 'diverging';

function simulate(
  alpha: number,
  iterations: number,
  theta0: number,
  sigma: number,
  seed: number,
): SimPoint[] {
  const rand = mulberry32(seed);
  const points: SimPoint[] = [];
  let theta = theta0;
  const lossAt = (th: number) =>
    Math.min(LOSS_CLAMP, 0.5 * CURVATURE * (th - THETA_STAR) ** 2);

  points.push({ iter: 0, theta, loss: lossAt(theta) });
  for (let t = 1; t <= iterations; t++) {
    const noise = sigma > 0 ? sigma * gaussian(rand) : 0;
    const grad = CURVATURE * (theta - THETA_STAR) + noise;
    theta -= alpha * grad;
    theta = Math.max(-THETA_CLAMP, Math.min(THETA_CLAMP, theta));
    points.push({ iter: t, theta, loss: lossAt(theta) });
  }
  return points;
}

function classify(alpha: number): Regime {
  const factor = 1 - alpha * CURVATURE; // per-step contraction factor
  const rho = Math.abs(factor);
  const eps = 1e-9;
  if (rho > 1 + eps) return 'diverging';
  if (Math.abs(rho - 1) <= eps) return 'boundary';
  return factor < 0 ? 'damped' : 'converging';
}

const REGIME_UI: Record<
  Regime,
  { label: string; detail: string; classes: string }
> = {
  converging: {
    label: 'Converging',
    detail: 'Monotone decay toward the minimum',
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  damped: {
    label: 'Converging (oscillating)',
    detail: 'Overshoots each step but contracts',
    classes: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  boundary: {
    label: 'Marginal',
    detail: 'Bounces forever at the stability limit',
    classes: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  diverging: {
    label: 'Diverging',
    detail: 'Each step overshoots by more than it corrects',
    classes: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

/* -------------------------------------------------------------------------- */
/*  Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

function decimalsOf(n: number): number {
  const s = String(n);
  if (s.includes('e-')) return parseInt(s.split('e-')[1] ?? '0', 10);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

function formatParam(p: SimulationParameter, v: number): string {
  const d = Math.min(6, Math.max(decimalsOf(p.step), decimalsOf(p.min)));
  return v.toFixed(d);
}

function formatNum(v: number): string {
  if (!Number.isFinite(v)) return '∞';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e4 || a < 1e-2) return v.toExponential(2);
  return v.toFixed(a >= 100 ? 1 : 3);
}

function formatTick(v: number): string {
  if (!Number.isFinite(v)) return '';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e4 || a < 1e-2) return v.toExponential(0);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function clampToParam(p: SimulationParameter, v: number): number {
  const lo = Math.min(p.min, p.max);
  const hi = Math.max(p.min, p.max);
  return Math.max(lo, Math.min(hi, v));
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

export interface InteractiveDemoProps {
  config: InteractiveConfig;
}

type View = 'loss' | 'theta';

export default function InteractiveDemo({ config }: InteractiveDemoProps) {
  const { parameters } = config;

  const defaults = useMemo(() => {
    const d: Record<string, number> = {};
    for (const p of parameters) d[p.name] = clampToParam(p, p.default);
    return d;
  }, [parameters]);

  const [values, setValues] = useState<Record<string, number>>(defaults);
  const [view, setView] = useState<View>('loss');
  const [logScale, setLogScale] = useState(false);
  const [seed, setSeed] = useState(42);

  const setValue = useCallback((name: string, v: number) => {
    setValues((cur) => ({ ...cur, [name]: v }));
  }, []);

  const reset = useCallback(() => {
    setValues(defaults);
    setSeed(42);
  }, [defaults]);

  /* ---- Map the dynamic parameters onto model inputs ---------------------- */

  const roles = useMemo(() => {
    const map: Record<string, Role> = {};
    const taken = new Set<Role>();
    for (const p of parameters) {
      const r = roleOf(p);
      // First parameter wins each role; duplicates are shown but unused.
      if (r !== 'unused' && !taken.has(r)) {
        map[p.name] = r;
        taken.add(r);
      } else {
        map[p.name] = 'unused';
      }
    }
    return map;
  }, [parameters]);

  const valueFor = useCallback(
    (role: Role, fallback: number) => {
      const p = parameters.find((x) => roles[x.name] === role);
      return p ? (values[p.name] ?? fallback) : fallback;
    },
    [parameters, roles, values],
  );

  const alpha = valueFor('learning_rate', FALLBACK_LR);
  const iterations = Math.max(
    1,
    Math.round(valueFor('iterations', FALLBACK_ITERATIONS)),
  );
  const theta0 = valueFor('initial', FALLBACK_THETA0);
  const sigma = Math.max(0, valueFor('noise', FALLBACK_NOISE));

  const hasLR = parameters.some((p) => roles[p.name] === 'learning_rate');
  const hasIter = parameters.some((p) => roles[p.name] === 'iterations');
  const hasNoise = parameters.some((p) => roles[p.name] === 'noise');

  /* ---- Run the simulation ------------------------------------------------ */

  const data = useMemo(
    () => simulate(alpha, iterations, theta0, sigma, seed),
    [alpha, iterations, theta0, sigma, seed],
  );

  const regime = classify(alpha);
  const regimeUi = REGIME_UI[regime];
  const criticalAlpha = 2 / CURVATURE;

  const first = data[0];
  const last = data[data.length - 1];
  const reachIter = useMemo(() => {
    const target = first.loss * 0.01;
    const hit = data.find((p) => p.iter > 0 && p.loss <= target);
    return hit ? hit.iter : null;
  }, [data, first.loss]);

  const useLog = view === 'loss' && logScale;
  const chartData = useMemo(
    () =>
      data.map((p) => ({
        iter: p.iter,
        theta: p.theta,
        loss: useLog ? Math.max(p.loss, LOG_FLOOR) : p.loss,
      })),
    [data, useLog],
  );

  const diverged = last.loss >= LOSS_CLAMP || Math.abs(last.theta) >= THETA_CLAMP;

  /* ---- Render ------------------------------------------------------------ */

  return (
    <div className="space-y-6 text-neutral-900">
      {/* Status strip */}
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${regimeUi.classes}`}
        >
          {regime === 'diverging' ? (
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : regime === 'converging' ? (
            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {regimeUi.label}
        </span>
        <span className="text-xs text-neutral-500">{regimeUi.detail}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        {/* Controls ------------------------------------------------------- */}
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

          {parameters.length === 0 && (
            <p className="text-sm text-neutral-500">
              This paper defines no adjustable parameters, so the simulation
              runs with the default settings.
            </p>
          )}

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
                  <output
                    htmlFor={id}
                    className="font-mono text-sm tabular-nums text-neutral-900"
                  >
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
                  onChange={(e) => setValue(p.name, Number(e.target.value))}
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-neutral-200 accent-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                />
                <div className="mt-1 flex justify-between text-[11px] text-neutral-400">
                  <span>{formatParam(p, p.min)}</span>
                  <span
                    className={role === 'unused' ? 'text-amber-500/80' : ''}
                  >
                    {ROLE_HINT[role]}
                  </span>
                  <span>{formatParam(p, p.max)}</span>
                </div>
              </div>
            );
          })}

          {(!hasLR || !hasIter) && (
            <p className="rounded-md border border-neutral-200/80 bg-neutral-50 p-2.5 text-xs leading-relaxed text-neutral-500">
              {[
                !hasLR && `Learning rate fixed at ${FALLBACK_LR}`,
                !hasIter && `${FALLBACK_ITERATIONS} iterations`,
              ]
                .filter(Boolean)
                .join(' · ')}{' '}
              (not exposed by this paper&apos;s configuration).
            </p>
          )}

          {hasNoise && sigma > 0 && (
            <button
              type="button"
              onClick={() => setSeed((s) => s + 1)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-neutral-200 px-3 py-2 text-xs text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              Draw new noise sample
            </button>
          )}
        </div>

        {/* Chart ---------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Plot view"
              className="inline-flex rounded-md border border-neutral-200/80 bg-neutral-50 p-0.5"
            >
              {(
                [
                  ['loss', 'Loss J(θ)'],
                  ['theta', 'Parameter θ'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={view === key}
                  onClick={() => setView(key)}
                  className={`rounded px-3 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    view === key
                      ? 'bg-neutral-100 text-neutral-900'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {view === 'loss' && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-600">
                <input
                  type="checkbox"
                  checked={logScale}
                  onChange={(e) => setLogScale(e.target.checked)}
                  className="h-3.5 w-3.5 accent-neutral-800"
                />
                Log scale (y)
              </label>
            )}
          </div>

          <div className="rounded-lg border border-neutral-200/80 bg-white p-3 sm:p-4">
            <div
              className="h-80 w-full"
              role="img"
              aria-label={`${
                view === 'loss' ? 'Loss' : 'Parameter'
              } versus iteration. Regime: ${regimeUi.label}. Final loss ${formatNum(
                last.loss,
              )}.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chartData}
                  margin={{ top: 8, right: 16, bottom: 24, left: 8 }}
                >
                  <CartesianGrid stroke="#e5e5e5" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="iter"
                    type="number"
                    domain={[0, iterations]}
                    stroke="#a3a3a3"
                    tick={{ fill: '#737373', fontSize: 12 }}
                    label={{
                      value: 'Iteration t',
                      position: 'insideBottom',
                      offset: -12,
                      fill: '#737373',
                      fontSize: 12,
                    }}
                  />
                  <YAxis
                    stroke="#a3a3a3"
                    width={64}
                    tick={{ fill: '#737373', fontSize: 12 }}
                    tickFormatter={formatTick}
                    scale={useLog ? 'log' : 'linear'}
                    domain={
                      view === 'loss'
                        ? useLog
                          ? [LOG_FLOOR, 'auto']
                          : [0, 'auto']
                        : ['auto', 'auto']
                    }
                    allowDataOverflow={useLog}
                    label={{
                      value: view === 'loss' ? 'Loss J(θ)' : 'θ',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#737373',
                      fontSize: 12,
                      style: { textAnchor: 'middle' },
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: '#ffffff',
                      border: '1px solid #e5e5e5',
                      borderRadius: 8,
                      color: '#262626',
                      fontSize: 12,
                    }}
                    labelStyle={{ color: '#525252' }}
                    labelFormatter={(l) => `Iteration ${l}`}
                    formatter={(v: any) => [
                      formatNum(typeof v === 'number' ? v : Number(v) || 0),
                      view === 'loss' ? 'J(θ)' : 'θ',
                    ]}
                  />
                  {view === 'theta' && (
                    <ReferenceLine
                      y={THETA_STAR}
                      stroke="#059669"
                      strokeDasharray="5 4"
                      label={{
                        value: `θ* = ${THETA_STAR}`,
                        position: 'insideTopRight',
                        fill: '#047857',
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey={view}
                    stroke={view === 'loss' ? '#262626' : '#737373'}
                    strokeWidth={2}
                    dot={iterations <= 60 ? { r: 2.5 } : false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {diverged && (
            <p className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-800">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              The iterates grew past the numerical display limit and were
              clamped. Lower α below {formatNum(criticalAlpha)} to restore
              convergence.
            </p>
          )}

          {/* Stats */}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Final loss J(θ_T)', formatNum(last.loss)],
              ['Final θ_T', formatNum(last.theta)],
              [`Critical α (2/L, L=${CURVATURE})`, formatNum(criticalAlpha)],
              [
                'Iterations to 1% of J₀',
                reachIter === null ? 'not reached' : String(reachIter),
              ],
            ].map(([k, v]) => (
              <div
                key={k}
                className="rounded-md border border-neutral-200/80 bg-white px-3 py-2.5"
              >
                <dt className="text-[11px] leading-tight text-neutral-500">{k}</dt>
                <dd className="mt-1 font-mono text-sm tabular-nums text-neutral-900">
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Assumptions & limitations ------------------------------------------ */}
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
          This widget does not re-run the paper&apos;s experiments. It
          simulates a deliberately simple stand-in model so you can build
          intuition for how the paper&apos;s parameters interact.
        </p>
        <ul className="max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-neutral-700 marker:text-neutral-600">
          <li>
            <span className="text-neutral-900">Quadratic objective.</span> The
            loss is J(θ) = ½·L·(θ − θ*)² with L = {CURVATURE} and θ* ={' '}
            {THETA_STAR}: one parameter, convex, a single global minimum.
          </li>
          <li>
            <span className="text-neutral-900">Plain gradient descent.</span> Each
            step applies θ ← θ − α·∇J(θ). For this objective the error shrinks
            by a factor (1 − αL) per step, so it converges only when 0 &lt; α
            &lt; 2/L = {formatNum(criticalAlpha)}; above 1/L = {formatNum(1 / CURVATURE)}{' '}
            it overshoots and oscillates.
          </li>
          <li>
            <span className="text-neutral-900">Gaussian gradient noise.</span>{' '}
            {hasNoise
              ? 'The noise parameter adds zero-mean Gaussian noise of standard deviation σ to every gradient, a rough proxy for minibatch sampling. Loss then plateaus at a noise floor that grows with α and σ instead of reaching zero.'
              : 'This paper exposes no noise parameter, so gradients are exact.'}{' '}
            The noise is seeded, so the curve is reproducible while you drag
            sliders.
          </li>
          <li>
            <span className="text-neutral-900">Not captured.</span> Real models
            have many parameters, non-constant curvature, non-convex landscapes,
            momentum or adaptive optimizers, and learning-rate schedules. The
            critical α here is specific to L = {CURVATURE} and will differ in
            the paper&apos;s actual setting.
          </li>
          <li>
            <span className="text-neutral-900">Parameter mapping.</span> Sliders
            are matched to model inputs by name (learning rate, iterations,
            noise, initial value). Any other parameter from the paper is shown
            but does not affect this model.
          </li>
        </ul>
      </section>
    </div>
  );
}