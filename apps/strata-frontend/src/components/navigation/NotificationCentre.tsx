import React, { useCallback, useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { type MyNotification, fetchMyNotifications, markAllNotificationsRead, markNotificationRead } from '../../services/api/commsApi';
import { apiErrorMessage } from '../../services/api/vertexApi';
import { formatDateTime } from '../../utils/utils';

interface NotificationCentreProps {
  isOpen: boolean;
  onClose: () => void;
}

/** The heading to show: the rendered subject, else the event name made readable. */
function headingOf(n: Pick<MyNotification, 'title' | 'templateKey'>): string {
  if (n.title) return n.title;
  return n.templateKey.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

/** The signed-in user's in-app notifications (GET /notifications; own inbox only). Loads each time it opens. */
export const NotificationCentre: React.FC<NotificationCentreProps> = ({ isOpen, onClose }) => {
  const [items, setItems] = useState<MyNotification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetchMyNotifications({ limit: 20 });
      setItems(res.data ?? []);
      setUnread(res.unread ?? 0);
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not load notifications.'));
    }
  }, []);

  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  if (!isOpen) return null;

  const markOne = async (n: MyNotification) => {
    if (n.read) return;
    try {
      await markNotificationRead(n.id);
      setItems((list) => list?.map((i) => (i.id === n.id ? { ...i, read: true } : i)) ?? list);
      setUnread((u) => Math.max(0, u - 1));
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not mark the notification read.'));
    }
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead();
      setItems((list) => list?.map((i) => ({ ...i, read: true })) ?? list);
      setUnread(0);
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not mark notifications read.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed top-14 right-4 z-40 w-80 sm:w-96 bg-white dark:bg-slate-900 shadow-2xl rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in" role="dialog" aria-label="Notifications">
      <div className="flex items-center justify-between p-3.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-sky-600" />
          <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Notifications</h4>
          {unread > 0 && <span className="px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 text-[10px] font-bold">{unread} unread</span>}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => void markAll()} disabled={busy || unread === 0} className="text-[11px] text-sky-600 hover:underline disabled:opacity-40 disabled:no-underline">
            Mark all read
          </button>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close notifications">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="px-3 py-2 text-[11px] text-rose-600 border-b border-slate-100" role="alert">
          {error}
        </div>
      )}

      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
        {items === null && !error && <div className="p-6 text-center text-xs text-slate-400">Loading…</div>}
        {items !== null && items.length === 0 && <div className="p-6 text-center text-xs text-slate-400">You have no notifications.</div>}
        {items?.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => void markOne(item)}
            className="w-full text-left p-3 text-xs space-y-1 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
            title={item.read ? undefined : 'Mark as read'}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-slate-800 dark:text-slate-200 ${item.read ? 'font-medium' : 'font-semibold'}`}>{headingOf(item)}</span>
              {!item.read && <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" aria-label="Unread" />}
            </div>
            {item.body && <p className="text-slate-500 dark:text-slate-400 text-[11px] line-clamp-3">{item.body}</p>}
            <div className="text-[10px] text-slate-400 font-mono">{formatDateTime(item.createdAt)}</div>
          </button>
        ))}
      </div>

      <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 text-center">
        <Link to="/app/communication/notifications" onClick={onClose} className="text-[11px] font-semibold text-sky-600 hover:underline">
          View all notifications
        </Link>
      </div>
    </div>
  );
};
