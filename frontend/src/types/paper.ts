/**
 * TypeScript interfaces mirroring the backend Pydantic schemas
 * (backend/app/schemas.py). Field names are intentionally snake_case
 * to match the JSON returned by the FastAPI endpoints exactly.
 */

export interface PaperSection {
  section_name: string;
  summary: string;
  grounded_text: string;
  /** 1-indexed page of the source PDF this section is grounded in. */
  page_number: number;
}

export interface Methodology {
  problem_formulation: string;
  core_equation_or_rule: string;
  assumptions: string[];
}

export interface SimulationParameter {
  name: string;
  label: string;
  min: number;
  max: number;
  default: number;
  step: number;
}

export interface InteractiveConfig {
  simulation_type: string; // e.g. "parameter_sweep"
  title: string;
  description: string;
  parameters: SimulationParameter[];
}

export interface PaperResponse {
  paper_id: string;
  title: string;
  authors: string[];
  abstract: string;
  sections: PaperSection[];
  methodology: Methodology;
  interactive_config: InteractiveConfig;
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
