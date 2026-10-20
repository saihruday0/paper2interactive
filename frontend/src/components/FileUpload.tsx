"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  FileText,
  Loader2,
  UploadCloud,
  X,
} from "lucide-react";

import { ApiError, uploadPaper } from "@/lib/api";
import type { PaperResponse } from "@/types/paper";

/* -------------------------------------------------------------------------- */
/*  Constants & helpers                                                       */
/* -------------------------------------------------------------------------- */

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

/** sessionStorage key prefix used to hand a processed paper to the reader page. */
export const PAPER_CACHE_PREFIX = "paper2interactive:paper:";

/** Best-effort cache so /paper/[id] can render instantly (or offline for demos). */
export function cachePaper(paper: PaperResponse): void {
  try {
    sessionStorage.setItem(
      `${PAPER_CACHE_PREFIX}${paper.paper_id}`,
      JSON.stringify(paper)
    );
  } catch {
    // Storage may be unavailable (private mode / quota); the reader falls back to the API.
  }
}

const PROCESSING_STEPS = [
  "Uploading PDF to parser...",
  "Extracting text & mapping page locations...",
  "Synthesizing structured methodology & simulations...",
] as const;

/** Delays (ms) after which the UI advances to step index 1 and 2 respectively.
 *  The backend is a single request, so these are optimistic progress cues. */
const STEP_ADVANCE_DELAYS_MS = [1800, 5200] as const;

type UploadState =
  | { status: "idle" }
  | { status: "processing"; file: File; step: number }
  | { status: "success"; file: File };

