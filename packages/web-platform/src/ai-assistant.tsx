import type { Me } from '@vertex/contracts';
import { useEffect, useRef, useState } from 'react';
import type { Auth } from './auth';
import type { Product } from './config';

interface Citation {
  id?: string;
  documentId?: string;
  title?: string;
  page?: number;
}
interface Turn {
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
}

/** Shared staff assistant panel. Answers are rendered as plain text so model markdown cannot load remote content. */
export function AiAssistantPanel({ product, apiBaseUrl, auth }: { product: Product; apiBaseUrl: string; auth: Auth }) {
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [turns, open]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const content = question.trim();
    if (!content || pending) return;
    setQuestion('');
    setError(undefined);
    setPending(true);
    setTurns((items) => [...items, { role: 'user', content }, { role: 'assistant', content: '' }]);
    try {
      const session = await auth.session();
      if (!session || session.expired) throw new Error('Your sign-in has expired. Sign in again to use the assistant.');
      let id = conversationId;
      if (!id) {
        const created = await fetch(`${apiBaseUrl}/ai/conversations`, {
          method: 'POST', headers: { authorization: `Bearer ${session.accessToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({ product }),
        });
        if (!created.ok) throw new Error(created.status === 403 ? 'AI assistant access is disabled for this account.' : 'Could not start an assistant conversation.');
        id = (await created.json() as { id: string }).id;
        setConversationId(id);
      }
      const response = await fetch(`${apiBaseUrl}/ai/conversations/${id}/messages`, {
        method: 'POST',
        headers: { authorization: `Bearer ${session.accessToken}`, 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify({ content }),
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({})) as { message?: string; detail?: string };
        throw new Error(response.status === 429 ? 'AI request limit reached. Wait a moment and try again.' : body.detail ?? body.message ?? 'The assistant is unavailable.');
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let answer = '';
      const citations: Citation[] = [];
      const update = () => setTurns((items) => items.map((turn, index) => index === items.length - 1
        ? { ...turn, content: answer, citations: [...citations] } : turn));
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const raw of events) {
          const name = raw.match(/^event:\s*(\w+)/m)?.[1];
          const data = raw.match(/^data:\s*(.+)$/m)?.[1];
          if (!name || !data) continue;
          if (name === 'tokens') answer += (JSON.parse(data) as { text?: string }).text ?? '';
          if (name === 'citation') citations.push(JSON.parse(data) as Citation);
          update();
        }
        if (done) break;
      }
      if (!answer) throw new Error('The assistant returned an empty response.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The assistant is unavailable.';
      setError(message);
      setTurns((items) => items.at(-1)?.role === 'assistant' && !items.at(-1)?.content ? items.slice(0, -1) : items);
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      AI assistant <span className="text-slate-500">⌘J</span>
    </button>
    {open && <section role="dialog" aria-modal="false" aria-labelledby="ai-assistant-title" className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col border-l border-slate-300 bg-white shadow-2xl">
      <header className="flex items-center justify-between border-b px-5 py-4">
        <div><h2 id="ai-assistant-title" className="text-lg font-semibold">AI assistant</h2><p className="text-xs text-slate-600">Uses only information your account can access.</p></div>
        <button type="button" className="rounded px-3 py-2 hover:bg-slate-100" aria-label="Close assistant" onClick={() => setOpen(false)}>Close</button>
      </header>
      <div ref={scroll} className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
        {turns.length === 0 && <p className="rounded bg-slate-50 p-4 text-sm text-slate-700">Ask a question about your {product === 'strata' ? 'schemes or documents' : 'properties or work orders'}. The assistant will say when it cannot find an answer.</p>}
        {turns.map((turn, index) => <article key={`${index}-${turn.role}`} className={`rounded p-3 ${turn.role === 'user' ? 'ml-8 bg-blue-50' : 'mr-4 bg-slate-50'}`}>
          <h3 className="mb-1 text-xs font-semibold uppercase text-slate-600">{turn.role === 'user' ? 'You' : 'Assistant'}</h3>
          <p className="whitespace-pre-wrap text-sm">{turn.content || (pending && index === turns.length - 1 ? 'Checking authorized sources…' : '')}</p>
          {!!turn.citations?.length && <ul className="mt-2 flex flex-wrap gap-2" aria-label="Citations">{turn.citations.map((citation, i) => <li key={`${citation.id ?? citation.documentId}-${i}`}><span className="inline-block rounded-full border border-slate-300 bg-white px-2 py-1 text-xs">{citation.title ?? 'Source'}{citation.page ? ` · p.${citation.page}` : ''}</span></li>)}</ul>}
        </article>)}
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      </div>
      <form className="border-t p-4" onSubmit={(event) => void send(event)}>
        <label htmlFor="ai-assistant-question" className="sr-only">Your question</label>
        <textarea id="ai-assistant-question" className="block min-h-20 w-full resize-y rounded border border-slate-300 p-3 text-sm" value={question} maxLength={4000} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question…" disabled={pending} />
        <div className="mt-2 flex items-center justify-between"><span className="text-xs text-slate-500">Responses may need review.</span><button type="submit" disabled={pending || !question.trim()} className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">{pending ? 'Working…' : 'Send'}</button></div>
      </form>
    </section>}
  </>;
}
