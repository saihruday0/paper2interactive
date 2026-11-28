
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
import type { PaperProgress } from "@/types/paper";

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
const PROCESSING_STEPS = [
  "Uploading PDF to parser...",
  "Extracting text...",
  "Synthesizing structured methodology...",
] as const;

const STEP_ADVANCE_DELAYS_MS = [1800, 5200] as const;

const MAX_PARALLEL_UPLOADS = 3;

type BatchItem = {
  id: number;
  file: File;
  status: "queued" | "uploading" | "done" | "error";
  paperId?: string;
  error?: string;
};

type UploadState =
  | { status: "idle" }
  | { status: "processing"; file: File; step: number }
  | { status: "success"; file: File };

export interface FileUploadProps {
  onUploadSuccess?: (paper: PaperProgress) => void;
  /** Backward-compatible callback name. */
  onSuccess?: (paper: PaperProgress) => void;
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

  // A multi-file batch stays on screen (locking the drop zone) until dismissed.
  const [batch, setBatch] = useState<BatchItem[] | null>(null);
  const batchBusy =
    batch !== null &&
    batch.some((i) => i.status === "queued" || i.status === "uploading");

  const isBusy =
    state.status === "processing" ||
    state.status === "success" ||
    batch !== null;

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

  const patchItem = useCallback((id: number, patch: Partial<BatchItem>) => {
    if (!mounted.current) return;
    setBatch((prev) =>
      prev ? prev.map((i) => (i.id === id ? { ...i, ...patch } : i)) : prev
    );
  }, []);

  const startBatch = useCallback(
    async (files: File[]) => {
      setError(null);
      const items: BatchItem[] = files.map((file, id) => {
        const invalid = validateFile(file);
        return invalid
          ? { id, file, status: "error", error: invalid }
          : { id, file, status: "queued" };
      });
      setBatch(items);

      const queue = items.filter((i) => i.status === "queued");
      const callback = onUploadSuccess ?? onSuccess;

      const worker = async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          patchItem(item.id, { status: "uploading" });
          try {
            const paper = await uploadPaper(item.file);
            patchItem(item.id, { status: "done", paperId: paper.paper_id });
            callback?.(paper);
          } catch (err) {
            patchItem(item.id, {
              status: "error",
              error:
                err instanceof ApiError
                  ? err.message
                  : "Something went wrong while uploading this paper.",
            });
          }
        }
      };

      await Promise.all(
        Array.from({ length: MAX_PARALLEL_UPLOADS }, () => worker())
      );
    },
    [onUploadSuccess, onSuccess, patchItem]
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

  const handleFiles = useCallback(
    (list: FileList | File[] | null | undefined) => {
      const files = Array.from(list ?? []);
      if (files.length === 0 || isBusy) return;
      if (files.length === 1) {
        setBatch(null);
        handleFile(files[0]);
      } else {
        void startBatch(files);
      }
    },
    [isBusy, handleFile, startBatch]
  );

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFiles(event.target.files);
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

    handleFiles(event.dataTransfer.files);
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
        multiple
        className="sr-only"
        onChange={handleInputChange}
        tabIndex={-1}
        aria-label="Choose a research paper PDF"
      />

      <div
        role={isBusy ? undefined : "button"}
        tabIndex={isBusy ? undefined : 0}
        aria-disabled={isBusy && !batch}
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
        {batch ? (
          <BatchView
            items={batch}
            busy={batchBusy}
            onReset={() => setBatch(null)}
          />
        ) : state.status === "idle" ? (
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
              Choose one or more files from your device or drag them into this space.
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

        {state.status === "idle" && !batch && (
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

function BatchView({
  items,
  busy,
  onReset,
}: {
  items: BatchItem[];
  busy: boolean;
  onReset: () => void;
}) {
  const ok = items.filter((i) => i.status === "done").length;
  const failed = items.filter((i) => i.status === "error").length;

  return (
    <div className="mx-auto w-full max-w-md text-left" aria-busy={busy}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold text-neutral-900">
          {busy ? "Uploading papers" : "Uploads finished"}
        </h3>
        <span className="font-mono text-[10px] tabular-nums text-neutral-500">
          {ok}/{items.length} uploaded{failed > 0 ? ` · ${failed} failed` : ""}
        </span>
      </div>

      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            data-status={item.status}
            className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-white/90 p-3"
          >
            <FileText size={16} className="mt-0.5 shrink-0 text-neutral-500" />
            <div className="min-w-0 flex-1">
              <p
                title={item.file.name}
                className="truncate text-[11px] font-semibold text-neutral-900"
              >
                {item.file.name}
              </p>
              {item.status === "error" ? (
                <p role="alert" className="mt-0.5 text-[10px] leading-4 text-red-700">
                  {item.error}
                </p>
              ) : (
                <p className="mt-0.5 text-[10px] text-neutral-500">
                  {formatBytes(item.file.size)}
                </p>
              )}
            </div>
            {item.status === "done" && item.paperId ? (
              <a
                href={`/paper/${encodeURIComponent(item.paperId)}`}
                className="shrink-0 text-[10px] font-medium text-emerald-700 hover:underline"
              >
                Open
              </a>
            ) : item.status === "error" ? (
              <AlertCircle size={14} className="shrink-0 text-red-600" />
            ) : (
              <span className="shrink-0 font-mono text-[9px] uppercase text-neutral-500">
                {item.status === "uploading" ? "Uploading…" : "Queued"}
              </span>
            )}
          </li>
        ))}
      </ul>

      {!busy && (
        <div className="mt-4 flex items-center gap-4 text-[10px]">
          <a href="/library" className="font-medium text-neutral-900 hover:underline">
            View library
          </a>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onReset();
            }}
            className="text-neutral-600 hover:text-neutral-900"
          >
            Upload more
          </button>
        </div>
      )}
    </div>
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
