import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { describe, expect, it } from "vitest";

import { DEMO_PAPER } from "@/lib/demoPaper";
import type { EquationSymbol } from "@/types/paper";
import Equation, { looksLikeMath, renderMath } from "./Equation";
import FigureCard from "./FigureCard";
import PaperViewer from "./PaperViewer";

const verified = { page_number: 1, quote: "alpha is the rate.", section_index: 0, verified: true };
const SYMBOLS: EquationSymbol[] = [
  { symbol: "α", meaning: "the learning rate", source: verified },
  { symbol: "w" },
];
const LATEX = String.raw`w_{t+1} = w_t - \alpha \nabla L(w_t)`;

const glyph = (s: string) => document.querySelector(`.katex-html [data-symbol="${s}"]`) as HTMLElement;

describe("renderMath / looksLikeMath", () => {
  it("typesets valid LaTeX and rejects invalid LaTeX", () => {
    expect(renderMath(LATEX)).toContain("katex");
    expect(renderMath(String.raw`\frac{1}{`)).toBeNull();
    expect(renderMath(String.raw`\unknowncommand{x}`)).toBeNull();
  });

  it("does not allow links or other trusted commands", () => {
    expect(renderMath(String.raw`\href{http://evil.example}{click}`)).toBeNull();
    expect(renderMath(String.raw`\url{http://evil.example}`)).toBeNull();
    expect(renderMath(String.raw`\includegraphics{x.png}`)).toBeNull();
    const html = renderMath("x^2")!;
    expect(html).not.toMatch(/<a\b|href=|<script/i);
  });

  it("treats formulas as math and sentences as prose", () => {
    expect(looksLikeMath("w = w - a * g(w) + e")).toBe(true);
    expect(looksLikeMath("θ(t+1) = θ(t) − α · ∇L(θ(t))")).toBe(true);
    expect(looksLikeMath("The update rule is w = w - a * g(w) with a fixed step size.")).toBe(false);
    expect(looksLikeMath("x".repeat(200))).toBe(false);
  });
});

describe("Equation rendering", () => {
  it("renders LaTeX with KaTeX", () => {
    render(<Equation text="ignored" latex={LATEX} />);
    expect(screen.getByTestId("equation-math").querySelector(".katex")).not.toBeNull();
  });

  it("math-like plain text is typeset when there is no LaTeX", () => {
    render(<Equation text="w = w - a * g(w) + e" />);
    expect(screen.getByTestId("equation-math").querySelector(".katex")).not.toBeNull();
  });

  it("invalid LaTeX falls back to the paper's text without crashing", () => {
    render(<Equation text="w ← w − α∇L(w)" latex={String.raw`\frac{1}{`} />);
    expect(screen.getByTestId("equation-math").querySelector(".katex")).not.toBeNull();
    expect(screen.getByTestId("equation-math").textContent).toContain("α");
  });

  it("invalid LaTeX and prose text shows the plain text", () => {
    render(<Equation text="The update rule is w = w - a * g(w) with a fixed step size." latex="\\bad{" />);
    expect(screen.queryByTestId("equation-math")).toBeNull();
    expect(screen.getByText(/The update rule is/).tagName).toBe("CODE");
  });
});

