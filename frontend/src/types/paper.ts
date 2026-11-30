/**
 * TypeScript interfaces mirroring the backend Pydantic schemas
 * (backend/app/schemas.py). Field names are intentionally snake_case
 * to match the JSON returned by the FastAPI endpoints exactly.
 */

/** Mirrors schemas.LevelOut / PrerequisitesOut (feature 14). */
export type ReadingLevel = "beginner" | "student" | "expert";

export interface LevelOut {
  level: ReadingLevel;
  summaries: string[];
  source: "llm" | "mock" | "stored";
}

export interface PrerequisitesOut {
  visual: unknown | null; // validated with validateVisual before rendering
  source: "llm" | "mock";
}

/** Mirrors schemas.AskResponse (feature 13). */
export interface AskResponse {
  answer: string;
  citations: SourceRef[];
  /** False when the answer is the "Not in the paper." refusal. */
  answered: boolean;
  source: "llm" | "mock";
}

export interface AskTurn {
  question: string;
  answer: string;
}

/** Mirrors schemas.SourceRef. `quote` and `page_number` come from the PDF parser. */
export interface SourceRef {
  /** 1-indexed page the quote was found on (a best guess when not verified). */
  page_number: number;
  /** Verbatim sentence span from the parser's text (whitespace collapsed). */
  quote: string;
  /** Index into `PaperResponse.sections` whose text contains the quote, if known. */
  section_index: number | null;
  /** False when the quote could not be matched verbatim in the PDF text. */
  verified: boolean;
}

export interface PaperSection {
  section_name: string;
  summary: string;
  grounded_text: string;
  /** 1-indexed page of the source PDF this section is grounded in. */
  page_number: number;
  source?: SourceRef | null;
}

/** One symbol of the core equation. No meaning/source = "not defined in paper". */
export interface EquationSymbol {
  symbol: string;
  meaning?: string | null;
  source?: SourceRef | null;
}

export interface Methodology {
  problem_formulation: string;
  core_equation_or_rule: string;
  assumptions: string[];
  problem_source?: SourceRef | null;
  equation_source?: SourceRef | null;
  /** Parallel to `assumptions`; null where no source was found. */
  assumption_sources?: (SourceRef | null)[];
  /** KaTeX-compatible LaTeX for the equation, when the backend produced one. */
  equation_latex?: string | null;
  symbols?: EquationSymbol[];
}

export interface PaperFigure {
  id: number;
  kind: "figure" | "table";
  /** e.g. "Figure 2"; empty for an uncaptioned embedded image. */
  label: string;
  caption: string;
  page_number: number;
  section_index: number | null;
}

export interface SimulationParameter {
  name: string;
  label: string;
  min: number;
  max: number;
  default: number;
  step: number;
  source?: SourceRef | null;
  /** Model input this slider drives; absent = guessed from name/label. */
  role?: ParamRole | null;
}

export type ModelType =
  | "quadratic_gd"
  | "linear_regression"
  | "logistic_classification";
export type ParamRole =
  | "learning_rate"
  | "iterations"
  | "noise"
  | "initial_value"
  | "regularization"
  | "n_points";
export type DiagramKind =
  | "loss_landscape"
  | "regression_fit"
  | "decision_boundary";

/** Mirrors schemas.DataSpec: toy-data generator settings (numbers only). */
export interface DataSpec {
  n_points: number;
  noise: number;
  seed: number;
  true_slope: number;
  true_intercept: number;
  separation: number;
}

/** Mirrors schemas.DiagramSpec. `alt_text` is the text alternative. */
export interface DiagramSpec {
  kind: DiagramKind;
  section_index: number;
  caption: string;
  alt_text: string;
}

/** Mirrors schemas.ModelSpec: declarative; the UI never executes it as code. */
export interface ModelSpec {
  model_type: ModelType;
  equation_text: string;
  data: DataSpec;
  assumptions: string[];
  limitations: string[];
  source?: SourceRef | null;
  diagrams: DiagramSpec[];
}

export interface InteractiveConfig {
  simulation_type: string; // e.g. "parameter_sweep"
  title: string;
  description: string;
  parameters: SimulationParameter[];
  /** Absent or invalid: the UI shows the generic stand-in model with a notice. */
  model_spec?: ModelSpec | null;
}

export type VisualKind =
  | "pipeline"
  | "architecture"
  | "concept_map"
  | "timeline"
  | "before_after";

export interface VisualNode {
  id: string;
  label: string;
  detail?: string | null;
  /** Layer (architecture), time label (timeline) or before/after. */
  group?: string | null;
  source?: SourceRef | null;
  /** Prerequisite maps: "general" = background knowledge, never has a source. */
  origin?: "paper" | "general" | null;
}

