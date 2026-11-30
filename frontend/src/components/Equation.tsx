'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { SourceChip } from './SourceChip';
import type { EquationSymbol, SourceRef } from '@/types/paper';

/**
 * The paper's core equation, typeset with KaTeX, plus the equation explorer:
 * hover or focus a symbol to see what it means and where the paper defines it.
 * A symbol the paper does not define says so; nothing is guessed.
 */

/** KaTeX output as an HTML string, or null when the source is not valid LaTeX. */
export function renderMath(src: string): string | null {
  try {
    const html = katex.renderToString(src, {
      displayMode: true,
      throwOnError: true,
      trust: false, // no \href, \url, \includegraphics ...
      strict: 'ignore',
      output: 'htmlAndMathml',
      maxSize: 20,
      maxExpand: 200,
    });
    // Untrusted commands (\href, \url ...) do not throw: KaTeX paints them in its
    // error colour. Treat that as invalid LaTeX so the plain text is shown instead.
    return html.includes('#cc0000') ? null : html;
  } catch {
    return null;
  }
}

/** Plain-text equations from the paper are typeset only when they look like math, not prose. */
export function looksLikeMath(text: string): boolean {
  const words = text.match(/[A-Za-z]{4,}/g) ?? [];
  return text.length <= 160 && words.length <= 1;
}

export interface EquationProps {
  text: string;
  latex?: string | null;
  symbols?: EquationSymbol[];
}

function SymbolDetails({ symbol }: { symbol: EquationSymbol | undefined }) {
  if (!symbol) {
    return (
      <p className="text-neutral-500">
        Hover or focus a symbol to see what it means and where the paper defines it.
      </p>
    );
  }
  const defined = !!symbol.meaning && !!symbol.source?.verified;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-mono font-semibold text-neutral-900">{symbol.symbol}</span>
      {defined ? (
        <>
          <span className="text-neutral-800">{symbol.meaning}</span>
          <SourceChip source={symbol.source as SourceRef} />
        </>
      ) : (
        <span data-testid="symbol-undefined" className="text-neutral-500">
          Not defined in the paper.
        </span>
      )}
    </p>
  );
}

export default function Equation({ text, latex, symbols = [] }: EquationProps) {
  const html = useMemo(() => {
    if (latex) {
      const fromLatex = renderMath(latex);
      if (fromLatex) return fromLatex;
    }
    return looksLikeMath(text) ? renderMath(text) : null;
  }, [text, latex]);

  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const shown = hover ?? pinned;
  const bySymbol = useMemo(() => new Map(symbols.map((s) => [s.symbol, s])), [symbols]);

  // Make the matching glyphs in the typeset equation focusable. Only leaf glyphs
  // inside KaTeX's visual layer are touched, never the MathML copy.
  useEffect(() => {
    const el = box.current;
    if (!el || !html) return;
    el.querySelectorAll<HTMLElement>('.katex-html span').forEach((node) => {
      if (node.children.length > 0) return;
      const glyph = node.textContent?.trim() ?? '';
      if (!glyph || !bySymbol.has(glyph)) return;
      node.classList.add('eq-symbol');
      node.setAttribute('data-symbol', glyph);
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', `Symbol ${glyph}`);
    });
  }, [html, bySymbol]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>('[data-symbol]').forEach((node) =>
      node.setAttribute('data-active', node.dataset.symbol === shown ? 'true' : 'false'),
    );
  }, [shown, html]);

  // The most recent interaction wins: focusing or clicking a symbol overrides a resting pointer.
  const pin = (symbol: string) => {
    setHover(null);
    setPinned(symbol);
  };

  const symbolOf = (target: EventTarget | null): string | null =>
    (target as HTMLElement | null)?.closest?.('[data-symbol]')?.getAttribute('data-symbol') ?? null;

  return (
    <div data-testid="equation">
      {html ? (
        <div
          ref={box}
          data-testid="equation-math"
          className="overflow-x-auto rounded-lg border border-neutral-200/80 bg-white px-4 py-2"
          onMouseOver={(e) => setHover(symbolOf(e.target))}
          onMouseLeave={() => setHover(null)}
          onFocus={(e) => {
            const s = symbolOf(e.target);
            if (s) pin(s);
          }}
          onClick={(e) => {
            const s = symbolOf(e.target);
            if (s) pin(s);
          }}
          onKeyDown={(e) => e.key === 'Escape' && setPinned(null)}
          // KaTeX's own output (trust is off); the source text is never inserted as HTML.
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        // Not valid LaTeX, or prose rather than math: show the paper's text as is.
        <pre className="overflow-x-auto rounded-lg border border-neutral-200/80 bg-white p-4 font-mono text-sm leading-relaxed text-neutral-900">
          <code>{text}</code>
        </pre>
      )}

      {symbols.length > 0 && (
        <div
          data-testid="equation-explorer"
          className="mt-2 rounded-md border border-neutral-200/80 bg-neutral-50/60 p-3 text-sm"
        >
          <ul aria-label="Symbols in this equation" className="mb-2 flex flex-wrap gap-1.5">
            {symbols.map((s) => (
              <li key={s.symbol}>
                <button
                  type="button"
                  data-symbol-chip={s.symbol}
                  aria-pressed={shown === s.symbol}
                  onMouseEnter={() => setHover(s.symbol)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => pin(s.symbol)}
                  onClick={() => pin(s.symbol)}
                  className={`rounded-md border px-2 py-0.5 font-mono text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    shown === s.symbol
                      ? 'border-amber-300 bg-amber-100 text-amber-900'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
                  }`}
                >
                  {s.symbol}
                </button>
              </li>
            ))}
          </ul>
          <div aria-live="polite" data-testid="symbol-details">
            <SymbolDetails symbol={shown ? bySymbol.get(shown) : undefined} />
          </div>
        </div>
      )}
    </div>
  );
}
