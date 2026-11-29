"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import { getComparison } from "@/lib/api";
import type { ComparisonOut } from "@/types/paper";
import ComparisonTable from "@/components/ComparisonTable";

export default function ComparePapers() {
  const params = useSearchParams();
  const raw = params.get("ids") ?? "";
  const [data, setData] = useState<ComparisonOut | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ids = raw.split(",").filter(Boolean);
    let cancelled = false;
    getComparison(ids).then(
      (d) => !cancelled && setData(d),
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load the comparison.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [raw]);

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-neutral-900 sm:px-6">
      <Link href="/library" className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 hover:text-neutral-900">
        <ArrowLeft size={12} /> Back to library
      </Link>
      <h1 className="mb-6 mt-4 font-serif text-[30px] font-bold tracking-[-0.04em]">Compare papers</h1>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {!data && !error && (
        <p role="status" className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 size={14} className="animate-spin" /> Building comparison&hellip;
        </p>
      )}
      {data && <ComparisonTable papers={data.papers} />}
    </main>
  );
}
