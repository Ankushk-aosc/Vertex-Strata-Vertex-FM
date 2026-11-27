import { useApi, useMutation, useParams } from '@vertex/web-platform';
import { useState } from 'react';

export function OwnerPortal() {
  const api = useApi();
  const { schemeId } = useParams({ strict: false }) as { schemeId?: string };
  const [question, setQuestion] = useState('');
  const search = useMutation({
    mutationFn: async (submittedQuestion: string) => {
      const { data, response } = await api.POST('/ai/owner/by-laws', {
        body: { question: submittedQuestion, schemeId },
      });
      if (response.status === 403) throw new Error('Sign in with an owner account to ask about by-laws.');
      if (response.status === 429) throw new Error('Too many questions. Wait a moment and try again.');
      if (!data) throw new Error('By-law search is temporarily unavailable. Please try again.');
      return data.sources;
    },
  });
  const download = useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.GET('/documents/{id}/download', { params: { path: { id } } });
      if (!data?.url) throw new Error('The document could not be opened.');
      window.location.assign(data.url);
    },
  });

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
      <header>
        <h1 className="text-3xl font-semibold">Owner portal</h1>
        <p className="mt-2">Ask a question to find relevant passages in your scheme’s by-laws.</p>
      </header>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        const value = question.trim();
        if (value && !search.isPending) search.mutate(value);
      }}>
        <label className="block font-medium" htmlFor="by-law-question">Your by-law question</label>
        <textarea id="by-law-question" className="block w-full rounded border p-3" rows={3}
          value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={400} required />
        <button type="submit" disabled={search.isPending || !question.trim()}
          className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
          {search.isPending ? 'Searching…' : 'Ask a question'}
        </button>
      </form>
      <section aria-live="polite" aria-label="By-law answers" className="space-y-4">
        {search.error && <p role="alert">{search.error.message}</p>}
        {download.error && <p role="alert">{download.error.message}</p>}
        {search.data?.length === 0 && <p>No relevant passage was found in the by-laws available to you.</p>}
        {search.data?.map((source) => (
          <article key={`${source.documentId}:${source.page}`} className="space-y-2 rounded border p-4">
            <button type="button" className="font-medium underline" disabled={download.isPending}
              onClick={() => download.mutate(source.documentId)}>
              {source.title} · p. {source.page}
            </button>
            <blockquote className="whitespace-pre-wrap">{source.excerpt}</blockquote>
          </article>
        ))}
      </section>
    </main>
  );
}
