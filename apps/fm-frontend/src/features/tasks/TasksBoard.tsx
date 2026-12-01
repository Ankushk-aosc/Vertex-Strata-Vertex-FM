import React, { useState } from 'react';
import { CheckCircle2, Clock, Plus, Kanban, List, User, X } from 'lucide-react';
import { cn } from '../../lib/utils';

interface FMTask {
  id: string;
  title: string;
  entityRef: string;
  assignee: string;
  dueDate: string;
  status: 'todo' | 'in_progress' | 'done';
  priority: 'high' | 'medium' | 'low';
}

const INITIAL_TASKS: FMTask[] = [
  {
    id: 'tsk-1',
    title: 'Verify Apex HVAC public liability renewal certificate',
    entityRef: 'SUP-012 • Suppliers',
    assignee: 'Ishika Bhatia',
    dueDate: '2026-11-27',
    status: 'todo',
    priority: 'high',
  },
  {
    id: 'tsk-2',
    title: 'Review NTE variation quote for Chiller #1 compressor',
    entityRef: 'WO-2026-0842 • Work Orders',
    assignee: 'Ishika Bhatia',
    dueDate: '2026-11-28',
    status: 'in_progress',
    priority: 'high',
  },
  {
    id: 'tsk-3',
    title: 'Publish 10-Year CAPEX Lifecycle Plan to Client Portal',
    entityRef: 'LP-2026 • Lifecycle',
    assignee: 'Marcus Vance',
    dueDate: '2026-12-02',
    status: 'todo',
    priority: 'medium',
  },
  {
    id: 'tsk-4',
    title: 'Confirm AFSS sign-off with Fire Safety Engineer',
    entityRef: 'INSP-044 • Inspections',
    assignee: 'Ishika Bhatia',
    dueDate: '2026-11-25',
    status: 'done',
    priority: 'medium',
  },
];

export const TasksBoard: React.FC = () => {
  const [tasks, setTasks] = useState<FMTask[]>(INITIAL_TASKS);
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newEntity, setNewEntity] = useState('WO-2026-0845');

  const moveStatus = (id: string, status: FMTask['status']) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setTasks((prev) => [
      {
        id: `tsk-${Date.now()}`,
        title: newTitle.trim(),
        entityRef: newEntity.trim() || 'General FM',
        assignee: 'Ishika Bhatia',
        dueDate: new Date().toISOString().slice(0, 10),
        status: 'todo',
        priority: 'medium',
      },
      ...prev,
    ]);
    setNewTitle('');
    setShowNew(false);
  };

  const columns: { id: FMTask['status']; label: string }[] = [
    { id: 'todo', label: 'To Do' },
    { id: 'in_progress', label: 'In Progress' },
    { id: 'done', label: 'Completed' },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747]">My Work & Follow-up Tasks</h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Staff action items linked to Work Orders, Compliance, Inspections, and Approvals
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E5EEF5] p-0.5 bg-[#F4F8FC]">
            <button
              onClick={() => setView('kanban')}
              className={cn(
                'px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer',
                view === 'kanban' ? 'bg-white text-[#008F87] shadow-2xs' : 'text-[#71849A]'
              )}
            >
              <Kanban className="w-3.5 h-3.5" /> Board
            </button>
            <button
              onClick={() => setView('list')}
              className={cn(
                'px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer',
                view === 'list' ? 'bg-white text-[#008F87] shadow-2xs' : 'text-[#71849A]'
              )}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
          </div>
          <button
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Task
          </button>
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {columns.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.id);
            return (
              <div key={col.id} className="rounded-xl bg-[#F9FBFD] border border-[#E5EEF5] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-[#102747]">
                  <span>{col.label}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5EEF5] text-[10px]">
                    {colTasks.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {colTasks.map((t) => (
                    <div key={t.id} className="bg-white p-3.5 rounded-xl border border-[#E5EEF5] shadow-2xs space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-[#1493B8]">{t.entityRef}</span>
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase',
                            t.priority === 'high' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                          )}
                        >
                          {t.priority}
                        </span>
                      </div>
                      <p className="font-bold text-[#102747] leading-snug">{t.title}</p>
                      <div className="flex items-center justify-between text-[11px] text-[#71849A] pt-1">
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3" /> {t.assignee}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {t.dueDate}
                        </span>
                      </div>
                      <div className="flex gap-1.5 pt-2 border-t border-[#F0F5FA]">
                        {col.id !== 'done' && (
                          <button
                            onClick={() => moveStatus(t.id, col.id === 'todo' ? 'in_progress' : 'done')}
                            className="flex-1 py-1 rounded bg-[#E6F8F6] text-[#008F87] font-bold text-[11px] hover:bg-[#00B5A4] hover:text-white transition cursor-pointer"
                          >
                            {col.id === 'todo' ? 'Start' : 'Complete'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-[#F0F5FA] border border-[#E5EEF5] rounded-xl overflow-hidden">
          {tasks.map((t) => (
            <div key={t.id} className="flex items-center justify-between px-4 py-3 text-xs">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => moveStatus(t.id, t.status === 'done' ? 'todo' : 'done')}
                  className={cn(
                    'w-5 h-5 rounded-full flex items-center justify-center border cursor-pointer',
                    t.status === 'done' ? 'bg-[#00B5A4] border-[#00B5A4] text-white' : 'border-[#D5E5F2]'
                  )}
                  aria-label="Toggle task complete"
                >
                  {t.status === 'done' && <CheckCircle2 className="w-3.5 h-3.5" />}
                </button>
                <div>
                  <div className={cn('font-bold text-[#102747]', t.status === 'done' && 'line-through text-[#71849A]')}>
                    {t.title}
                  </div>
                  <div className="text-[11px] text-[#71849A]">
                    {t.entityRef} • Assigned to {t.assignee} • Due {t.dueDate}
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F4F8FC] text-[#334B68] uppercase">
                {t.status.replace('_', ' ')}
              </span>
            </div>
          ))}
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-xl border border-[#E5EEF5] shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#102747]">Create Follow-up Task</h3>
              <button type="button" onClick={() => setShowNew(false)} className="text-[#71849A]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#334B68] mb-1">Task Title *</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Follow up contractor sign-off"
                  className="w-full px-3 py-2 rounded-lg border border-[#D5E5F2]"
                />
              </div>
              <div>
                <label className="block font-bold text-[#334B68] mb-1">Linked Record</label>
                <input
                  value={newEntity}
                  onChange={(e) => setNewEntity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D5E5F2]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNew(false)} className="px-3 py-2 rounded-lg border text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#00B5A4] text-white text-xs font-bold">
                Create Task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
