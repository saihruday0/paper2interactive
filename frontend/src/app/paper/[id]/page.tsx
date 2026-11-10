'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import { getPaper } from '@/lib/api';
import type { PaperResponse } from '@/types/paper';
import PaperViewer from '@/components/PaperViewer';
import InteractiveDemo from '@/components/InteractiveDemo';

type LoadState =
  | { status: 'loading' }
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

function PaperContent() {
  const routeParams = useParams();
  const id = Array.isArray(routeParams?.id)
    ? routeParams.id[0]
    : (routeParams?.id as string | undefined);

  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return;

    let cancelled = false;
    setState({ status: 'loading' });

    getPaper(id)
      .then((paper) => {
        if (!cancelled) setState({ status: 'ready', paper });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          status: 'error',
          message:
            err instanceof Error && err.message
              ? err.message
              : 'The paper could not be loaded.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  return (
    <>
      {state.status === 'loading' && <LoadingSkeleton />}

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
                onClick={() => setAttempt((a) => a + 1)}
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
        <PaperViewer key={state.paper.paper_id} paper={state.paper}>
          <InteractiveDemo
            key={state.paper.paper_id}
            config={state.paper.interactive_config}
          />
        </PaperViewer>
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