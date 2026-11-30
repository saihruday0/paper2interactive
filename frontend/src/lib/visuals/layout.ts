/** Pure, deterministic layout for visual explanations (no DOM, no randomness). */
import type { VisualExplanation } from "@/types/paper";

export const NODE_W = 140;
export const NODE_H = 48;
const GAP_X = 36;
const GAP_Y = 44;
const PAD = 24;
const ROW_MAX = 4;

export interface PlacedNode {
  id: string;
  x: number; // top-left
  y: number;
}
export interface Layout {
  width: number;
  height: number;
  nodes: PlacedNode[];
  /** Lane captions: layer names (architecture) or before/after headers. */
  lanes: { label: string; x: number; y: number }[];
  /** Timelines draw an axis instead of arrows. */
  axisY?: number;
}

function grid(ids: string[], per: number): Layout {
  const cols = Math.min(per, ids.length);
  const nRows = Math.ceil(ids.length / per);
  return {
    width: PAD * 2 + cols * NODE_W + (cols - 1) * GAP_X,
    height: PAD * 2 + nRows * NODE_H + (nRows - 1) * GAP_Y,
    lanes: [],
    nodes: ids.map((id, i) => ({
      id,
      x: PAD + (i % per) * (NODE_W + GAP_X),
      y: PAD + Math.floor(i / per) * (NODE_H + GAP_Y),
    })),
  };
}

export function layoutVisual(v: VisualExplanation): Layout {
  const ids = v.nodes.map((n) => n.id);

  if (v.kind === "pipeline") return grid(ids, ROW_MAX);

  if (v.kind === "architecture") {
    const layers: string[] = [];
    for (const n of v.nodes) {
      const g = n.group || "";
      if (!layers.includes(g)) layers.push(g);
    }
    const widest = Math.max(
      ...layers.map((g) => v.nodes.filter((n) => (n.group || "") === g).length),
    );
    const innerW = widest * NODE_W + (widest - 1) * GAP_X;
    const width = PAD * 2 + 90 + innerW;
    const height = PAD * 2 + layers.length * NODE_H + (layers.length - 1) * GAP_Y;
    const nodes: PlacedNode[] = [];
    const lanes: Layout["lanes"] = [];
    layers.forEach((g, r) => {
      const inLayer = v.nodes.filter((n) => (n.group || "") === g);
      const rowW = inLayer.length * NODE_W + (inLayer.length - 1) * GAP_X;
      const x0 = PAD + 90 + (innerW - rowW) / 2;
      const y = PAD + r * (NODE_H + GAP_Y);
      if (g) lanes.push({ label: g, x: PAD, y: y + NODE_H / 2 + 4 });
      inLayer.forEach((n, i) => nodes.push({ id: n.id, x: x0 + i * (NODE_W + GAP_X), y }));
    });
    return { width, height, nodes, lanes };
  }

  if (v.kind === "concept_map") {
    const n = ids.length;
    const r = Math.max(110, n * 22);
    const width = PAD * 2 + r * 2 + NODE_W;
    const height = PAD * 2 + r * 2 + NODE_H;
    const cx = width / 2;
    const cy = height / 2;
    return {
      width,
      height,
      lanes: [],
      nodes: ids.map((id, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
        return {
          id,
          x: Math.round(cx + r * Math.cos(a) - NODE_W / 2),
          y: Math.round(cy + r * Math.sin(a) - NODE_H / 2),
        };
      }),
    };
  }

  if (v.kind === "timeline") {
    const n = ids.length;
    const width = PAD * 2 + Math.min(n, 6) * NODE_W + (Math.min(n, 6) - 1) * GAP_X;
    const axisY = PAD + NODE_H + 30;
    const step = n > 1 ? (width - PAD * 2 - NODE_W) / (n - 1) : 0;
    return {
      width,
      height: axisY + 30 + NODE_H + PAD,
      axisY,
      lanes: [],
      nodes: ids.map((id, i) => ({
        id,
        x: PAD + i * step,
        y: i % 2 === 0 ? PAD : axisY + 30,
      })),
    };
  }

  // before_after: two columns
  const before = v.nodes.filter((n) => (n.group || "").toLowerCase() === "before");
  const after = v.nodes.filter((n) => (n.group || "").toLowerCase() !== "before");
  const tall = Math.max(before.length, after.length);
  const width = PAD * 2 + NODE_W * 2 + 120;
  const place = (list: typeof before, x: number): PlacedNode[] =>
    list.map((n, i) => ({ id: n.id, x, y: PAD + 28 + i * (NODE_H + 20) }));
  return {
    width,
    height: PAD * 2 + 28 + tall * NODE_H + (tall - 1) * 20,
    lanes: [
      { label: "Before", x: PAD, y: PAD + 14 },
      { label: "After", x: width - PAD - NODE_W, y: PAD + 14 },
    ],
    nodes: [...place(before, PAD), ...place(after, width - PAD - NODE_W)],
  };
}

/** Where the line between two node centres crosses each node's border. */
export function edgeEndpoints(a: PlacedNode, b: PlacedNode) {
  const ac = { x: a.x + NODE_W / 2, y: a.y + NODE_H / 2 };
  const bc = { x: b.x + NODE_W / 2, y: b.y + NODE_H / 2 };
  const clip = (c: { x: number; y: number }, d: { x: number; y: number }) => {
    const dx = d.x - c.x;
    const dy = d.y - c.y;
    if (dx === 0 && dy === 0) return c;
    const t = Math.min(
      dx !== 0 ? NODE_W / 2 / Math.abs(dx) : Infinity,
      dy !== 0 ? NODE_H / 2 / Math.abs(dy) : Infinity,
    );
    return { x: c.x + dx * t, y: c.y + dy * t };
  };
  return { from: clip(ac, bc), to: clip(bc, ac) };
}

/** Wrap a label into at most two lines of `max` characters. */
export function wrapLabel(label: string, max = 22): string[] {
  if (label.length <= max) return [label];
  const cut = label.lastIndexOf(" ", max);
  const first = cut > 6 ? label.slice(0, cut) : label.slice(0, max);
  let rest = label.slice(first.length).trim();
  if (rest.length > max) rest = rest.slice(0, max - 1).trimEnd() + "…";
  return [first, rest];
}