function validateFile(file: File): string | null {
  const nameOk = file.name.toLowerCase().endsWith(".pdf");
  const typeOk = file.type === "" || file.type === "application/pdf";
  if (!nameOk || !typeOk) {
    return "Only PDF files (.pdf) are supported.";
  }
  if (file.size === 0) {
    return "This file is empty. Please choose a valid PDF.";
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File is too large (${formatBytes(file.size)}). The maximum size is 25 MB.`;
  }
  return null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

export interface FileUploadProps {
  /** If provided, called on success instead of the default navigation to /paper/[id]. */
  onSuccess?: (paper: PaperResponse) => void;
  className?: string;
}

export default function FileUpload({ onSuccess, className = "" }: FileUploadProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const mounted = useRef(true);

  const [state, setState] = useState<UploadState>({ status: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isProcessing = state.status === "processing" || state.status === "success";

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  const startUpload = useCallback(
    async (file: File) => {
      setError(null);
      setState({ status: "processing", file, step: 0 });

      // Optimistic step progression while the single request is in flight.
      STEP_ADVANCE_DELAYS_MS.forEach((delay, i) => {
        timers.current.push(
          setTimeout(() => {
            if (!mounted.current) return;
            setState((prev) =>
              prev.status === "processing" && prev.step < i + 1
                ? { ...prev, step: i + 1 }
                : prev
            );
          }, delay)
        );
      });

      try {
        const paper = await uploadPaper(file);
        clearTimers();
        if (!mounted.current) return;

        setState({ status: "success", file });
        cachePaper(paper);

        if (onSuccess) {
          onSuccess(paper);
        } else {
          // Brief pause so the final checkmark is visible before navigation.
          timers.current.push(
            setTimeout(() => router.push(`/paper/${encodeURIComponent(paper.paper_id)}`), 450)
          );
        }
      } catch (err) {
        clearTimers();
        if (!mounted.current) return;
        setState({ status: "idle" });
        setError(
          err instanceof ApiError
            ? err.message
            : "Something went wrong while processing the paper. Please try again."
        );
      }
    },
    [clearTimers, onSuccess, router]
  );

  const handleFile = useCallback(
    (file: File | undefined | null) => {
      if (!file || isProcessing) return;
      const validationError = validateFile(file);
      if (validationError) {
        setError(validationError);
        return;
      }
      void startUpload(file);
    },
    [isProcessing, startUpload]
  );

  /* ----------------------------- Event handlers ---------------------------- */

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isProcessing) return;
    dragDepth.current += 1;
    setIsDragging(true);
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault(); // required to allow dropping
    if (!isProcessing) e.dataTransfer.dropEffect = "copy";
  };

  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    if (isProcessing) return;

    const files = e.dataTransfer.files;
    if (files.length > 1) {
      setError("Please drop a single PDF file.");
      return;
    }
    handleFile(files[0]);
  };

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleFile(e.target.files?.[0]);
    e.target.value = ""; // allow re-selecting the same file after an error
  };

  const openPicker = () => {
    if (!isProcessing) inputRef.current?.click();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openPicker();
    }
  };

  /* --------------------------------- Render -------------------------------- */

  return (
    <div className={`w-full max-w-xl ${className}`}>
      <div
        role="button"
        tabIndex={isProcessing ? -1 : 0}
        aria-disabled={isProcessing}
        aria-label="Upload a research paper PDF. Drag and drop or press Enter to browse."
        onClick={openPicker}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={[
          "relative rounded-2xl border border-dashed p-8 sm:p-10 text-center",
          "bg-slate-900/60 backdrop-blur-sm transition-all duration-200 outline-none",
          "focus-visible:ring-2 focus-visible:ring-cyan-400/60",
          isProcessing ? "cursor-default" : "cursor-pointer",
          isDragging
            ? "border-cyan-400 bg-cyan-950/30 shadow-[0_0_40px_-8px_rgba(34,211,238,0.55)]"
            : error
              ? "border-rose-500/50"
              : "border-slate-700 hover:border-slate-500 hover:bg-slate-900/80",
        ].join(" ")}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={onInputChange}
          tabIndex={-1}
          aria-hidden="true"
        />

        {state.status === "idle" ? (
          <IdleView isDragging={isDragging} />
        ) : (
          <ProcessingView state={state} />
        )}
      </div>

      {/* Inline error */}
      <div aria-live="polite" className="min-h-[2.5rem] mt-3">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-sm text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1 text-left">{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="rounded p-0.5 text-rose-300/70 hover:text-rose-200"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Sub-views                                                                 */
/* -------------------------------------------------------------------------- */

function IdleView({ isDragging }: { isDragging: boolean }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <div
        className={`flex h-14 w-14 items-center justify-center rounded-xl border transition-colors ${
          isDragging
            ? "border-cyan-400/60 bg-cyan-400/10 text-cyan-300"
            : "border-slate-700 bg-slate-800/70 text-slate-400"
        }`}
      >
        <UploadCloud className="h-7 w-7" aria-hidden="true" />
      </div>
      <div>
        <p className="text-base font-medium text-slate-100">
          {isDragging ? "Release to upload" : "Drag & drop your research paper"}
        </p>
        <p className="mt-1 text-sm text-slate-400">
          or <span className="text-cyan-400 underline-offset-2 hover:underline">browse files</span>
        </p>
      </div>
      <p className="text-xs text-slate-500">PDF only · up to 25 MB</p>
    </div>
  );
}

function ProcessingView({
  state,
}: {
  state: Extract<UploadState, { status: "processing" | "success" }>;
}) {
  const done = state.status === "success";
  const activeStep = state.status === "processing" ? state.step : PROCESSING_STEPS.length;

  return (
    <div className="flex flex-col items-center gap-6" aria-live="polite">
      <div className="flex max-w-full items-center gap-3 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2">
        <FileText className="h-5 w-5 shrink-0 text-cyan-400" aria-hidden="true" />
        <div className="min-w-0 text-left">
          <p className="truncate text-sm font-medium text-slate-100">{state.file.name}</p>
          <p className="text-xs text-slate-500">{formatBytes(state.file.size)}</p>
        </div>
      </div>

      <ol className="w-full space-y-3 text-left">
        {PROCESSING_STEPS.map((label, i) => {
          const isComplete = i < activeStep;
          const isActive = i === activeStep;
          return (
            <li
              key={label}
              className={`flex items-center gap-3 text-sm transition-colors duration-300 ${
                isComplete
                  ? "text-slate-300"
                  : isActive
                    ? "text-cyan-300"
                    : "text-slate-600"
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all duration-300 ${
                  isComplete
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-400"
                    : isActive
                      ? "border-cyan-400/60 bg-cyan-400/10 shadow-[0_0_14px_-2px_rgba(34,211,238,0.6)]"
                      : "border-slate-700"
                }`}
              >
                {isComplete ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : isActive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
                )}
              </span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>

      <p className="text-xs text-slate-500">
        {done ? "Done — opening your interactive reader..." : "This can take up to a minute for long papers."}
      </p>
    </div>
  );
}