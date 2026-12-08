/** A feature the approved design shows that the backend does not provide yet (FE-01). Says so; shows no sample data. */
import { useParams } from '@vertex/web-platform';
import { Clock } from 'lucide-react';
import { SOON } from './strata-nav';

export function SoonPage() {
  const { feature } = useParams({ strict: false }) as { feature?: string };
  const f = feature ? SOON[feature] : undefined;
  return (
    <section aria-labelledby="soon-title" className="rounded-xl border border-[#E5EEF5] bg-white p-8 text-center shadow-[0_1px_3px_rgba(8,41,74,0.03)]">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#DDF5F4]">
        <Clock className="h-6 w-6 text-[#008F87]" aria-hidden="true" />
      </span>
      <h1 id="soon-title" className="mt-4 text-lg font-black text-[#102747]">
        {f?.title ?? 'Page not found'}
      </h1>
      <p className="mx-auto mt-2 max-w-lg text-sm text-[#71849A]">{f ? `Not available yet. ${f.detail}` : 'This page does not exist.'}</p>
    </section>
  );
}
