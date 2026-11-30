'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import { getLevel, getPaper, getPaperStatus, retrySection } from '@/lib/api';
import { DEMO_PAPER_ID } from '@/lib/demoPaper';
import type { PaperProgress, PaperResponse } from '@/types/paper';
import ProcessingProgress from '@/components/ProcessingProgress';
import PaperViewer from '@/components/PaperViewer';
import InteractiveDemo from '@/components/InteractiveDemo';
import AskPanel from '@/components/AskPanel';
import LevelToggle from '@/components/LevelToggle';
import Prerequisites from '@/components/Prerequisites';
import { useReadingLevel, withSummaries } from '@/lib/level';
import SimilarPapers from '@/components/SimilarPapers';
import { PostReadingSection, PreQuizBanner } from '@/components/UnderstandingSteps';

type LoadState =
  | { status: 'loading' }
  | { status: 'processing'; progress: PaperProgress }
  | { status: 'error'; message: string }
  | { status: 'ready'; paper: PaperResponse };

function TopBar() {
  return (
    <header className="sticky top-0 z-50 border-b border-neutral-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm text-neutral-700 transition-colors hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Upload New Paper
        </Link>
        <span className="text-sm font-semibold tracking-tight text-neutral-900">
          Paper<span className="text-neutral-400">2</span>Interactive
        </span>
      </div>
    </header>
  );
}

function LoadingSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
    >
      <div className="mb-10 flex items-center gap-3 text-sm text-neutral-500">
        <Loader2
          className="h-4 w-4 animate-spin text-neutral-500"
          aria-hidden="true"
        />
        Loading paper&hellip;
      </div>
      <div className="animate-pulse space-y-4">
        <div className="h-5 w-32 rounded-full bg-neutral-200" />
        <div className="h-10 w-3/4 rounded bg-neutral-200" />
        <div className="h-4 w-1/3 rounded bg-neutral-100" />
        <div className="mt-10 space-y-3">
          <div className="h-4 w-full rounded bg-neutral-100" />
          <div className="h-4 w-11/12 rounded bg-neutral-100" />
          <div className="h-4 w-10/12 rounded bg-neutral-100" />
        </div>
        <div className="mt-10 h-48 rounded-lg border border-neutral-200 bg-neutral-100/40" />
      </div>
    </div>
  );
}

function ReadyView({ paper, isDemo }: { paper: PaperResponse; isDemo: boolean }) {
  const [level, setLevel] = useReadingLevel();
  const [levelState, setLevelState] = useState<{
    key: string;
    summaries: string[] | null;
    error: string | null;
  } | null>(null);
  const key = `${paper.paper_id}:${level}`;

  useEffect(() => {
    // The student level is the stored summaries; the bundled demo has no backend.
    if (isDemo || level === 'student') return;
    let cancelled = false;
    getLevel(paper.paper_id, level)
      .then((out) => {
        if (!cancelled) setLevelState({ key, summaries: out.summaries, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLevelState({
            key,
            summaries: null,
            error: err instanceof Error ? err.message : 'Could not load this level.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isDemo, level, paper.paper_id, key]);

  const current = level !== 'student' && levelState?.key === key ? levelState : null;
  const busy = !isDemo && level !== 'student' && current === null;
  const shown = withSummaries(paper, current?.summaries ?? null);

  return (
    <>
      {!isDemo && (
        <>
          <LevelToggle
            level={level}
            onChange={setLevel}
            busy={busy}
            error={current?.error ?? null}
          />
          <Prerequisites paperId={paper.paper_id} />
        </>
      )}
      <PreQuizBanner paperId={paper.paper_id} />
      <PaperViewer
        key={paper.paper_id}
        paper={shown}
        extras={!isDemo ? <AskPanel paperId={paper.paper_id} /> : undefined}
      >
        <InteractiveDemo
          key={paper.paper_id}
          config={paper.interactive_config}
          sectionCount={paper.sections.length}
        />
      </PaperViewer>
      <PostReadingSection paperId={paper.paper_id} />
      {!isDemo && (
        <div className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
          <SimilarPapers paperId={paper.paper_id} />
        </div>
      )}
    </>
  );
}

function PaperContent() {
  const routeParams = useParams();
  const id = Array.isArray(routeParams?.id)
    ? routeParams.id[0]
    : (routeParams?.id as string | undefined);

  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!id) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Poll the per-section status until the paper is complete (or stops failed).
    const poll = async () => {
      try {
        if (id === DEMO_PAPER_ID) {
          const paper = await getPaper(id);
          if (!cancelled) setState({ status: 'ready', paper });
          return;
        }
        const progress = await getPaperStatus(id);
        if (cancelled) return;
        if (progress.status === 'complete') {
          const paper = await getPaper(id);
          if (!cancelled) setState({ status: 'ready', paper });
          return;
        }
        setState({ status: 'processing', progress });
        if (progress.status === 'processing') timer = setTimeout(poll, 1000);
      } catch (err: unknown) {
        if (cancelled) return;
        setState({
          status: 'error',
          message:
            err instanceof Error && err.message
              ? err.message
              : 'The paper could not be loaded.',
        });
      }
    };
    void poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [id, attempt]);

  const handleRetry = async (index: number) => {
    if (!id) return;
    setRetrying(true);
    try {
      await retrySection(id, index);
      setAttempt((a) => a + 1); // restart polling
    } catch (err: unknown) {
      setState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Retry failed.',
      });
    } finally {
      setRetrying(false);
    }
  };

  return (
    <>
      {state.status === 'loading' && <LoadingSkeleton />}

      {state.status === 'processing' && (
        <ProcessingProgress
          progress={state.progress}
          onRetry={handleRetry}
          retrying={retrying}
        />
      )}

      {state.status === 'error' && (
        <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-8"
          >
            <AlertTriangle
              className="mx-auto mb-4 h-8 w-8 text-rose-600"
              aria-hidden="true"
            />
            <h1 className="text-lg font-semibold text-neutral-900">
              Couldn&apos;t load this paper
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-500">
              {state.message}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setState({ status: 'loading' });
                  setAttempt((a) => a + 1);
                }}
                className="inline-flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-4 py-2 text-sm text-neutral-800 transition-colors hover:border-neutral-400 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </button>
              <Link
                href="/"
                className="rounded-md px-4 py-2 text-sm text-neutral-500 transition-colors hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                Back to upload
              </Link>
            </div>
          </div>
        </div>
      )}

      {state.status === 'ready' && (
        <ReadyView paper={state.paper} isDemo={id === DEMO_PAPER_ID} />
      )}
    </>
  );
}

export default function PaperPage() {
  return (
    <div className="min-h-screen bg-[#fafafc] text-neutral-900">
      <TopBar />
      <Suspense fallback={<LoadingSkeleton />}>
        <PaperContent />
      </Suspense>
    </div>
  );
}