export interface VisualEdge {
  from_id: string;
  to_id: string;
  label?: string | null;
}

/** Mirrors schemas.VisualExplanation: data only, rendered as SVG, never executed. */
export interface VisualExplanation {
  kind: VisualKind;
  title: string;
  caption: string;
  alt_text: string;
  section_index: number;
  /** "outline" = built from section headings, not the paper's method. */
  origin: "llm" | "outline";
  nodes: VisualNode[];
  edges: VisualEdge[];
}

export interface PaperResponse {
  paper_id: string;
  title: string;
  authors: string[];
  abstract: string;
  sections: PaperSection[];
  methodology: Methodology;
  interactive_config: InteractiveConfig;
  /** Absent on papers stored before feature 10; empty when no diagram fits. */
  visuals?: VisualExplanation[];
  /** Figures and tables cut from the PDF; absent on older papers. */
  figures?: PaperFigure[];
}
export type SectionStatus = "pending" | "running" | "done" | "failed";
export type PaperStatus = "processing" | "complete" | "failed";

export interface SectionProgress {
  index: number;
  section_name: string;
  page_number: number;
  status: SectionStatus;
  error: string | null;
}

/** Mirrors schemas.PaperProgress: returned by upload and the status endpoint. */
export interface PaperProgress {
  paper_id: string;
  status: PaperStatus;
  error: string | null;
  sections: SectionProgress[];
}

/** Mirrors schemas.PaperSummary: one row of GET /api/papers. */
export interface PaperSummary {
  paper_id: string;
  title: string;
  authors: string[];
  page_count: number;
  status: PaperStatus;
  created_at: number;
  sections_done: number;
  sections_total: number;
}

/* ------------------------- Understanding analytics ------------------------- */

export type QuizPhase = "pre" | "post";
export type ConceptStatus = "understood" | "weak" | "untested";

/** Mirrors schemas.QuizQuestionPublic: no answer and no quote until submitted. */
export interface QuizQuestion {
  id: string;
  concept: string;
  prompt: string;
  choices: string[];
  source_page: number;
}

export interface QuizOut {
  paper_id: string;
  phase: QuizPhase;
  source: "llm" | "mock";
  questions: QuizQuestion[];
}

export interface QuizQuestionResult {
  question_id: string;
  concept: string;
  prompt: string;
  chosen_index: number | null;
  correct_index: number;
  correct: boolean;
  source: SourceRef;
}

export interface QuizAttemptOut {
  attempt_id: number;
  paper_id: string;
  phase: QuizPhase;
  score: number;
  correct: number;
  total: number;
  results: QuizQuestionResult[];
}

export interface ExplainPrompt {
  id: string;
  concept: string;
  prompt: string;
  source: SourceRef;
}

export interface ExplainGrade {
  attempt_id: number;
  prompt_id: string;
  concept: string;
  score: number;
  feedback: string;
  evidence: SourceRef | null;
  graded_by: "llm" | "mock";
}

export interface ConceptAnalytics {
  concept: string;
  pre_score: number | null;
  post_score: number | null;
  explain_score: number | null;
  status: ConceptStatus;
}

export interface AnalyticsOut {
  paper_id: string;
  pre_score: number | null;
  post_score: number | null;
  pre_attempts: number;
  post_attempts: number;
  explain_attempts: number;
  concepts: ConceptAnalytics[];
}

/* ------------------------------ Compare papers ------------------------------ */

export interface Facet {
  statement: string;
  source: SourceRef;
}

/** null means "not stated in paper". */
export interface PaperFacets {
  problem: Facet | null;
  method: Facet | null;
  results: Facet | null;
  limitations: Facet | null;
}

export interface ComparisonPaper {
  paper_id: string;
  title: string;
  authors: string[];
  facets: PaperFacets;
  source: "llm" | "mock";
}

export interface ComparisonOut {
  papers: ComparisonPaper[];
}

/* ----------------------------- Similar papers ------------------------------ */

export interface SimilarPaper {
  title: string;
  authors: string[];
  year: number | null;
  url: string;
}

export interface SimilarPapersOut {
  paper_id: string;
  status: "ok" | "unmatched" | "unavailable";
  /** Short explanation shown when status is not "ok". */
  message: string;
  papers: SimilarPaper[];
}

/** Mirrors schemas.BulkDeleteOut (POST /papers/delete). */
export interface BulkDeleteOut {
  deleted: string[];
  not_found: string[];
}
