import { describe, expect, it } from "vitest";

import { splitByQuote } from "./highlight";

describe("splitByQuote", () => {
  it("splits text around an exact quote", () => {
    expect(splitByQuote("One. Two is here. Three.", "Two is here.")).toEqual({
      before: "One. ",
      match: "Two is here.",
      after: " Three.",
    });
  });

  it("tolerates whitespace and case differences", () => {
    const parts = splitByQuote("Noise  slows\nconvergence.", "noise slows convergence");
    expect(parts?.match).toBe("Noise  slows\nconvergence");
  });

  it("escapes regex characters in the quote", () => {
    const parts = splitByQuote("Requires 0 < α < 2/λ_max (see (1)).", "0 < α < 2/λ_max (see (1))");
    expect(parts?.match).toBe("0 < α < 2/λ_max (see (1))");
  });

  it("returns null when the quote is absent or empty", () => {
    expect(splitByQuote("Some text.", "not there")).toBeNull();
    expect(splitByQuote("Some text.", "   ")).toBeNull();
  });
});
