import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { runLinear, type LinearInputs } from "./linearRegression";
import { runLogistic, type LogisticInputs } from "./logistic";

const linear: LinearInputs = {
  learningRate: 0.1,
  iterations: 200,
  noise: 0.3,
  nPoints: 60,
  regularization: 0,
  seed: 42,
  trueSlope: 2,
  trueIntercept: 1,
};

const logistic: LogisticInputs = {
  learningRate: 0.5,
  iterations: 200,
  noise: 0.5,
  nPoints: 80,
  regularization: 0,
  seed: 42,
  separation: 3,
};

describe("linear regression model", () => {
  it("is deterministic for a given seed and changes with another", () => {
    expect(runLinear(linear)).toEqual(runLinear(linear));
    expect(runLinear({ ...linear, seed: 7 }).points).not.toEqual(runLinear(linear).points);
  });

  it("recovers the true line and converges at a sensible learning rate", () => {
    const r = runLinear(linear);
    expect(r.status).toBe("converged");
    expect(r.w).toBeCloseTo(2, 0);
    expect(r.b).toBeCloseTo(1, 0);
    expect(r.finalLoss).toBeCloseTo(r.optimalLoss, 1);
    expect(r.curve).toHaveLength(linear.iterations + 1);
  });

  it("loss decreases monotonically for a small learning rate", () => {
    const { curve } = runLinear({ ...linear, learningRate: 0.05 });
    for (let i = 1; i < curve.length; i++) {
      expect(curve[i].loss).toBeLessThanOrEqual(curve[i - 1].loss + 1e-12);
    }
  });

  it("diverges, stays finite and keeps its length when the learning rate is too large", () => {
    const r = runLinear({ ...linear, learningRate: 2 });
    expect(r.status).toBe("diverging");
    expect(Number.isFinite(r.finalLoss)).toBe(true);
    expect(r.curve).toHaveLength(linear.iterations + 1);
  });

  it("reports 'converging' when too few iterations are run", () => {
    expect(runLinear({ ...linear, iterations: 2, learningRate: 0.01 }).status).toBe("converging");
  });

  it("regularisation shrinks the slope", () => {
    const plain = runLinear(linear);
    const ridge = runLinear({ ...linear, regularization: 5, iterations: 400 });
    expect(Math.abs(ridge.w)).toBeLessThan(Math.abs(plain.w));
  });

  it("handles zero noise and tiny inputs without NaN", () => {
    const r = runLinear({ ...linear, noise: 0, nPoints: 2, iterations: 1 });
    expect(r.curve.every((c) => Number.isFinite(c.loss))).toBe(true);
  });
});

describe("logistic classification model", () => {
  it("is deterministic for a given seed", () => {
    expect(runLogistic(logistic)).toEqual(runLogistic(logistic));
  });

  it("separates well-separated classes and the loss falls", () => {
    const r = runLogistic(logistic);
    expect(r.accuracy).toBeGreaterThan(0.9);
    expect(r.finalLoss).toBeLessThan(r.curve[0].loss);
    expect(r.curve[0].loss).toBeCloseTo(Math.log(2), 6);
  });

  it("accuracy drops when the classes overlap", () => {
    const easy = runLogistic(logistic);
    const hard = runLogistic({ ...logistic, separation: 0.2, noise: 2 });
    expect(hard.accuracy).toBeLessThan(easy.accuracy);
  });

  it("a larger learning rate reaches a lower loss in the same iterations", () => {
    const slow = runLogistic({ ...logistic, learningRate: 0.01, iterations: 50 });
    const fast = runLogistic({ ...logistic, learningRate: 1, iterations: 50 });
    expect(fast.finalLoss).toBeLessThan(slow.finalLoss);
  });

  it("stays finite for extreme learning rates", () => {
    const r = runLogistic({ ...logistic, learningRate: 1000 });
    expect(r.curve.every((c) => Number.isFinite(c.loss))).toBe(true);
  });
});

describe("safety", () => {
  it("never uses eval or Function in the model or spec code", () => {
    const dirs = [__dirname, path.resolve(__dirname, "../../components")];
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) {
          const src = readFileSync(full, "utf8");
          if (/\beval\s*\(|new\s+Function\s*\(|\bFunction\s*\(/.test(src)) offenders.push(full);
        }
      }
    };
    dirs.forEach(walk);
    expect(offenders).toEqual([]);
  });
});
