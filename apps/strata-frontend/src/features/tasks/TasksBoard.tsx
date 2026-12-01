import React, { useState } from 'react';
import {
  LayoutGrid,
  List,
  Plus,
  Calendar,
  User,
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
} from 'lucide-react';

type TaskStatus = 'todo' | 'in_progress' | 'done';

interface TaskItem {
  id: string;
  title: string;
  scheme: string;
  assignee: string;
  dueDate: string;
  priority: 'Urgent' | 'High' | 'Normal';
  status: TaskStatus;
}

const INITIAL_TASKS: TaskItem[] = [
  { id: 'TSK-201', title: 'Issue Q4 Levy Notices (48 Lots)', scheme: 'SP-52891 Pacific Heights', assignee: 'Ishika Bhatia', dueDate: '26 Nov 2026', priority: 'Urgent', status: 'todo' },
  { id: 'TSK-202', title: 'Verify QBE Insurance Certificate Renewal', scheme: 'CTS-41920 Aria Victoria', assignee: 'Dave Vance', dueDate: '27 Nov 2026', priority: 'High', status: 'todo' },
  { id: 'TSK-203', title: 'Reconcile Unmatched NAB Trust Deposit ($4,210)', scheme: 'SP-77410 Harbourview', assignee: 'Ishika Bhatia', dueDate: '26 Nov 2026', priority: 'High', status: 'in_progress' },
  { id: 'TSK-204', title: 'Prepare AGM Agenda & Proxy Forms', scheme: 'SP-52891 Pacific Heights', assignee: 'Dave Vance', dueDate: '29 Nov 2026', priority: 'Normal', status: 'in_progress' },
  { id: 'TSK-205', title: 'Send Level 2 Arrears Reminder — Lot 14', scheme: 'SP-52891 Pacific Heights', assignee: 'Ishika Bhatia', dueDate: '24 Nov 2026', priority: 'Normal', status: 'done' },
  { id: 'TSK-206', title: 'Upload AFSS Compliance Certificate', scheme: 'SP-77410 Harbourview', assignee: 'Ishika Bhatia', dueDate: '22 Nov 2026', priority: 'Normal', status: 'done' },
];

