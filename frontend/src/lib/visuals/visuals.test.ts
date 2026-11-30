import { describe, expect, it } from "vitest";
import type { VisualKind } from "@/types/paper";
import { makeVisual } from "./testData";
import { NODE_H, NODE_W, edgeEndpoints, layoutVisual, wrapLabel } from "./layout";
import { validateVisual, validateVisuals } from "./validate";

const KINDS: VisualKind[] = ["pipeline", "architecture", "concept_map", "timeline", "before_after"];

describe("validateVisual", () => {
  it.each(KINDS)("accepts a valid %s", (kind) => {
    expect(validateVisual(makeVisual(kind), 3)).not.toBeNull();
  });

  it("rejects unknown kinds, too few nodes, oversize and dangling edges", () => {
    const v = makeVisual("pipeline");
    expect(validateVisual({ ...v, kind: "3d_hologram" }, 3)).toBeNull();
    expect(validateVisual({ ...v, nodes: v.nodes.slice(0, 1) }, 3)).toBeNull();
    expect(validateVisual(makeVisual("pipeline", 13), 3)).toBeNull();
    expect(validateVisual({ ...v, edges: [{ from_id: "n0", to_id: "ghost" }] }, 3)).toBeNull();
    expect(validateVisual({ ...v, nodes: [v.nodes[0], v.nodes[0]] }, 3)).toBeNull();
    expect(validateVisual({ ...v, title: "" }, 3)).toBeNull();
  });

  it("clamps the section index and tolerates junk", () => {
    expect(validateVisual({ ...makeVisual("pipeline"), section_index: 99 }, 3)!.section_index).toBe(2);
    expect(validateVisuals("nope", 3)).toEqual([]);
    expect(validateVisuals([null, 4, {}], 3)).toEqual([]);
    expect(validateVisuals(undefined, 3)).toEqual([]);
  });
});

describe("layoutVisual", () => {
  it.each(KINDS)("%s places every node exactly once without overlap", (kind) => {
    const v = makeVisual(kind, 6);
    const l = layoutVisual(v);
    expect(l.nodes.map((n) => n.id).sort()).toEqual(v.nodes.map((n) => n.id).sort());
    for (const a of l.nodes) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + NODE_W).toBeLessThanOrEqual(l.width);
      expect(a.y + NODE_H).toBeLessThanOrEqual(l.height);
      for (const b of l.nodes) {
        if (a === b) continue;
        const apart = a.x + NODE_W <= b.x || b.x + NODE_W <= a.x || a.y + NODE_H <= b.y || b.y + NODE_H <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  it("is deterministic", () => {
    expect(layoutVisual(makeVisual("concept_map", 7))).toEqual(layoutVisual(makeVisual("concept_map", 7)));
  });

  it("edge endpoints sit on the node borders", () => {
    const { from, to } = edgeEndpoints({ id: "a", x: 0, y: 0 }, { id: "b", x: 300, y: 0 });
    expect(from.x).toBe(NODE_W);
    expect(to.x).toBe(300);
  });

  it("wraps long labels into at most two lines", () => {
    expect(wrapLabel("Short")).toEqual(["Short"]);
    const lines = wrapLabel("A really quite long node label that goes on");
    expect(lines.length).toBe(2);
    expect(lines.every((l) => l.length <= 22)).toBe(true);
  });
});
