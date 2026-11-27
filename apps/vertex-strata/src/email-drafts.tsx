import { useApi, useMutation, useQuery, useQueryClient } from '@vertex/web-platform';
import { useState } from 'react';

interface Draft {
  id: string;
  status: 'generated' | 'edited';
  sourceEmail: { from: string; subject?: string; body: string };
  senderMatched: boolean;
  warning: string | null;
  draft: string;
}

export function OwnerEmailDraftsPage() {
  const api = useApi();
  const cache = useQueryClient();
  const [from, setFrom] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [selected, setSelected] = useState<Draft | null>(null);
  const [editedText, setEditedText] = useState('');
  const drafts = useQuery({
    queryKey: ['ai-owner-drafts'],
    queryFn: async () => {
      const { response } = await api.GET('/ai/drafts');
      if (!response.ok) throw new Error('Unable to load saved drafts.');
      return await response.json() as { data: Draft[] };
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      const response = await api.POST('/ai/drafts', { body: { sourceEmail: { from, subject, body } } });
      if (!response.response.ok) throw new Error('Unable to create a reply draft.');
      return await response.response.json() as Draft;
    },
    onSuccess: async (draft) => {
      setSelected(draft);
      setEditedText(draft.draft);
      await cache.invalidateQueries({ queryKey: ['ai-owner-drafts'] });
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!selected) return;
      const response = await api.PATCH('/ai/drafts/{id}', { params: { path: { id: selected.id } }, body: { draft: editedText } });
      if (!response.response.ok) throw new Error('Unable to save the reviewed draft.');
      return await response.response.json() as Draft;
    },
    onSuccess: async (draft) => {
      if (draft) {
        setSelected(draft);
        setEditedText(draft.draft);
      }
      await cache.invalidateQueries({ queryKey: ['ai-owner-drafts'] });
    },
  });
  const discard = useMutation({
    mutationFn: async () => {
      if (!selected) return;
      const { error } = await api.POST('/ai/drafts/{id}/discard', { params: { path: { id: selected.id } } });
      if (error) throw new Error('Unable to discard this draft.');
    },
    onSuccess: async () => {
      setSelected(null);
      await cache.invalidateQueries({ queryKey: ['ai-owner-drafts'] });
    },
  });

  return (
    <main className="mx-auto grid max-w-6xl gap-8 px-5 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
      <section className="space-y-5">
        <header>
          <h1 className="text-3xl font-semibold">Owner email replies</h1>
          <p className="mt-2">Create a suggested reply. Review and edit it before using it in your email app.</p>
        </header>
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (!create.isPending) create.mutate();
        }}>
          <label className="block space-y-1">
            <span>Owner email address</span>
            <input className="block w-full rounded border p-2" type="email" required value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="block space-y-1">
            <span>Subject</span>
            <input className="block w-full rounded border p-2" value={subject} maxLength={998} onChange={(event) => setSubject(event.target.value)} />
          </label>
          <label className="block space-y-1">
            <span>Received email</span>
            <textarea className="block w-full rounded border p-3" rows={7} required maxLength={20_000} value={body} onChange={(event) => setBody(event.target.value)} />
          </label>
          <button disabled={create.isPending} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
            {create.isPending ? 'Preparing draft…' : 'Create reply draft'}
          </button>
          {create.error && <p role="alert">{create.error.message}</p>}
        </form>
        <section aria-label="Saved drafts" className="space-y-2">
          <h2 className="text-xl font-semibold">Saved drafts</h2>
          {drafts.error && <p role="alert">{drafts.error.message}</p>}
          {drafts.data?.data.map((draft) => (
            <button key={draft.id} type="button" onClick={() => {
              setSelected(draft);
              setEditedText(draft.draft);
            }} className="block w-full rounded border p-3 text-left hover:bg-slate-50">
              {draft.sourceEmail.from} · {draft.status}
            </button>
          ))}
        </section>
      </section>
      <section aria-label="Draft review" className="space-y-4 rounded border p-5">
        <h2 className="text-xl font-semibold">Review reply</h2>
        {!selected && <p>Select a saved draft or create one to review it.</p>}
        {selected && <>
          <p><strong>From:</strong> {selected.sourceEmail.from}</p>
          {selected.sourceEmail.subject && <p><strong>Subject:</strong> {selected.sourceEmail.subject}</p>}
          {selected.warning && <p role="alert">{selected.warning}</p>}
          <label htmlFor="reply-draft" className="block font-medium">Suggested reply</label>
          <textarea id="reply-draft" className="block w-full rounded border p-3" rows={12} value={editedText} onChange={(event) => setEditedText(event.target.value)} />
          <button type="button" onClick={() => save.mutate()} disabled={save.isPending}
            className="rounded bg-slate-900 px-4 py-2 text-white">Save reviewed draft</button>
          <button type="button" onClick={() => discard.mutate()} disabled={discard.isPending}
            className="ml-3 rounded border px-4 py-2">Discard</button>
          <p className="text-sm text-slate-600">Email sending stays in your email app after you review the reply.</p>
          {save.error && <p role="alert">{save.error.message}</p>}
          {discard.error && <p role="alert">{discard.error.message}</p>}
        </>}
      </section>
    </main>
  );
}
