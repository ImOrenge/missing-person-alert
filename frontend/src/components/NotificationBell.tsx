import React, { useEffect, useMemo, useState } from 'react';
import { AtSign, Bell, CheckCircle, Heart, MessageCircle } from 'lucide-react';
import type { User } from 'firebase/auth';
import { onAuthChange } from '../services/firebase';
import {
  type CommentNotificationModel,
  markNotificationRead,
  subscribeCommentNotifications,
} from '../services/notificationService';

const typeLabels: Record<string, { icon: React.ReactNode; text: string }> = {
  like: { icon: <Heart size={15} />, text: '내 글에 공감이 추가되었습니다' },
  reply: { icon: <MessageCircle size={15} />, text: '내 글에 새로운 답글이 달렸습니다' },
  mention: { icon: <AtSign size={15} />, text: '글에서 언급되었습니다' },
};

interface NotificationBellProps {
  onOpenCommunity?: (personId?: string, itemId?: string) => void;
}

export default function NotificationBell({ onOpenCommunity }: NotificationBellProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [notifications, setNotifications] = useState<CommentNotificationModel[]>([]);
  const [isPanelOpen, setIsPanelOpen] = useState(false);

  useEffect(() => onAuthChange(setCurrentUser), []);
  useEffect(() => {
    if (!currentUser) { setNotifications([]); return undefined; }
    return subscribeCommentNotifications(currentUser.uid, setNotifications);
  }, [currentUser]);

  const unreadCount = useMemo(() => notifications.filter((notification) => !notification.isRead).length, [notifications]);
  if (!currentUser) return null;

  const openNotification = (notification: CommentNotificationModel) => {
    onOpenCommunity?.(notification.missingPersonId, notification.replyCommentId || notification.commentId);
    void markNotificationRead(notification.notificationId).catch(() => undefined);
    setIsPanelOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsPanelOpen((open) => !open)}
        aria-label={`댓글 알림${unreadCount > 0 ? `, 읽지 않음 ${unreadCount}건` : ''}`}
        aria-expanded={isPanelOpen}
        aria-haspopup="dialog"
        className="relative grid h-10 w-10 place-items-center rounded-sm border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50"
      >
        <Bell size={18} />
        {unreadCount > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-sm bg-red-600 px-1 text-sm font-bold text-white">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>

      {isPanelOpen && (
        <section role="dialog" aria-label="댓글 알림 목록" className="absolute right-0 top-[calc(100%+0.5rem)] z-[1100] w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-none border border-slate-200 bg-white text-left ">
          <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-bold text-slate-900"><CheckCircle size={16} className="text-[var(--portal-red-600)]" />댓글 알림</span>
            {unreadCount > 0 && <span className="text-sm font-bold text-red-600">{unreadCount}건 읽지 않음</span>}
          </header>
          <div className="max-h-72 overflow-y-auto">
            {notifications.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">아직 도착한 알림이 없습니다.</p> : notifications.map((notification) => {
              const meta = typeLabels[notification.type] || typeLabels.mention;
              return (
                <button
                  key={notification.notificationId}
                  type="button"
                  onClick={() => openNotification(notification)}
                  className={`flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-b-0 ${notification.isRead ? 'bg-white' : 'bg-red-50/70'} hover:bg-slate-50`}
                >
                  <span className="mt-0.5 text-[var(--portal-navy-800)]">{meta.icon}</span>
                  <span className="min-w-0 flex-1"><strong className="block text-sm text-slate-800">{meta.text}</strong><span className="mt-1 block text-sm text-slate-500">{notification.createdAtDate.toLocaleString('ko-KR')}</span></span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
