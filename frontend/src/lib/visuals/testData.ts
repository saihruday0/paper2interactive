import type { VisualExplanation, VisualKind } from "@/types/paper";

/** Test helper: a valid visual of the given kind. */
export function makeVisual(kind: VisualKind, n = 4): VisualExplanation {
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    label: `Step ${i + 1}`,
    group:
      kind === "before_after"
        ? i % 2 === 0
          ? "before"
          : "after"
        : kind === "timeline"
          ? `${2000 + i}`
          : kind === "architecture"
            ? `Layer ${i % 2}`
            : null,
    source: null,
  }));
  return {
    kind,
    title: `A ${kind}`,
    caption: "cap",
    alt_text: `alt for ${kind}`,
    section_index: 0,
    origin: "llm",
    nodes,
    edges: kind === "timeline" ? [] : nodes.slice(1).map((_, i) => ({ from_id: `n${i}`, to_id: `n${i + 1}` })),
  };
}
