'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getAnalytics } from '@/lib/api';
import type { AnalyticsOut } from '@/types/paper';
import UnderstandingDashboard from '@/components/UnderstandingDashboard';

function UnderstandingContent() {
  const params = useParams();
  const id = Array.isArray(params?.id) ? params.id[0] : (params?.id as string | undefined);
  const [data, setData] = useState<AnalyticsOut | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    getAnalytics(id)
      .then((a) => !cancelled && setData(a))
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load analytics.');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="min-h-screen bg-[#fafafc] text-neutral-900">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link
          href={`/paper/${id ?? ''}`}
          className="inline-flex items-center gap-2 text-sm text-neutral-700 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to paper
        </Link>
        <h1 className="mb-6 mt-4 text-2xl font-semibold tracking-tight">My understanding</h1>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        {!data && !error && <p role="status" className="text-sm text-neutral-500">Loading&hellip;</p>}
        {data && <UnderstandingDashboard analytics={data} />}
      </div>
    </div>
  );
}

// useParams() needs a Suspense boundary for the production build (cacheComponents).
export default function UnderstandingPage() {
  return (
    <Suspense fallback={null}>
      <UnderstandingContent />
    </Suspense>
  );
}
