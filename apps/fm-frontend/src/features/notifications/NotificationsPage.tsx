import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, AlertTriangle, ShieldAlert, Wrench, FileCheck, Info } from 'lucide-react';
import { cn } from '../../lib/utils';
import { problemText } from '../../lib/apiClient';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationKind,
  notificationLink,
  notificationTitle,
  timeAgo,
  type ApiNotification,
  type NotificationKind,
} from '../../lib/notificationsApi';

const ICONS: Record<NotificationKind, React.ReactNode> = {
  sla: <AlertTriangle className="w-4 h-4 text-amber-600" />,
  compliance: <ShieldAlert className="w-4 h-4 text-rose-600" />,
  approval: <FileCheck className="w-4 h-4 text-indigo-600" />,
  assignment: <Wrench className="w-4 h-4 text-[#008F87]" />,
  other: <Info className="w-4 h-4 text-[#71849A]" />,
};

/** The signed-in user's in-app notifications (GET /notifications, POST /notifications/{id}/read, /read-all). */
export const NotificationsPage: React.FC = () => {
  const [items, setItems] = useState<ApiNotification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetchNotifications({ unreadOnly: onlyUnread });
      setItems(res.data);
      setUnread(res.unread);
    } catch (e) {
      setError(problemText(e, 'Notifications could not be loaded.'));
    }
  }, [onlyUnread]);

  useEffect(() => {
    void load();
  }, [load]);

  const markAllRead = async () => {
    setBusy(true);
    setError(null);
    try {
      await markAllNotificationsRead();
      await load();
    } catch (e) {
      setError(problemText(e, 'Notifications could not be marked read.'));
    } finally {
      setBusy(false);
    }
  };

  const markRead = async (id: string) => {
    setError(null);
    try {
      await markNotificationRead(id);
      await load();
    } catch (e) {
      setError(problemText(e, 'The notification could not be marked read.'));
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
            SLA alerts, approvals and job assignments sent to you{items ? ` · ${unread} unread` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={onlyUnread}
            onClick={() => setOnlyUnread(!onlyUnread)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer',
              onlyUnread ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4]' : 'border-[#E5EEF5] text-[#334B68]'
            )}
          >
            {onlyUnread ? 'Showing Unread' : 'Unread Only'}
          </button>
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={busy || unread === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#08294A] text-white text-xs font-bold hover:bg-[#0D4775] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}

      {!items && !error && <p className="text-xs text-[#71849A]">Loading notifications…</p>}

      {items && items.length === 0 && (
        <div className="p-8 text-center border border-dashed border-[#D5E5F2] rounded-xl text-xs text-[#71849A]">
          {onlyUnread ? 'You have no unread notifications.' : 'You have no notifications yet.'}
        </div>
      )}

      {items && items.length > 0 && (
        <div className="divide-y divide-[#F0F5FA] border border-[#E5EEF5] rounded-xl overflow-hidden">
          {items.map((item) => {
            const link = notificationLink(item);
            return (
              <div key={item.id} className={cn('p-4 flex items-start justify-between gap-4 transition text-xs', item.read ? 'bg-white' : 'bg-[#F0FDFB]')}>
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white border border-[#E5EEF5] flex items-center justify-center shrink-0">{ICONS[notificationKind(item.templateKey)]}</div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#102747]">{notificationTitle(item)}</span>
                      {!item.read && <span className="w-2 h-2 rounded-full bg-[#00B5A4]" aria-label="Unread" />}
                    </div>
                    {item.body && <p className="text-[#4A6585] whitespace-pre-line">{item.body}</p>}
                    <div className="flex items-center gap-3 pt-1 text-[11px] text-[#71849A]">
                      <span>{timeAgo(item.createdAt)}</span>
                      {link && (
                        <Link to={link} className="font-bold text-[#1493B8] hover:underline">
                          View Record →
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
                {!item.read && (
                  <button type="button" onClick={() => void markRead(item.id)} className="text-[11px] font-bold text-[#71849A] hover:text-[#102747] shrink-0 cursor-pointer">
                    Mark read
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