describe("equation explorer", () => {
  it("hovering a symbol shows its meaning and a source chip", async () => {
    render(<Equation text="x" latex={LATEX} symbols={SYMBOLS} />);
    expect(screen.getByTestId("symbol-details")).toHaveTextContent(/hover or focus a symbol/i);
    await userEvent.hover(glyph("α"));
    const details = screen.getByTestId("symbol-details");
    expect(details).toHaveTextContent("the learning rate");
    expect(within(details).getByText(/Source · p\. 1/)).toBeInTheDocument();
    await userEvent.unhover(glyph("α"));
    expect(screen.getByTestId("symbol-details")).toHaveTextContent(/hover or focus a symbol/i);
  });

  it("a symbol the paper does not define says so", async () => {
    render(<Equation text="x" latex={LATEX} symbols={SYMBOLS} />);
    await userEvent.hover(glyph("w"));
    expect(screen.getByTestId("symbol-undefined")).toHaveTextContent("Not defined in the paper.");
    expect(screen.queryByText(/Source · p\./)).toBeNull();
  });

  it("a meaning with an unverified source is not shown as a definition", () => {
    const shaky: EquationSymbol[] = [
      { symbol: "α", meaning: "something", source: { ...verified, verified: false } },
    ];
    render(<Equation text="x" latex={LATEX} symbols={shaky} />);
    act(() => glyph("α").focus());
    expect(screen.getByTestId("symbol-undefined")).toBeInTheDocument();
    expect(screen.queryByText("something")).toBeNull();
  });

  it("is keyboard accessible: symbols are focusable and focus shows the details", async () => {
    render(<Equation text="x" latex={LATEX} symbols={SYMBOLS} />);
    const a = glyph("α");
    expect(a).toHaveAttribute("tabindex", "0");
    expect(a).toHaveAttribute("role", "button");
    expect(a).toHaveAccessibleName("Symbol α");
    act(() => a.focus());
    expect(screen.getByTestId("symbol-details")).toHaveTextContent("the learning rate");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByTestId("symbol-details")).toHaveTextContent(/hover or focus a symbol/i);
  });

  it("the symbol chips work too (hover, focus, click)", async () => {
    render(<Equation text="x" latex={LATEX} symbols={SYMBOLS} />);
    const chip = document.querySelector('[data-symbol-chip="α"]') as HTMLElement;
    await userEvent.hover(chip);
    expect(screen.getByTestId("symbol-details")).toHaveTextContent("the learning rate");
    await userEvent.unhover(chip);
    await userEvent.click(document.querySelector('[data-symbol-chip="w"]')!);
    expect(screen.getByTestId("symbol-undefined")).toBeInTheDocument();
  });

  it("focusing a symbol overrides a pointer that is still resting on another one", async () => {
    render(<Equation text="x" latex={LATEX} symbols={SYMBOLS} />);
    await userEvent.hover(glyph("α"));
    act(() => glyph("w").focus());
    expect(screen.getByTestId("symbol-undefined")).toBeInTheDocument();
    expect(screen.queryByText("the learning rate")).toBeNull();
  });

  it("marks the active symbol in the equation", async () => {
    render(<Equation text="x" latex={LATEX} symbols={SYMBOLS} />);
    await userEvent.hover(glyph("α"));
    expect(glyph("α")).toHaveAttribute("data-active", "true");
    expect(glyph("w")).toHaveAttribute("data-active", "false");
  });

  it("no explorer without symbols", () => {
    render(<Equation text="x" latex={LATEX} />);
    expect(screen.queryByTestId("equation-explorer")).toBeNull();
  });
});

describe("equation in the reader", () => {
  it("the demo paper shows a typeset equation with a defined symbol", async () => {
    render(<PaperViewer paper={DEMO_PAPER} />);
    expect(screen.getByTestId("equation-math").querySelector(".katex")).not.toBeNull();
    await userEvent.hover(glyph("α"));
    expect(screen.getByTestId("symbol-details")).toHaveTextContent("the learning rate");
  });

  it("older papers without latex or symbols still show their equation text", () => {
    const old = {
      ...DEMO_PAPER,
      methodology: { ...DEMO_PAPER.methodology, equation_latex: undefined, symbols: undefined },
    };
    render(<PaperViewer paper={old} />);
    expect(screen.queryByTestId("equation-explorer")).toBeNull();
    expect(screen.getByTestId("equation")).toBeInTheDocument();
  });
});

describe("figures", () => {
  const fig = { id: 3, kind: "figure" as const, label: "Figure 2", caption: "Loss falls.", page_number: 4, section_index: 1 };

  it("FigureCard shows the image, label, caption and page", () => {
    render(<FigureCard paperId="abc" figure={fig} />);
    const img = screen.getByRole("img", { name: "Figure 2: Loss falls." });
    expect(img.getAttribute("src")).toMatch(/\/paper\/abc\/figures\/3$/);
    const cap = screen.getByText(/Loss falls\./);
    expect(cap.tagName).toBe("FIGCAPTION");
    expect(cap).toHaveTextContent("Figure 2. Loss falls. (page 4)");
  });

  it("an uncaptioned image still gets a text alternative", () => {
    render(<FigureCard paperId="abc" figure={{ ...fig, label: "", caption: "" }} />);
    expect(screen.getByRole("img", { name: "Figure from page 4" })).toBeInTheDocument();
  });

  it("tables are marked as tables", () => {
    render(<FigureCard paperId="abc" figure={{ ...fig, kind: "table", label: "Table 1" }} />);
    expect(screen.getByTestId("paper-figure")).toHaveAttribute("data-kind", "table");
  });

  it("the reader shows each figure inside its section, and none when there are none", () => {
    const paper = { ...DEMO_PAPER, figures: [{ ...fig, section_index: 2 }] };
    const { unmount } = render(<PaperViewer paper={paper} />);
    const section = document.getElementById("section-2")!;
    expect(within(section).getByTestId("paper-figure")).toBeInTheDocument();
    expect(screen.getAllByTestId("paper-figure")).toHaveLength(1);
    unmount();

    render(<PaperViewer paper={{ ...DEMO_PAPER, figures: undefined }} />);
    expect(screen.queryByTestId("paper-figure")).toBeNull();
  });
});
