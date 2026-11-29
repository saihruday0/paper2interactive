/**
 * Validation of the backend's model spec and slider-role resolution.
 *
 * The spec is plain data: a model type picked from a fixed list plus numbers.
 * Nothing in it is ever evaluated as code, so there is no eval / Function here.
 */
import type {
  DataSpec,
  DiagramKind,
  DiagramSpec,
  ModelSpec,
  ModelType,
  ParamRole,
  SimulationParameter,
} from "@/types/paper";

export const MODEL_TYPES: readonly ModelType[] = [
  "quadratic_gd",
  "linear_regression",
  "logistic_classification",
];
export const PARAM_ROLES: readonly ParamRole[] = [
  "learning_rate",
  "iterations",
  "noise",
  "initial_value",
  "regularization",
  "n_points",
];
export const DIAGRAM_KINDS: readonly DiagramKind[] = [
  "loss_landscape",
  "regression_fit",
  "decision_boundary",
];

export const DEFAULT_DATA: DataSpec = {
  n_points: 60,
  noise: 0.5,
  seed: 42,
  true_slope: 2,
  true_intercept: 1,
  separation: 2,
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const num = (v: unknown, lo: number, hi: number, fallback: number): number | null => {
  if (v === undefined || v === null) return fallback;
  return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
};

const strings = (v: unknown, max: number): string[] =>
  Array.isArray(v)
    ? v.filter((s): s is string => typeof s === "string" && s.trim() !== "").slice(0, max)
    : [];

function validateData(raw: unknown): DataSpec | null {
  if (raw === undefined || raw === null) return { ...DEFAULT_DATA };
  if (!isRecord(raw)) return null;
  const n = num(raw.n_points, 10, 500, DEFAULT_DATA.n_points);
  const noise = num(raw.noise, 0, 10, DEFAULT_DATA.noise);
  const seed = num(raw.seed, -1e9, 1e9, DEFAULT_DATA.seed);
  const slope = num(raw.true_slope, -10, 10, DEFAULT_DATA.true_slope);
  const icpt = num(raw.true_intercept, -10, 10, DEFAULT_DATA.true_intercept);
  const sep = num(raw.separation, 0.01, 10, DEFAULT_DATA.separation);
  if ([n, noise, seed, slope, icpt, sep].some((x) => x === null)) return null;
  return {
    n_points: Math.round(n!),
    noise: noise!,
    seed: Math.round(seed!),
    true_slope: slope!,
    true_intercept: icpt!,
    separation: sep!,
  };
}

/** Returns a cleaned spec, or null when it is unusable (UI then shows the generic model). */
export function validateModelSpec(
  raw: unknown,
  parameters: SimulationParameter[],
  sectionCount: number,
): ModelSpec | null {
  if (!isRecord(raw)) return null;
  const type = raw.model_type;
  if (typeof type !== "string" || !(MODEL_TYPES as readonly string[]).includes(type)) return null;
  if (typeof raw.equation_text !== "string" || raw.equation_text.trim() === "") return null;

  const data = validateData(raw.data);
  if (!data) return null;

  if (type !== "quadratic_gd") {
    const roles = new Set<string>();
    for (const p of parameters) {
      if (
        p.role &&
        Number.isFinite(p.min) &&
        Number.isFinite(p.max) &&
        p.min < p.max
      ) {
        roles.add(p.role);
      }
    }
    if (!roles.has("learning_rate") || !roles.has("iterations")) return null;
  }

  const diagrams: DiagramSpec[] = [];
  if (Array.isArray(raw.diagrams)) {
    for (const d of raw.diagrams) {
      if (
        isRecord(d) &&
        typeof d.kind === "string" &&
        (DIAGRAM_KINDS as readonly string[]).includes(d.kind) &&
        typeof d.section_index === "number" &&
        Number.isInteger(d.section_index) &&
        d.section_index >= 0 &&
        d.section_index < sectionCount &&
        typeof d.caption === "string" &&
        d.caption.trim() !== "" &&
        typeof d.alt_text === "string" &&
        d.alt_text.trim() !== ""
      ) {
        diagrams.push({
          kind: d.kind as DiagramKind,
          section_index: d.section_index,
          caption: d.caption,
          alt_text: d.alt_text,
        });
      }
    }
  }

  return {
    model_type: type as ModelType,
    equation_text: raw.equation_text,
    data,
    assumptions: strings(raw.assumptions, 5),
    limitations: strings(raw.limitations, 5),
    source: (raw.source as ModelSpec["source"]) ?? null,
    diagrams: diagrams.slice(0, 2),
  };
}

/* -------------------------------------------------------------------------- */
/*  Slider roles                                                               */
/* -------------------------------------------------------------------------- */

export type Role = ParamRole | "unused";

/** Name/label guess, used only for papers stored before explicit roles existed. */
export function guessRole(p: SimulationParameter): Role {
  const key = `${p.name} ${p.label}`.toLowerCase();
  if (/learning|\blr\b|alpha|α|\beta\b|η|step[_ ]?size/.test(key)) return "learning_rate";
  if (/iter|epoch|steps?\b|n_?steps/.test(key)) return "iterations";
  if (/noise|sigma|σ|std|stochastic|variance/.test(key)) return "noise";
  if (/init|theta_?0|θ_?0|start/.test(key)) return "initial_value";
  return "unused";
}

/** parameter name -> role. The first parameter claiming a role wins; the rest are unused. */
export function resolveRoles(parameters: SimulationParameter[]): Record<string, Role> {
  const map: Record<string, Role> = {};
  const taken = new Set<Role>();
  for (const p of parameters) {
    const explicit = p.role && (PARAM_ROLES as readonly string[]).includes(p.role) ? p.role : null;
    const r: Role = explicit ?? guessRole(p);
    if (r !== "unused" && !taken.has(r)) {
      map[p.name] = r;
      taken.add(r);
    } else {
      map[p.name] = "unused";
    }
  }
  return map;
}

export function valueForRole(
  parameters: SimulationParameter[],
  roles: Record<string, Role>,
  values: Record<string, number>,
  role: ParamRole,
  fallback: number,
): number {
  const p = parameters.find((x) => roles[x.name] === role);
  return p ? (values[p.name] ?? fallback) : fallback;
}
