/** Turns a pipeline/architecture visual into ordered animation steps. */
import type { SourceRef, VisualExplanation } from "@/types/paper";

export interface FlowStep {
  nodeId: string;
  /** Node the data arrives from; null for a starting node. */
  fromId: string | null;
  caption: string;
  /** Verified or unverified source of this step's node; null when it has none. */
  source: SourceRef | null;
}

/** Only kinds where something flows from block to block animate. */
const ANIMATED_KINDS = new Set(["pipeline", "architecture"]);

/**
 * Walk the edges from the nodes with no incoming edge (breadth first, in node
 * order). Anything unreachable (a cycle) is appended in node order, so every
 * node appears exactly once. Returns null when this visual should not animate:
 * a kind with no flow, fewer than 2 nodes, or the headings-only paper outline.
 */
export function flowSteps(v: VisualExplanation): FlowStep[] | null {
  if (!ANIMATED_KINDS.has(v.kind) || v.origin === "outline" || v.nodes.length < 2) return null;

  const byId = new Map(v.nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  for (const e of v.edges) {
    if (!byId.has(e.from_id) || !byId.has(e.to_id)) continue;
    outgoing.set(e.from_id, [...(outgoing.get(e.from_id) ?? []), e.to_id]);
    incoming.set(e.to_id, [...(incoming.get(e.to_id) ?? []), e.from_id]);
  }

  const order: string[] = [];
  const parent = new Map<string, string | null>();
  const queue = v.nodes.filter((n) => !incoming.has(n.id)).map((n) => n.id);
  queue.forEach((id) => parent.set(id, null));
  while (queue.length) {
    const id = queue.shift()!;
    if (order.includes(id)) continue;
    order.push(id);
    for (const next of outgoing.get(id) ?? []) {
      if (!parent.has(next)) parent.set(next, id);
      if (!order.includes(next) && !queue.includes(next)) queue.push(next);
    }
  }
  for (const n of v.nodes) {
    if (!order.includes(n.id)) {
      order.push(n.id);
      parent.set(n.id, (incoming.get(n.id) ?? []).find((p) => order.includes(p)) ?? null);
    }
  }

  return order.map((id) => {
    const n = byId.get(id)!;
    return {
      nodeId: id,
      fromId: parent.get(id) ?? null,
      caption: n.detail ? `${n.label}: ${n.detail}` : n.label,
      source: n.source ?? null,
    };
  });
}
