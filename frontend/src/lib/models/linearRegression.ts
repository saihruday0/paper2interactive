/**
 * Linear regression y = w·x + b fitted by batch gradient descent on toy data.
 * Loss: (1/2n)·Σ(w·x + b − y)² + (λ/2)·w².
 */
import { gaussian, mulberry32 } from "./rng";

export interface Point2 {
  x: number;
  y: number;
}

export interface LinearInputs {
  learningRate: number;
  iterations: number;
  /** Std-dev of the noise added to y when the data is generated. */
  noise: number;
  nPoints: number;
  /** L2 penalty λ on the slope. */
  regularization: number;
  seed: number;
  trueSlope: number;
  trueIntercept: number;
}

export type FitStatus = "converged" | "converging" | "diverging";

export interface LinearResult {
  points: Point2[];
  /** Loss at iteration 0..T. */
  curve: { iter: number; loss: number }[];
  w: number;
  b: number;
  finalLoss: number;
  /** Parameters after iteration 0..T (same length as `curve`), for animation. */
  trajectory: { w: number; b: number }[];
  /** Loss of the closed-form optimum, the floor gradient descent approaches. */
  optimalLoss: number;
  status: FitStatus;
}

const BLOW_UP = 1e8;
const X_RANGE = 3;

export function makeLinearData(inp: LinearInputs): Point2[] {
  const rand = mulberry32(inp.seed);
  const n = Math.max(2, Math.round(inp.nPoints));
  const pts: Point2[] = [];
  for (let i = 0; i < n; i++) {
    const x = (rand() * 2 - 1) * X_RANGE;
    const noise = inp.noise > 0 ? inp.noise * gaussian(rand) : 0;
    pts.push({ x, y: inp.trueSlope * x + inp.trueIntercept + noise });
  }
  return pts;
}

function lossOf(pts: Point2[], w: number, b: number, lambda: number): number {
  let s = 0;
  for (const p of pts) {
    const r = w * p.x + b - p.y;
    s += r * r;
  }
  return s / (2 * pts.length) + 0.5 * lambda * w * w;
}

export function runLinear(inp: LinearInputs): LinearResult {
  const pts = makeLinearData(inp);
  const n = pts.length;
  const lambda = Math.max(0, inp.regularization);
  const T = Math.max(1, Math.round(inp.iterations));

  let w = 0;
  let b = 0;
  const curve: { iter: number; loss: number }[] = [
    { iter: 0, loss: lossOf(pts, w, b, lambda) },
  ];
  const trajectory = [{ w, b }];
  for (let t = 1; t <= T; t++) {
    let gw = lambda * w;
    let gb = 0;
    for (const p of pts) {
      const r = w * p.x + b - p.y;
      gw += (r * p.x) / n;
      gb += r / n;
    }
    w -= inp.learningRate * gw;
    b -= inp.learningRate * gb;
    let loss = lossOf(pts, w, b, lambda);
    if (!Number.isFinite(loss) || loss > BLOW_UP) {
      loss = BLOW_UP;
      w = Math.max(-BLOW_UP, Math.min(BLOW_UP, Number.isFinite(w) ? w : 0));
      b = Math.max(-BLOW_UP, Math.min(BLOW_UP, Number.isFinite(b) ? b : 0));
      curve.push({ iter: t, loss });
      trajectory.push({ w, b });
      // Stay clamped for the remaining iterations so the plot keeps its length.
      for (let k = t + 1; k <= T; k++) {
        curve.push({ iter: k, loss });
        trajectory.push({ w, b });
      }
      break;
    }
    curve.push({ iter: t, loss });
    trajectory.push({ w, b });
  }

  // Closed-form ridge optimum.
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  const sxx = pts.reduce((s, p) => s + p.x * p.x, 0) / n;
  const sxy = pts.reduce((s, p) => s + p.x * p.y, 0) / n;
  const wOpt = (sxy - mx * my) / (sxx - mx * mx + lambda);
  const bOpt = my - wOpt * mx;
  const optimalLoss = lossOf(pts, wOpt, bOpt, lambda);

  const first = curve[0].loss;
  const finalLoss = curve[curve.length - 1].loss;
  let status: FitStatus;
  if (finalLoss >= BLOW_UP || finalLoss > first * 10) status = "diverging";
  else if (finalLoss - optimalLoss <= 0.05 * Math.max(first - optimalLoss, 0) + 1e-9)
    status = "converged";
  else status = "converging";

  return { points: pts, curve, trajectory, w, b, finalLoss, optimalLoss, status };
}
