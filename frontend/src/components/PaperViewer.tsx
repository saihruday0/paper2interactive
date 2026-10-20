'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  BookOpen,
  Bookmark,
  ChevronRight,
  ExternalLink,
  FileText,
  Quote,
} from 'lucide-react';
import type { PaperResponse, PaperSection } from '@/types/paper';

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface PaperViewerProps {
  paper: PaperResponse;
  /**
   * Optional URL of the source PDF. When provided, the evidence popover shows
   * a link that opens the PDF at the cited page.
   */
  sourceUrl?: string;
  /**
   * Optional content mounted inside `#interactive-simulation`
   * (e.g. `<InteractiveDemo config={paper.interactive_config} />`).
   * When omitted, a placeholder is shown.
   */
  children?: ReactNode;
}

interface TocItem {
  id: string;
  label: string;
  children?: TocItem[];
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const sectionAnchor = (index: number) => `section-${index}`;

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  el.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start',
  });
}

/* -------------------------------------------------------------------------- */
/*  Citation badge + evidence popover                                          */
/* -------------------------------------------------------------------------- */

interface CitationBadgeProps {
  section: PaperSection;
  index: number;
  pinned: boolean;
  onTogglePin: (index: number) => void;
  sourceUrl?: string;
}

function CitationBadge({
  section,
  index,
  pinned,
  onTogglePin,
  sourceUrl,
}: CitationBadgeProps) {
  const [hovered, setHovered] = useState(false);
  const open = pinned || hovered;
  const popoverId = `evidence-${index}`;
  const evidence = section.grounded_text?.trim();

  return (
    <div
      data-citation
      className="relative inline-block"
      // Hover only applies to mouse pointers; touch and keyboard use click.
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHovered(false)}
    >
      <button
        type="button"
        onClick={() => onTogglePin(index)}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 ${
          open
            ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
            : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-cyan-500/50 hover:text-cyan-200'
        }`}
      >
        <Quote className="h-3.5 w-3.5" aria-hidden="true" />
        Page {section.page_number}
      </button>

      {open && (
        // pt-2 keeps the hover path continuous between badge and popover.
        <div className="absolute left-0 top-full z-30 pt-2">
          <div
            id={popoverId}
            role="dialog"
            aria-label={`Evidence from page ${section.page_number}`}
            className="w-[min(34rem,calc(100vw-3rem))] rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl shadow-black/60"
          >
            <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2.5">
              <span className="flex items-center gap-2 text-xs font-medium text-cyan-300">
                <Quote className="h-3.5 w-3.5" aria-hidden="true" />
                Verbatim text from page {section.page_number}
              </span>
              {sourceUrl && (
                <a
                  href={`${sourceUrl}#page=${section.page_number}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded text-xs text-indigo-300 hover:text-indigo-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  Open in PDF
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
            <div className="max-h-64 overflow-y-auto px-4 py-3">
              {evidence ? (
                <blockquote className="whitespace-pre-wrap border-l-2 border-cyan-500/60 pl-3 font-serif text-sm leading-relaxed text-zinc-200">
                  {evidence}
                </blockquote>
              ) : (
                <p className="text-sm text-zinc-500">
                  No verbatim text was extracted for this page.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Table of contents                                                          */
/* -------------------------------------------------------------------------- */

interface TocProps {
  items: TocItem[];
  activeId: string;
  onNavigate: (id: string) => void;
}

function TocLink({
  item,
  active,
  onNavigate,
  nested = false,
}: {
  item: TocItem;
  active: boolean;
  onNavigate: (id: string) => void;
  nested?: boolean;
}) {
  return (
    <a
      href={`#${item.id}`}
      onClick={(e) => {
        e.preventDefault();
        onNavigate(item.id);
      }}
      aria-current={active ? 'location' : undefined}
      className={`group flex items-center gap-1.5 rounded-md py-1.5 pr-2 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
        nested ? 'pl-6 text-[13px]' : 'pl-2'
      } ${
        active
          ? 'text-cyan-300'
          : 'text-zinc-400 hover:text-zinc-100'
      }`}
    >
      <ChevronRight
        className={`h-3.5 w-3.5 shrink-0 transition-opacity ${
          active ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'
        }`}
        aria-hidden="true"
      />
      <span className="truncate">{item.label}</span>
    </a>
  );
}

function TableOfContents({ items, activeId, onNavigate }: TocProps) {
  return (
    <nav aria-label="Table of contents" className="text-zinc-100">
      <p className="mb-3 pl-2 text-sm font-semibold text-zinc-200">
        On this page
      </p>
      <ul className="space-y-0.5 border-l border-zinc-800">
        {items.map((item) => {
          const childActive = item.children?.some((c) => c.id === activeId);
          return (
            <li key={item.id}>
              <TocLink
                item={item}
                active={activeId === item.id || !!childActive}
                onNavigate={onNavigate}
              />
              {item.children && item.children.length > 0 && (
                <ul>
                  {item.children.map((child) => (
                    <li key={child.id}>
                      <TocLink
                        item={child}
                        active={activeId === child.id}
                        onNavigate={onNavigate}
                        nested
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main component                                                             */
/* -------------------------------------------------------------------------- */

export default function PaperViewer({
  paper,
  sourceUrl,
  children,
}: PaperViewerProps) {
  const { methodology, interactive_config: simulation } = paper;

  const [activeId, setActiveId] = useState('abstract');
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);

  /* ---- Table of contents model ------------------------------------------ */

  const tocItems = useMemo<TocItem[]>(
    () => [
      { id: 'abstract', label: 'Abstract' },
      { id: 'problem-formulation', label: 'Problem Formulation' },
      { id: 'assumptions', label: 'Assumptions' },
      {
        id: 'sections',
        label: 'Sections',
        children: paper.sections.map((s, i) => ({
          id: sectionAnchor(i),
          label: s.section_name,
        })),
      },
      { id: 'simulation-section', label: 'Interactive Simulation' },
    ],
    [paper.sections],
  );

  // Ids that are observed for scroll-spy, in document order.
  const spyIds = useMemo(
    () =>
      tocItems.flatMap((item) =>
        item.id === 'sections'
          ? (item.children ?? []).map((c) => c.id)
          : [item.id],
      ),
    [tocItems],
  );

  const handleNavigate = useCallback((id: string) => {
    setActiveId(id);
    scrollToId(id);
  }, []);

  /* ---- Scroll-spy -------------------------------------------------------- */

  useEffect(() => {
    const elements = spyIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = spyIds.find((id) => visible.has(id));
        if (first) setActiveId(first);
      },
      { rootMargin: '-15% 0px -65% 0px' },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [spyIds]);

  /* ---- Close pinned evidence on outside click / Escape ------------------- */

  useEffect(() => {
    if (pinnedIndex === null) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest('[data-citation]')) setPinnedIndex(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinnedIndex(null);
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pinnedIndex]);

  const togglePin = useCallback((index: number) => {
    setPinnedIndex((current) => (current === index ? null : index));
  }, []);

  /* ---- Render ------------------------------------------------------------ */

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Compact navigation for screens below the desktop breakpoint */}
      <div className="sticky top-0 z-40 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur lg:hidden">
        <nav
          aria-label="Table of contents"
          className="flex gap-1 overflow-x-auto px-4 py-2"
        >
          {tocItems.map((item) => {
            const active =
              activeId === item.id ||
              !!item.children?.some((c) => c.id === activeId);
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavigate(item.id);
                }}
                aria-current={active ? 'location' : undefined}
                className={`shrink-0 rounded-full px-3 py-1 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
      </div>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
        {/* Header ---------------------------------------------------------- */}
        <header className="mb-10 border-b border-zinc-800 pb-8 lg:ml-[17rem]">
          <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300">
            <span
              className="h-1.5 w-1.5 rounded-full bg-cyan-400"
              aria-hidden="true"
            />
            Evidence-Grounded
          </span>
          <h1 className="max-w-3xl font-serif text-3xl font-semibold leading-tight tracking-tight text-zinc-50 sm:text-4xl">
            {paper.title}
          </h1>
          {paper.authors.length > 0 && (
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-zinc-400">
              {paper.authors.join(', ')}
            </p>
          )}
          <p className="mt-3 text-sm text-zinc-500">
            {paper.sections.length}{' '}
            {paper.sections.length === 1 ? 'section' : 'sections'} linked to
            source pages
          </p>
        </header>

        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          {/* Left: sticky table of contents -------------------------------- */}
          <aside className="hidden lg:block">
            <div className="sticky top-8 max-h-[calc(100vh-4rem)] overflow-y-auto pr-2">
              <TableOfContents
                items={tocItems}
                activeId={activeId}
                onNavigate={handleNavigate}
              />
            </div>
          </aside>

          {/* Right: reading area ------------------------------------------- */}
          <main className="min-w-0 space-y-14">
            {/* Abstract */}
            <section id="abstract" className="scroll-mt-24">
              <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold text-zinc-100">
                <BookOpen
                  className="h-5 w-5 text-cyan-400"
                  aria-hidden="true"
                />
                Abstract
              </h2>
              <p className="max-w-3xl font-serif text-lg leading-8 text-zinc-300">
                {paper.abstract}
              </p>
            </section>

            {/* Methodology */}
            <section className="space-y-6">
              <div id="problem-formulation" className="scroll-mt-24">
                <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold text-zinc-100">
                  <FileText
                    className="h-5 w-5 text-indigo-400"
                    aria-hidden="true"
                  />
                  Problem formulation
                </h2>
                <div className="rounded-r-lg border-l-4 border-indigo-400 bg-indigo-500/10 p-5">
                  <p className="max-w-3xl leading-relaxed text-zinc-200">
                    {methodology.problem_formulation}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-medium text-zinc-400">
                  Core equation or rule
                </h3>
                <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900 p-4 font-mono text-sm leading-relaxed text-cyan-200">
                  <code>{methodology.core_equation_or_rule}</code>
                </pre>
              </div>

              <div id="assumptions" className="scroll-mt-24">
                <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-zinc-100">
                  <Bookmark
                    className="h-4 w-4 text-cyan-400"
                    aria-hidden="true"
                  />
                  Assumptions
                </h3>
                {methodology.assumptions.length > 0 ? (
                  <ul className="max-w-3xl list-disc space-y-2 pl-5 leading-relaxed text-zinc-300 marker:text-cyan-500">
                    {methodology.assumptions.map((assumption, i) => (
                      <li key={i}>{assumption}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-zinc-500">
                    The paper states no explicit assumptions.
                  </p>
                )}
              </div>
            </section>

            {/* Sections with citations */}
            <section id="sections" className="scroll-mt-24">
              <h2 className="mb-6 flex items-center gap-2 text-xl font-semibold text-zinc-100">
                <FileText
                  className="h-5 w-5 text-cyan-400"
                  aria-hidden="true"
                />
                Sections
              </h2>

              {paper.sections.length === 0 ? (
                <p className="rounded-lg border border-dashed border-zinc-800 p-6 text-sm text-zinc-500">
                  No sections were extracted from this paper.
                </p>
              ) : (
                <div className="space-y-5">
                  {paper.sections.map((section, i) => (
                    <article
                      key={`${section.section_name}-${i}`}
                      id={sectionAnchor(i)}
                      className="scroll-mt-24 rounded-lg border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6"
                    >
                      <h3 className="text-lg font-semibold text-zinc-100">
                        {section.section_name}
                      </h3>
                      <p className="mt-2 max-w-3xl leading-relaxed text-zinc-300">
                        {section.summary}
                      </p>
                      <div className="mt-4">
                        <CitationBadge
                          section={section}
                          index={i}
                          pinned={pinnedIndex === i}
                          onTogglePin={togglePin}
                          sourceUrl={sourceUrl}
                        />
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Interactive simulation slot */}
            <section id="simulation-section" className="scroll-mt-24 pb-16">
              <h2 className="mb-2 text-xl font-semibold text-zinc-100">
                Interactive simulation
              </h2>
              <p className="mb-5 max-w-3xl text-sm leading-relaxed text-zinc-400">
                <span className="text-zinc-200">{simulation.title}.</span>{' '}
                {simulation.description}
              </p>

              <div
                id="interactive-simulation"
                className="min-h-[16rem] rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 sm:p-6"
              >
                {children ?? (
                  <div className="flex h-full min-h-[14rem] items-center justify-center rounded-md border border-dashed border-zinc-800 text-sm text-zinc-500">
                    The interactive simulation will appear here.
                  </div>
                )}
              </div>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}