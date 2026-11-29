"use client";

import { useState } from "react";
import Link from "next/link";

import type { ComparisonPaper, Facet, PaperFacets, SourceRef } from "@/types/paper";
import { SourceChip } from "@/components/SourceChip";

const ROWS: { key: keyof PaperFacets; label: string }[] = [
  { key: "problem", label: "Problem" },
  { key: "method", label: "Method" },
  { key: "results", label: "Results" },
  { key: "limitations", label: "Limitations" },
];

function Cell({ facet }: { facet: Facet | null }) {
  const [open, setOpen] = useState(false);
  if (!facet) {
    return <span className="italic text-neutral-500">Not stated in paper</span>;
  }
  const src: SourceRef = facet.source;
  return (
    <div className="space-y-2">
      <p className="text-neutral-800">{facet.statement}</p>
      <div className="flex flex-wrap items-center gap-2">
        <SourceChip source={src} />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="text-[11px] text-neutral-500 underline underline-offset-2 hover:text-neutral-900"
        >
          {open ? "Hide quote" : "Show quote"}
        </button>
      </div>
      {open && (
        <blockquote className="border-l-2 border-neutral-200 pl-3 text-[12px] text-neutral-600">
          {src.quote}
        </blockquote>
      )}
    </div>
  );
}

export default function ComparisonTable({ papers }: { papers: ComparisonPaper[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
      <table className="w-full min-w-[40rem] table-fixed border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200">
            <th scope="col" className="sticky left-0 w-28 bg-white p-3" />
            {papers.map((p) => (
              <th key={p.paper_id} scope="col" className="p-3 align-top">
                <Link
                  href={`/paper/${encodeURIComponent(p.paper_id)}`}
                  className="font-semibold text-neutral-900 hover:underline"
                >
                  {p.title}
                </Link>
                <p className="mt-1 text-[11px] font-normal text-neutral-500">
                  {p.authors.length > 0 ? p.authors.join(", ") : "Unknown authors"}
                </p>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ key, label }) => (
            <tr key={key} className="border-b border-neutral-100 align-top last:border-0">
              <th scope="row" className="sticky left-0 bg-white p-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                {label}
              </th>
              {papers.map((p) => (
                <td key={p.paper_id} className="p-3" data-testid={`cell-${key}`}>
                  <Cell facet={p.facets[key]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
