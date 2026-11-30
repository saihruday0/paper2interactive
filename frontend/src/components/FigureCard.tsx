'use client';

import { figureUrl } from '@/lib/api';
import type { PaperFigure } from '@/types/paper';

/**
 * A figure or table cut out of the PDF, with the paper's own caption and page.
 * The image is served by the backend; the caption is parser text.
 */
export default function FigureCard({
  paperId,
  figure,
}: {
  paperId: string;
  figure: PaperFigure;
}) {
  const title = figure.label || (figure.kind === 'table' ? 'Table' : 'Figure');
  const alt = figure.caption ? `${title}: ${figure.caption}` : `${title} from page ${figure.page_number}`;
  return (
    <figure
      id={`figure-${figure.id}`}
      data-testid="paper-figure"
      data-kind={figure.kind}
      className="mt-4 max-w-2xl rounded-md border border-neutral-200/80 bg-white p-3"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- served by the API, size unknown up front */}
      <img
        src={figureUrl(paperId, figure.id)}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="mx-auto h-auto max-h-[28rem] w-auto max-w-full"
      />
      <figcaption className="mt-2 text-xs leading-relaxed text-neutral-600">
        {figure.label && <span className="font-semibold text-neutral-800">{figure.label}. </span>}
        {figure.caption}{' '}
        <span className="text-neutral-400">(page {figure.page_number})</span>
      </figcaption>
    </figure>
  );
}
