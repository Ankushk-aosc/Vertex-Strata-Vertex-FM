import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, AlertTriangle, ShieldAlert, Wrench, FileCheck } from 'lucide-react';
import { cn } from '../../lib/utils';

interface NotificationItem {
  id: string;
  category: 'SLA' | 'Compliance' | 'Approval' | 'Assignment';
  title: string;
  body: string;
  time: string;
  unread: boolean;
  link: string;
}

const INITIAL_NOTIFS: NotificationItem[] = [
  {
    id: 'n-1',
    category: 'SLA',
    title: 'SLA At-Risk (82% elapsed) — WO-2026-0842',
    body: 'Chiller #1 compressor fault at The Pacific Heights Complex requires dispatch.',
    time: '12 mins ago',
    unread: true,
    link: '/app/fm/work-orders',
  },
  {
    id: 'n-2',
    category: 'Compliance',
    title: 'Contractor Insurance Expiring in 7 Days',
    body: 'Apex Vertical Lift Services public liability policy expires 03 Dec 2026.',
    time: '1 hour ago',
    unread: true,
    link: '/app/common/suppliers',
  },
  {
    id: 'n-3',
    category: 'Approval',
    title: 'Client Approval Requested ($4,850.00)',
    body: 'NTE variation for Fire Panel Loop Replacement awaiting client manager decision.',
    time: '3 hours ago',
    unread: false,
    link: '/app/common/approvals',
  },
  {
    id: 'n-4',
    category: 'Assignment',
    title: 'Technician Checked In On-Site',
    body: 'Liam Carter checked in at Harbour Tower Precinct for WO-2026-0839.',
    time: 'Yesterday',
    unread: false,
    link: '/app/fm/ops-centre',
  },
];

export const NotificationsPage: React.FC = () => {
  const [items, setItems] = useState<NotificationItem[]>(INITIAL_NOTIFS);
  const [onlyUnread, setOnlyUnread] = useState(false);

  const visible = onlyUnread ? items.filter((i) => i.unread) : items;

  const markAllRead = () => {
    setItems((prev) => prev.map((i) => ({ ...i, unread: false })));
  };

  const toggleRead = (id: string) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, unread: !i.unread } : i)));
  };

  const getIcon = (cat: NotificationItem['category']) => {
    switch (cat) {
      case 'SLA':
        return <AlertTriangle className="w-4 h-4 text-amber-600" />;
      case 'Compliance':
        return <ShieldAlert className="w-4 h-4 text-rose-600" />;
      case 'Approval':
        return <FileCheck className="w-4 h-4 text-indigo-600" />;
      default:
        return <Wrench className="w-4 h-4 text-[#008F87]" />;
    }
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 font-sans max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#008F87]" />
            <span>Notification Centre</span>
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Real-time SLA alerts, compliance expiries, client approvals, and dispatch updates
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setOnlyUnread(!onlyUnread)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer',
              onlyUnread ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4]' : 'border-[#E5EEF5] text-[#334B68]'
            )}
          >
            {onlyUnread ? 'Showing Unread' : 'Unread Only'}
          </button>
          <button
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#08294A] text-white text-xs font-bold hover:bg-[#0D4775] transition cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
          </button>
        </div>
      </div>

      <div className="divide-y divide-[#F0F5FA] border border-[#E5EEF5] rounded-xl overflow-hidden">
        {visible.map((item) => (
          <div
            key={item.id}
            className={cn(
              'p-4 flex items-start justify-between gap-4 transition text-xs',
              item.unread ? 'bg-[#F0FDFB]' : 'bg-white'
            )}
          >
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white border border-[#E5EEF5] flex items-center justify-center shrink-0">
                {getIcon(item.category)}
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#102747]">{item.title}</span>
                  {item.unread && <span className="w-2 h-2 rounded-full bg-[#00B5A4]" />}
                </div>
                <p className="text-[#4A6585]">{item.body}</p>
                <div className="flex items-center gap-3 pt-1 text-[11px] text-[#71849A]">
                  <span>{item.time}</span>
                  <Link to={item.link} className="font-bold text-[#1493B8] hover:underline">
                    View Record →
                  </Link>
                </div>
              </div>
            </div>
            <button
              onClick={() => toggleRead(item.id)}
              className="text-[11px] font-bold text-[#71849A] hover:text-[#102747] shrink-0 cursor-pointer"
            >
              {item.unread ? 'Mark read' : 'Mark unread'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
