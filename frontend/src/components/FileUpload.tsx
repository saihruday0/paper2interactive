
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
  LoaderCircle,
  Plus,
  Upload,
  X,
} from "lucide-react";

import { ApiError, uploadPaper } from "@/lib/api";
import type { PaperResponse } from "@/types/paper";

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const PAPER_CACHE_PREFIX = "paper2interactive:paper:";

export function cachePaper(paper: PaperResponse): void {
  try {
    sessionStorage.setItem(
      `${PAPER_CACHE_PREFIX}${paper.paper_id}`,
      JSON.stringify(paper)
    );
  } catch {
    // The reader can fall back to the API if session storage is unavailable.
  }
}

const PROCESSING_STEPS = [
  "Uploading PDF to parser...",
  "Extracting text...",
  "Synthesizing structured methodology...",
] as const;

const STEP_ADVANCE_DELAYS_MS = [1800, 5200] as const;

type UploadState =
  | { status: "idle" }
  | { status: "processing"; file: File; step: number }
  | { status: "success"; file: File };

export interface FileUploadProps {
  onUploadSuccess?: (paper: PaperResponse) => void;
  /** Backward-compatible callback name. */
  onSuccess?: (paper: PaperResponse) => void;
  className?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateFile(file: File): string | null {
  const isPdfName = file.name.toLowerCase().endsWith(".pdf");
  const isPdfType = file.type === "" || file.type === "application/pdf";

  if (!isPdfName || !isPdfType) {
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

export default function FileUpload({
  onUploadSuccess,
  onSuccess,
  className = "",
}: FileUploadProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const mounted = useRef(false);

  const [state, setState] = useState<UploadState>({ status: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isBusy =
    state.status === "processing" || state.status === "success";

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
      clearTimers();
      setError(null);
      setState({ status: "processing", file, step: 0 });

      STEP_ADVANCE_DELAYS_MS.forEach((delay, index) => {
        timers.current.push(
          setTimeout(() => {
            if (!mounted.current) return;

            setState((previous) =>
              previous.status === "processing" &&
              previous.step < index + 1
                ? { ...previous, step: index + 1 }
                : previous
            );
          }, delay)
        );
      });

      try {
        const paper = await uploadPaper(file);
        clearTimers();

        if (!mounted.current) return;

        cachePaper(paper);
        setState({ status: "success", file });

        const callback = onUploadSuccess ?? onSuccess;

        if (callback) {
          callback(paper);
        } else {
          timers.current.push(
            setTimeout(() => {
              if (mounted.current) {
                router.push(
                  `/paper/${encodeURIComponent(paper.paper_id)}`
                );
              }
            }, 650)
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
    [clearTimers, onUploadSuccess, onSuccess, router]
  );

  const handleFile = useCallback(
    (file: File | undefined | null) => {
      if (!file || isBusy) return;

      const validationError = validateFile(file);

      if (validationError) {
        setError(validationError);
        return;
      }

      void startUpload(file);
    },
    [isBusy, startUpload]
  );

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const openPicker = () => {
    if (!isBusy) inputRef.current?.click();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPicker();
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (isBusy) return;

    dragDepth.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();

    if (!isBusy) {
      event.dataTransfer.dropEffect = "copy";
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();

    dragDepth.current = Math.max(0, dragDepth.current - 1);

    if (dragDepth.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);

    if (isBusy) return;

    const files = event.dataTransfer.files;

    if (files.length > 1) {
      setError("Please drop a single PDF file.");
      return;
    }

    handleFile(files[0]);
  };

  return (
    <section
      className={[
        "w-full rounded-3xl border border-neutral-200/80",
        "bg-white/80 shadow-[0_12px_40px_rgba(0,0,0,0.06)]",
        "backdrop-blur-xl",
        className,
      ].join(" ")}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="sr-only"
        onChange={handleInputChange}
        tabIndex={-1}
        aria-label="Choose a research paper PDF"
      />

      <div
        role={isBusy ? undefined : "button"}
        tabIndex={isBusy ? undefined : 0}
        aria-disabled={isBusy}
        aria-label="Import or drop your paper PDF"
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={[
          "rounded-t-3xl px-5 py-9 text-center sm:px-8 sm:py-11",
          "outline-none transition-colors duration-200",
          isBusy ? "cursor-default" : "cursor-pointer",
          isDragging
            ? "bg-sky-50 ring-2 ring-inset ring-sky-300"
            : "bg-transparent",
          !isBusy && !isDragging
            ? "hover:bg-neutral-50/80 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-300"
            : "",
        ].join(" ")}
      >
        {state.status === "idle" ? (
          <div className="flex flex-col items-center">
            <div
              className={[
                "mb-5 flex h-[58px] w-[58px] items-center justify-center",
                "rounded-2xl border bg-white shadow-sm transition-colors",
                isDragging
                  ? "border-sky-300 text-sky-700"
                  : "border-neutral-200 text-neutral-500",
              ].join(" ")}
            >
              {isDragging ? (
                <Upload size={22} strokeWidth={1.6} />
              ) : (
                <Plus size={23} strokeWidth={1.4} />
              )}
            </div>

            <h2 className="text-[14px] font-semibold tracking-[-0.025em] text-neutral-900">
              {isDragging
                ? "Release to upload your paper"
                : "Import or drop your paper PDF"}
            </h2>

            <p className="mt-2 max-w-sm text-[11px] leading-5 text-neutral-500">
              Choose a file from your device or drag it into this space.
            </p>

            <span className="mt-5 inline-flex h-8 items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 text-[10px] font-medium text-neutral-700 shadow-sm">
              <Upload size={12} />
              Browse PDF
            </span>

            <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.12em] text-neutral-400">
              PDF only · Maximum 25 MB
            </p>
          </div>
        ) : (
          <ProcessingView state={state} />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200/80 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white/80 px-2.5 py-1.5 text-[10px] text-neutral-600">
            <Check size={11} className="text-emerald-600" />
            Source-grounded
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white/80 px-2.5 py-1.5 text-[10px] text-neutral-600">
            <FileText size={11} />
            Research PDF
          </span>
        </div>

        {state.status === "idle" && (
          <span className="font-mono text-[9px] uppercase tracking-wider text-neutral-400">
            Ready to import
          </span>
        )}

        {state.status === "processing" && (
          <span className="inline-flex items-center gap-1.5 text-[10px] text-neutral-600">
            <LoaderCircle
              size={12}
              className="animate-spin"
            />
            Processing
          </span>
        )}

        {state.status === "success" && (
          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-emerald-700">
            <Check size={12} />
            Complete
          </span>
        )}
      </div>

      <div aria-live="polite" className="px-4 pb-3 sm:px-5">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] text-red-800"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" />

            <span className="flex-1 leading-5">{error}</span>

            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="rounded p-0.5 text-red-700 hover:bg-red-100"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function ProcessingView({
  state,
}: {
  state: Extract<UploadState, { status: "processing" | "success" }>;
}) {
  const isComplete = state.status === "success";
  const activeStep = isComplete
    ? PROCESSING_STEPS.length
    : state.step;

  return (
    <div
      className="mx-auto w-full max-w-md text-left"
      aria-live="polite"
      aria-busy={!isComplete}
    >
      <div className="mb-6 flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white/90 p-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700">
          <FileText size={20} strokeWidth={1.6} />
        </div>

        <div className="min-w-0 flex-1">
          <p
            title={state.file.name}
            className="truncate text-[12px] font-semibold text-neutral-900"
          >
            {state.file.name}
          </p>

          <p className="mt-1 text-[10px] text-neutral-500">
            {formatBytes(state.file.size)} · PDF document
          </p>
        </div>

        <span className="shrink-0 rounded-full border border-neutral-200 px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-neutral-500">
          PDF
        </span>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold text-neutral-900">
          {isComplete ? "Paper processed" : "Preparing your paper"}
        </h3>

        <span className="font-mono text-[10px] tabular-nums text-neutral-500">
          {activeStep}/{PROCESSING_STEPS.length}
        </span>
      </div>

      <ol className="space-y-3.5">
        {PROCESSING_STEPS.map((label, index) => {
          const complete = index < activeStep;
          const active = index === activeStep && !isComplete;

          return (
            <li
              key={label}
              className="flex items-center gap-3"
            >
              <span
                className={[
                  "flex h-[22px] w-[22px] shrink-0 items-center justify-center",
                  "rounded-full border transition-colors duration-200",
                  complete
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : active
                      ? "border-neutral-300 bg-white text-neutral-700"
                      : "border-neutral-200 bg-neutral-50 text-neutral-300",
                ].join(" ")}
              >
                {complete ? (
                  <Check size={12} strokeWidth={2.2} />
                ) : active ? (
                  <LoaderCircle size={12} className="animate-spin" />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-neutral-300" />
                )}
              </span>

              <span
                className={[
                  "text-[11px] transition-colors duration-200",
                  complete
                    ? "text-neutral-700"
                    : active
                      ? "font-medium text-neutral-900"
                      : "text-neutral-400",
                ].join(" ")}
              >
                {label}
              </span>

              {complete && (
                <span className="ml-auto font-mono text-[9px] text-emerald-700">
                  DONE
                </span>
              )}

              {active && (
                <span className="ml-auto font-mono text-[9px] text-neutral-500">
                  IN PROGRESS
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="mt-5 text-[10px] leading-5 text-neutral-500">
        {isComplete
          ? "Your interactive paper is ready."
          : "Processing time depends on the paper length and server response."}
      </p>
    </div>
  );
}
