/**
 * Two-class logistic regression on 2-D toy data, fitted by batch gradient descent.
 * Loss: mean log-loss + (λ/2)·(w1² + w2²). Class 0 and 1 are Gaussian blobs.
 */
import { gaussian, mulberry32 } from "./rng";

export interface LabeledPoint {
  x1: number;
  x2: number;
  label: 0 | 1;
}

export interface LogisticInputs {
  learningRate: number;
  iterations: number;
  /** Spread (std-dev) of each class blob. */
  noise: number;
  nPoints: number;
  regularization: number;
  seed: number;
  /** Distance between the two blob centres along each axis. */
  separation: number;
}

export interface LogisticResult {
  points: LabeledPoint[];
  curve: { iter: number; loss: number }[];
  /** Parameters after iteration 0..T (same length as `curve`), for animation. */
  trajectory: { w1: number; w2: number; b: number }[];
  w1: number;
  w2: number;
  b: number;
  finalLoss: number;
  accuracy: number;
  status: "converged" | "converging";
}

export function makeBlobs(inp: LogisticInputs): LabeledPoint[] {
  const rand = mulberry32(inp.seed);
  const n = Math.max(2, Math.round(inp.nPoints));
  const half = inp.separation / 2;
  const pts: LabeledPoint[] = [];
  for (let i = 0; i < n; i++) {
    const label = (i % 2) as 0 | 1;
    const c = label === 1 ? half : -half;
    pts.push({
      x1: c + inp.noise * gaussian(rand),
      x2: c + inp.noise * gaussian(rand),
      label,
    });
  }
  return pts;
}

const sigmoid = (z: number) =>
  z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));

function lossOf(pts: LabeledPoint[], w1: number, w2: number, b: number, lambda: number) {
  let s = 0;
  for (const p of pts) {
    const z = w1 * p.x1 + w2 * p.x2 + b;
    // log(1 + e^z) - y·z, written to avoid overflow.
    s += Math.max(z, 0) + Math.log1p(Math.exp(-Math.abs(z))) - p.label * z;
  }
  return s / pts.length + 0.5 * lambda * (w1 * w1 + w2 * w2);
}

export function runLogistic(inp: LogisticInputs): LogisticResult {
  const pts = makeBlobs(inp);
  const n = pts.length;
  const lambda = Math.max(0, inp.regularization);
  const T = Math.max(1, Math.round(inp.iterations));

  let w1 = 0;
  let w2 = 0;
  let b = 0;
  const curve = [{ iter: 0, loss: lossOf(pts, w1, w2, b, lambda) }];
  const trajectory = [{ w1, w2, b }];
  for (let t = 1; t <= T; t++) {
    let g1 = lambda * w1;
    let g2 = lambda * w2;
    let gb = 0;
    for (const p of pts) {
      const r = sigmoid(w1 * p.x1 + w2 * p.x2 + b) - p.label;
      g1 += (r * p.x1) / n;
      g2 += (r * p.x2) / n;
      gb += r / n;
    }
    w1 -= inp.learningRate * g1;
    w2 -= inp.learningRate * g2;
    b -= inp.learningRate * gb;
    curve.push({ iter: t, loss: lossOf(pts, w1, w2, b, lambda) });
    trajectory.push({ w1, w2, b });
  }

  let correct = 0;
  for (const p of pts) {
    if ((w1 * p.x1 + w2 * p.x2 + b > 0 ? 1 : 0) === p.label) correct++;
  }

  // "Converged" when the loss barely moved over the last tenth of the run.
  const last = curve[curve.length - 1].loss;
  const earlier = curve[Math.max(0, curve.length - 1 - Math.ceil(T / 10))].loss;
  const status = Math.abs(earlier - last) <= 1e-3 * Math.max(1, Math.abs(last))
    ? "converged"
    : "converging";

  return { points: pts, curve, trajectory, w1, w2, b, finalLoss: last, accuracy: correct / n, status };
}
