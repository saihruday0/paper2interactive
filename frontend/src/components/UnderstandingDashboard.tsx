import type { AnalyticsOut, ConceptStatus } from '@/types/paper';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

const STATUS_STYLE: Record<ConceptStatus, string> = {
  understood: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  weak: 'bg-rose-50 text-rose-800 border-rose-200',
  untested: 'bg-neutral-50 text-neutral-600 border-neutral-200',
};

/** One bar of the pre-vs-post comparison; the only chart, since it is one comparison. */
function ScoreBar({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-12 text-neutral-600">{label}</span>
      <div
        className="h-3 flex-1 overflow-hidden rounded-full bg-neutral-100"
        role="img"
        aria-label={`${label} score ${pct(value)}`}
      >
        <div
          className="h-full rounded-full bg-neutral-800"
          style={{ width: `${Math.round((value ?? 0) * 100)}%` }}
        />
      </div>
      <span className="w-12 text-right font-medium text-neutral-900">{pct(value)}</span>
    </div>
  );
}

export default function UnderstandingDashboard({ analytics }: { analytics: AnalyticsOut }) {
  const { pre_score: pre, post_score: post } = analytics;
  const change = pre !== null && post !== null ? Math.round((post - pre) * 100) : null;

  return (
    <div className="space-y-8">
      <section aria-label="Pre vs post" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="text-base font-semibold text-neutral-900">Before vs. after reading</h2>
        <div className="mt-4 space-y-2">
          <ScoreBar label="Pre" value={pre} />
          <ScoreBar label="Post" value={post} />
        </div>
        <p className="mt-3 text-sm text-neutral-600" data-testid="change">
          {change === null
            ? 'Take both quizzes to see how much you learned.'
            : `Change: ${change >= 0 ? '+' : ''}${change} percentage points.`}
        </p>
        <p className="mt-1 text-xs text-neutral-500">
          Latest attempts only ({analytics.pre_attempts} pre, {analytics.post_attempts} post,{' '}
          {analytics.explain_attempts} explanations).
        </p>
      </section>

      <section aria-label="Concepts" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="text-base font-semibold text-neutral-900">Concepts</h2>
        <p className="mt-1 text-xs text-neutral-500">
          Understood means the average of the post-quiz and explain-it-back scores is at least 70%.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Concept</th>
                <th className="py-2 pr-4 font-medium">Pre</th>
                <th className="py-2 pr-4 font-medium">Post</th>
                <th className="py-2 pr-4 font-medium">Explain</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {analytics.concepts.map((c) => (
                <tr key={c.concept} className="border-t border-neutral-100">
                  <td className="py-2 pr-4 text-neutral-900">{c.concept}</td>
                  <td className="py-2 pr-4">{pct(c.pre_score)}</td>
                  <td className="py-2 pr-4">{pct(c.post_score)}</td>
                  <td className="py-2 pr-4">{pct(c.explain_score)}</td>
                  <td className="py-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[c.status]}`}
                    >
                      {c.status === 'weak' ? 'Weak' : c.status === 'understood' ? 'Understood' : 'Untested'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
