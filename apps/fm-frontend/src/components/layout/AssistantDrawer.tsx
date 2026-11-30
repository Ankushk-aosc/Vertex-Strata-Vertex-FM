import React, { useState, useEffect } from 'react';
import { useAIAssistant } from '../../contexts/AIAssistantContext';
import { Sparkles, X, Send, AlertTriangle, ShieldAlert, Cpu } from 'lucide-react';
import { CitationChip } from '../ui/CitationChip';
import { ActionProposalCard } from '../ui/ActionProposalCard';
import { cn } from '../../lib/utils';

/**
 * Safe inline markdown renderer that blocks remote images (AIT-25)
 * and renders bold, inline code, and line breaks safely without dangerouslySetInnerHTML.
 */
function renderSafeMarkdown(text: string): React.ReactNode {
  // Strip markdown remote image syntax ![alt](url) per AIT-25 guardrail
  const sanitized = text.replace(/!\[[^\]]*\]\([^)]+\)/g, '[Image blocked by security policy]');
  const lines = sanitized.split('\n');

  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <p key={lineIdx} className={lineIdx > 0 ? 'mt-1.5' : undefined}>
        {parts.map((part, idx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={idx} className="font-bold">{part.slice(2, -2)}</strong>;
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code key={idx} className="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 font-mono text-[11px]">
                {part.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
      </p>
    );
  });
}

const TOOL_STEPS = [
  'Resolving property scope & permissions...',
  'Querying FM Work Orders & SLA timers...',
  'Checking O&M manuals & compliance citations...',
];

export const AssistantDrawer: React.FC = () => {
  const { isOpen, setIsOpen, messages, sendMessage, confirmProposal, discardProposal } = useAIAssistant();
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [toolStepIdx, setToolStepIdx] = useState(0);
  const [contextChip, setContextChip] = useState<string | null>('The Pacific Heights Complex (PR-MANLY)');
  const [serviceStatus, setServiceStatus] = useState<'ok' | 'unavailable_503' | 'budget_429'>('ok');

  // Global Cmd+J / Ctrl+J shortcut (SCR-301)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setIsOpen(!isOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setIsOpen]);

  // Cycle tool-step indicators while streaming
  useEffect(() => {
    if (!loading) {
      setToolStepIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setToolStepIdx((prev) => (prev + 1) % TOOL_STEPS.length);
    }, 650);
    return () => clearInterval(timer);
  }, [loading]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || loading || serviceStatus !== 'ok') return;

    const t = inputText.slice(0, 4000);
    setInputText('');
    setLoading(true);
    await sendMessage(t);
    setLoading(false);
  };

  return (
    <aside
      aria-label="Vertex FM AI Assistant"
      className="fixed inset-y-0 right-0 z-50 w-full sm:w-[440px] bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col animate-in slide-in-from-right duration-200"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-purple-50/40 dark:bg-purple-950/20">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">Vertex FM AI Copilot</h3>
              <kbd className="text-[9px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500 font-mono">
                Ctrl + J
              </kbd>
            </div>
            {contextChip ? (
              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-semibold max-w-full">
                <span className="truncate">{contextChip}</span>
                <button
                  type="button"
                  onClick={() => setContextChip(null)}
                  aria-label="Clear context chip"
                  className="hover:text-purple-950 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <span className="text-[10px] text-slate-400">Scope: All Assigned FM Properties</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Close AI Assistant"
          className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Guardrail Banners (503 / 429) */}
      {serviceStatus === 'unavailable_503' && (
        <div className="mx-4 mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="font-bold">AI Assistant Temporarily Unavailable (503)</div>
            <p className="text-[11px] mt-0.5">Model gateway timeout. Please retry in a moment.</p>
          </div>
          <button
            onClick={() => setServiceStatus('ok')}
            className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {serviceStatus === 'budget_429' && (
        <div className="mx-4 mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="font-bold">Monthly AI Budget Exceeded (429)</div>
            <p className="text-[11px] mt-0.5">Contact your Tenant Admin to raise the monthly AI token cap in Settings › AI.</p>
          </div>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn('flex flex-col space-y-2', msg.sender === 'user' ? 'items-end' : 'items-start')}
          >
            <div
              className={cn(
                'p-3 rounded-lg text-xs max-w-[90%] shadow-sm leading-relaxed',
                msg.sender === 'user'
                  ? 'bg-sky-600 text-white rounded-br-none'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-none'
              )}
            >
              {renderSafeMarkdown(msg.content)}
            </div>

            {msg.citations && msg.citations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {msg.citations.map((c) => (
                  <CitationChip key={c.id} citation={c} />
                ))}
              </div>
            )}

            {msg.proposal && (
              <div className="w-full pt-1">
                <ActionProposalCard
                  proposal={msg.proposal}
                  onConfirm={confirmProposal}
                  onDiscard={discardProposal}
                />
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-purple-600 bg-purple-50 px-3 py-2 rounded-lg border border-purple-100">
            <Cpu className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="font-medium">{TOOL_STEPS[toolStepIdx]}</span>
          </div>
        )}
      </div>

      {/* Input bar */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
        <div className="relative">
          <input
            type="text"
            maxLength={4000}
            disabled={serviceStatus !== 'ok'}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask about work orders, assets, SLAs, or O&M manuals..."
            className="w-full text-xs pr-10 pl-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-purple-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || serviceStatus !== 'ok'}
            aria-label="Send message"
            className="absolute right-1.5 top-1.5 p-1 rounded-md bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-40 transition cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="mt-2 text-[10px] text-center text-slate-400">
          AI can make mistakes — verify outputs. Citations link directly to scoped records.
        </div>
      </form>
    </aside>
  );
};
