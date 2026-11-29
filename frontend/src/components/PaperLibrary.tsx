"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Trash2 } from "lucide-react";

import { ApiError, deletePaper, listPapers } from "@/lib/api";
import type { PaperSummary } from "@/types/paper";

const POLL_MS = 2000;
const MAX_COMPARE = 4;

const STATUS_LABEL: Record<PaperSummary["status"], string> = {
  processing: "Processing",
  complete: "Ready",
  failed: "Failed",
};

function formatDate(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function PaperLibrary() {
  const [papers, setPapers] = useState<PaperSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PaperSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < MAX_COMPARE ? [...prev, id] : prev,
    );

  const refresh = useCallback(async () => {
    try {
      setPapers(await listPapers());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the library.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    listPapers().then(
      (list) => {
        if (!cancelled) setPapers(list);
      },
      (err) => {
        if (!cancelled)
          setError(err instanceof ApiError ? err.message : "Could not load the library.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep progress fresh while anything is still being processed.
  const anyProcessing = papers?.some((p) => p.status === "processing") ?? false;
  useEffect(() => {
    if (!anyProcessing) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [anyProcessing, refresh]);

  const closeDialog = () => {
    if (deleting) return;
    setConfirming(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!confirming) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deletePaper(confirming.paper_id);
      const gone = confirming.paper_id;
      setPapers((prev) => prev?.filter((p) => p.paper_id !== gone) ?? prev);
      setSelected((prev) => prev.filter((x) => x !== gone));
      setConfirming(null);
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : "Could not delete the paper.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="mx-auto min-h-screen max-w-[900px] px-4 py-10 text-neutral-900 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 hover:text-neutral-900">
        <ArrowLeft size={12} /> Back to upload
      </Link>
      <h1 className="mt-4 font-serif text-[30px] font-bold tracking-[-0.04em]">Library</h1>
      <p className="mt-1 text-[12px] text-neutral-500">Every paper you have processed.</p>

      {error && (
        <div role="alert" className="mt-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] text-red-800">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {papers === null && !error && (
        <p className="mt-8 flex items-center gap-2 text-[12px] text-neutral-500">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </p>
      )}

      {papers && papers.length === 0 && (
        <p className="mt-8 rounded-2xl border border-dashed border-neutral-300 p-8 text-center text-[12px] text-neutral-500">
          No papers yet. <Link href="/" className="font-medium text-neutral-900 underline">Upload one</Link> to get started.
        </p>
      )}

      {papers && papers.some((p) => p.status === "complete") && (
        <div className="mt-6 flex items-center justify-between gap-3 text-[11px] text-neutral-600">
          <span>Select 2 to {MAX_COMPARE} ready papers to compare them side by side.</span>
          {selected.length >= 2 ? (
            <Link
              href={`/compare?ids=${selected.map(encodeURIComponent).join(",")}`}
              className="rounded-full bg-neutral-900 px-4 py-1.5 font-medium text-white hover:bg-black"
            >
              Compare ({selected.length})
            </Link>
          ) : (
            <span
              role="link"
              aria-disabled="true"
              className="rounded-full bg-neutral-200 px-4 py-1.5 font-medium text-neutral-500"
            >
              Compare ({selected.length})
            </span>
          )}
        </div>
      )}

      {papers && papers.length > 0 && (
        <ul className="mt-3 space-y-3">
          {papers.map((paper) => (
            <li
              key={paper.paper_id}
              data-testid="library-row"
              className="flex items-center gap-4 rounded-2xl border border-neutral-200 bg-white/80 p-4"
            >
              <input
                type="checkbox"
                aria-label={`Select ${paper.title} for comparison`}
                checked={selected.includes(paper.paper_id)}
                disabled={
                  paper.status !== "complete" ||
                  (!selected.includes(paper.paper_id) && selected.length >= MAX_COMPARE)
                }
                onChange={() => toggle(paper.paper_id)}
                className="shrink-0"
              />
              <div className="min-w-0 flex-1">
                {paper.status === "complete" ? (
                  <a
                    href={`/paper/${encodeURIComponent(paper.paper_id)}`}
                    className="block truncate text-[13px] font-semibold hover:underline"
                  >
                    {paper.title}
                  </a>
                ) : (
                  <span className="block truncate text-[13px] font-semibold">{paper.title}</span>
                )}
                <p className="mt-1 truncate text-[10px] text-neutral-500">
                  {paper.authors.length > 0 ? paper.authors.join(", ") : "Unknown authors"}
                  {" · "}
                  {paper.page_count} page{paper.page_count === 1 ? "" : "s"}
                  {" · "}
                  {formatDate(paper.created_at)}
                </p>
              </div>

              <span
                data-status={paper.status}
                className="shrink-0 rounded-full border border-neutral-200 px-2.5 py-1 text-[10px] text-neutral-700"
              >
                {STATUS_LABEL[paper.status]}
                {paper.status !== "complete" &&
                  ` ${paper.sections_done}/${paper.sections_total}`}
              </span>

              {paper.status !== "complete" && (
                <a
                  href={`/paper/${encodeURIComponent(paper.paper_id)}`}
                  className="shrink-0 text-[10px] font-medium text-neutral-700 hover:underline"
                >
                  View progress
                </a>
              )}

              <button
                type="button"
                onClick={() => setConfirming(paper)}
                aria-label={`Delete ${paper.title}`}
                className="shrink-0 rounded-lg p-2 text-neutral-500 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
          >
            <h2 id="delete-title" className="text-[14px] font-semibold">
              Delete this paper?
            </h2>
            <p className="mt-2 text-[12px] leading-5 text-neutral-600">
              &ldquo;{confirming.title}&rdquo; and its processed sections will be permanently removed.
            </p>
            {deleteError && (
              <p role="alert" className="mt-3 text-[11px] text-red-700">
                {deleteError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeDialog}
                disabled={deleting}
                className="rounded-full border border-neutral-200 px-4 py-1.5 text-[11px] hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                className="rounded-full bg-red-600 px-4 py-1.5 text-[11px] font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
