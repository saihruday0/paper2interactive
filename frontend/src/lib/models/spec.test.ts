import { describe, expect, it } from "vitest";

import type { SimulationParameter } from "@/types/paper";
import { guessRole, resolveRoles, validateModelSpec } from "./spec";

const param = (over: Partial<SimulationParameter> = {}): SimulationParameter => ({
  name: "p",
  label: "P",
  min: 0,
  max: 1,
  default: 0.5,
  step: 0.1,
  ...over,
});

const params = [
  param({ name: "lr", label: "Learning Rate", role: "learning_rate" }),
  param({ name: "iters", label: "Iterations", role: "iterations" }),
];

const good = {
  model_type: "linear_regression",
  equation_text: "y = w x + b",
  data: { n_points: 60, noise: 0.5, seed: 42, true_slope: 2, true_intercept: 1, separation: 2 },
  assumptions: ["a"],
  limitations: ["l"],
  source: null,
  diagrams: [{ kind: "regression_fit", section_index: 1, caption: "c", alt_text: "alt" }],
};

describe("validateModelSpec", () => {
  it("accepts a valid spec", () => {
    const spec = validateModelSpec(good, params, 3);
    expect(spec?.model_type).toBe("linear_regression");
    expect(spec?.diagrams).toHaveLength(1);
  });

  it.each([
    ["null", null],
    ["a string", "linear_regression"],
    ["an array", []],
    ["unknown type", { ...good, model_type: "neural_net" }],
    ["code as type", { ...good, model_type: "alert(1)" }],
    ["empty equation", { ...good, equation_text: "  " }],
    ["non-string equation", { ...good, equation_text: 5 }],
    ["too many points", { ...good, data: { ...good.data, n_points: 1e6 } }],
    ["NaN noise", { ...good, data: { ...good.data, noise: NaN } }],
    ["negative noise", { ...good, data: { ...good.data, noise: -1 } }],
    ["string seed", { ...good, data: { ...good.data, seed: "42" } }],
  ])("rejects %s", (_name, raw) => {
    expect(validateModelSpec(raw, params, 3)).toBeNull();
  });

  it("data models need learning_rate and iterations sliders; quadratic does not", () => {
    const only = [params[0]];
    expect(validateModelSpec(good, only, 3)).toBeNull();
    expect(validateModelSpec({ ...good, model_type: "logistic_classification" }, [], 3)).toBeNull();
    expect(validateModelSpec({ ...good, model_type: "quadratic_gd" }, [], 3)).not.toBeNull();
  });

  it("rejects a required slider whose range is invalid", () => {
    const bad = [params[0], param({ name: "iters", role: "iterations", min: 5, max: 5 })];
    expect(validateModelSpec(good, bad, 3)).toBeNull();
  });

  it("drops bad diagrams but keeps the spec", () => {
    const spec = validateModelSpec(
      {
        ...good,
        diagrams: [
          { kind: "pie", section_index: 0, caption: "c", alt_text: "a" },
          { kind: "regression_fit", section_index: 9, caption: "c", alt_text: "a" },
          { kind: "regression_fit", section_index: 0, caption: "c", alt_text: "" },
          { kind: "regression_fit", section_index: 2, caption: "c", alt_text: "a" },
        ],
      },
      params,
      3,
    );
    expect(spec?.diagrams.map((d) => d.section_index)).toEqual([2]);
  });

  it("fills data defaults when data is missing and tolerates non-array lists", () => {
    const spec = validateModelSpec(
      { ...good, data: undefined, assumptions: "x", limitations: null },
      params,
      3,
    );
    expect(spec?.data.n_points).toBe(60);
    expect(spec?.assumptions).toEqual([]);
    expect(spec?.limitations).toEqual([]);
  });
});

describe("slider roles", () => {
  it("guesses a role from name/label for legacy papers", () => {
    expect(guessRole(param({ name: "alpha", label: "Learning Rate (α)" }))).toBe("learning_rate");
    expect(guessRole(param({ name: "T", label: "Iterations" }))).toBe("iterations");
    expect(guessRole(param({ name: "mystery", label: "Mystery" }))).toBe("unused");
  });

  it("explicit roles beat name guessing", () => {
    const roles = resolveRoles([
      param({ name: "mystery", label: "Mystery", role: "learning_rate" }),
      param({ name: "lr", label: "Learning Rate" }),
    ]);
    expect(roles.mystery).toBe("learning_rate");
    expect(roles.lr).toBe("unused"); // the role is already taken
  });
});