export const TasksBoard: React.FC = () => {
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [tasks, setTasks] = useState<TaskItem[]>(INITIAL_TASKS);
  const [filterPriority, setFilterPriority] = useState<string>('All');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newScheme, setNewScheme] = useState('SP-52891 Pacific Heights');
  const [newAssignee, setNewAssignee] = useState('Ishika Bhatia');
  const [newDueDate, setNewDueDate] = useState('2026-11-30');
  const [newPriority, setNewPriority] = useState<'Urgent' | 'High' | 'Normal'>('Normal');

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const formattedDate = new Date(newDueDate).toLocaleDateString('en-AU', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    setTasks((prev) => [
      {
        id: `TSK-${210 + prev.length}`,
        title: newTitle.trim(),
        scheme: newScheme,
        assignee: newAssignee,
        dueDate: formattedDate,
        priority: newPriority,
        status: 'todo',
      },
      ...prev,
    ]);
    setNewTitle('');
    setNewPriority('Normal');
    setShowNewModal(false);
  };

  const filtered = tasks.filter(
    (t) => filterPriority === 'All' || t.priority === filterPriority
  );

  const moveTask = (id: string, status: TaskStatus) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
  };

  const columns: { key: TaskStatus; label: string; badgeClass: string }[] = [
    { key: 'todo', label: 'To Do', badgeClass: 'bg-slate-200 text-slate-700' },
    { key: 'in_progress', label: 'In Progress', badgeClass: 'bg-sky-100 text-sky-800' },
    { key: 'done', label: 'Completed', badgeClass: 'bg-emerald-100 text-emerald-800' },
  ];

  return (
    <div className="space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#102747]">My Work &amp; Tasks</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track statutory deadlines, levy approvals, and compliance follow-ups.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg">
            <button
              onClick={() => setView('kanban')}
              className={`px-2.5 py-1 rounded text-xs font-bold flex items-center gap-1 cursor-pointer ${
                view === 'kanban' ? 'bg-[#08294A] text-white' : 'text-slate-600'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Board
            </button>
            <button
              onClick={() => setView('list')}
              className={`px-2.5 py-1 rounded text-xs font-bold flex items-center gap-1 cursor-pointer ${
                view === 'list' ? 'bg-[#08294A] text-white' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
          </div>
          <button
            onClick={() => setShowNewModal(true)}
            className="px-3.5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Task
          </button>
        </div>
      </div>

      {/* Priority Filter */}
      <div className="flex items-center gap-2">
        {['All', 'Urgent', 'High', 'Normal'].map((p) => (
          <button
            key={p}
            onClick={() => setFilterPriority(p)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              filterPriority === p
                ? 'bg-[#00B5A4] text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {view === 'kanban' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {columns.map((col) => {
            const colTasks = filtered.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="bg-slate-100/70 rounded-xl border border-slate-200 p-3.5 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-extrabold text-[#102747]">{col.label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${col.badgeClass}`}>
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colTasks.map((t) => (
                    <div key={t.id} className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] text-slate-400">{t.id}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            t.priority === 'Urgent'
                              ? 'bg-rose-50 text-rose-700'
                              : t.priority === 'High'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {t.priority}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-[#102747] leading-snug">{t.title}</h4>
                      <p className="text-[11px] text-slate-500">{t.scheme}</p>
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {t.dueDate}
                        </span>
                        <div className="flex items-center gap-1">
                          {col.key !== 'done' && (
                            <button
                              onClick={() => moveTask(t.id, col.key === 'todo' ? 'in_progress' : 'done')}
                              className="text-[10px] font-bold text-[#008F87] hover:underline cursor-pointer"
                            >
                              {col.key === 'todo' ? 'Start →' : 'Complete ✓'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                <th className="py-3 px-4">Task</th>
                <th className="py-3 px-4">Scheme</th>
                <th className="py-3 px-4">Assignee</th>
                <th className="py-3 px-4">Due</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#102747]">{t.title}</div>
                    <div className="text-[10px] font-mono text-slate-400">{t.id}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-600">{t.scheme}</td>
                  <td className="py-3 px-4 text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-400" /> {t.assignee}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-500">{t.dueDate}</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#102747]">
                      {t.status === 'done' ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      ) : t.status === 'in_progress' ? (
                        <Clock className="w-3 h-3 text-sky-600" />
                      ) : (
                        <AlertCircle className="w-3 h-3 text-amber-600" />
                      )}
                      {t.status.replace('_', ' ')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Task Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="p-4 bg-[#08294A] text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Create New Task</h3>
              <button onClick={() => setShowNewModal(false)} className="text-white/70 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTask} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#102747] mb-1">Task Title *</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Issue Q4 Levy Reminder — Lot 8"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#00B5A4] text-[#102747]"
                />
              </div>
              <div>
                <label className="block font-bold text-[#102747] mb-1">Strata Scheme</label>
                <select
                  value={newScheme}
                  onChange={(e) => setNewScheme(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
                >
                  <option>SP-52891 Pacific Heights</option>
                  <option>CTS-41920 Aria Victoria</option>
                  <option>SP-77410 Harbourview</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#102747] mb-1">Assignee</label>
                  <select
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
                  >
                    <option>Ishika Bhatia</option>
                    <option>Dave Vance</option>
                    <option>System</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#102747] mb-1">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as 'Urgent' | 'High' | 'Normal')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
                  >
                    <option value="Urgent">Urgent</option>
                    <option value="High">High</option>
                    <option value="Normal">Normal</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#102747] mb-1">Due Date</label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold cursor-pointer"
                >
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TasksBoard;
