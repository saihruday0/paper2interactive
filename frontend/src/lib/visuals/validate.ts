/**
 * Defensive validation of backend visual explanations. The backend already
 * sanitises, but the UI never trusts stored JSON: anything malformed is dropped
 * and renders nothing (never a placeholder diagram).
 */
import type { SourceRef, VisualExplanation, VisualKind, VisualNode } from "@/types/paper";

export const VISUAL_KINDS: readonly VisualKind[] = [
  "pipeline",
  "architecture",
  "concept_map",
  "timeline",
  "before_after",
];
export const MAX_NODES = 12;
export const MAX_EDGES = 20;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max ? v : null;

function cleanSource(v: unknown): SourceRef | null {
  if (!isObj(v)) return null;
  if (typeof v.quote !== "string" || typeof v.page_number !== "number") return null;
  return {
    page_number: v.page_number,
    quote: v.quote,
    section_index: typeof v.section_index === "number" ? v.section_index : null,
    verified: v.verified === true,
  };
}

export function validateVisual(raw: unknown, nSections: number): VisualExplanation | null {
  if (!isObj(raw)) return null;
  const kind = raw.kind as VisualKind;
  if (!VISUAL_KINDS.includes(kind)) return null;
  const title = str(raw.title, 120);
  const alt = str(raw.alt_text, 400);
  const si = raw.section_index;
  if (!title || !alt || typeof si !== "number" || si < 0) return null;
  if (!Array.isArray(raw.nodes) || raw.nodes.length < 2 || raw.nodes.length > MAX_NODES) {
    return null;
  }

  const nodes: VisualNode[] = [];
  const ids = new Set<string>();
  for (const n of raw.nodes) {
    if (!isObj(n)) return null;
    const id = str(n.id, 32);
    const label = str(n.label, 40);
    if (!id || !label || ids.has(id)) return null;
    ids.add(id);
    nodes.push({
      id,
      label,
      detail: typeof n.detail === "string" ? n.detail : null,
      group: typeof n.group === "string" ? n.group : null,
      source: cleanSource(n.source),
      origin: n.origin === "paper" || n.origin === "general" ? n.origin : null,
    });
  }
  const edgesIn = Array.isArray(raw.edges) ? raw.edges : [];
  if (edgesIn.length > MAX_EDGES) return null;
  const edges = [];
  for (const e of edgesIn) {
    if (!isObj(e) || typeof e.from_id !== "string" || typeof e.to_id !== "string") return null;
    if (!ids.has(e.from_id) || !ids.has(e.to_id)) return null; // dangling edge
    edges.push({
      from_id: e.from_id,
      to_id: e.to_id,
      label: typeof e.label === "string" ? e.label : null,
    });
  }
  return {
    kind,
    title,
    caption: typeof raw.caption === "string" ? raw.caption : "",
    alt_text: alt,
    section_index: nSections > 0 ? Math.min(si, nSections - 1) : 0,
    origin: raw.origin === "outline" ? "outline" : "llm",
    nodes,
    edges,
  };
}

export function validateVisuals(raw: unknown, nSections: number): VisualExplanation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((v) => validateVisual(v, nSections))
    .filter((v): v is VisualExplanation => v !== null);
}
