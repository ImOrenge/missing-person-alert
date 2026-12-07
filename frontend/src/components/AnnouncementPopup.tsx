import { useDialogFocus } from '../hooks/useDialogFocus';
import React, { useState, useEffect } from 'react';
import { X, Info, AlertTriangle } from 'lucide-react';
import type { Announcement } from '../types/announcement';
import { collectDismissedSetForToday, markPopupDismissedForToday } from '../utils/announcementPopupStorage';

interface Props {
  announcements: Announcement[];
  onClose: () => void;
}

export default function AnnouncementPopup({ announcements, onClose }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() =>
    collectDismissedSetForToday(announcements)
  );

  useEffect(() => {
    setDismissedIds(collectDismissedSetForToday(announcements));
  }, [announcements]);

  // 아직 보지 않은 공지 필터링
  const visibleAnnouncements = announcements.filter(
    announcement => !dismissedIds.has(announcement.id)
  );

  // 모든 공지를 이미 봤으면 닫기
  const dialogRef = useDialogFocus(visibleAnnouncements.length > 0, () => handleClose());

  useEffect(() => {
    if (visibleAnnouncements.length === 0) {
      onClose();
    }
  }, [visibleAnnouncements.length, onClose]);

  if (visibleAnnouncements.length === 0) {
    return null;
  }

  const currentAnnouncement = visibleAnnouncements[currentIndex];
  const isWarning = currentAnnouncement.type === 'warning';

  const advanceAndDismiss = (persist: boolean) => {
    const currentId = currentAnnouncement.id;
    const visibleCount = visibleAnnouncements.length;

    if (persist) {
      markPopupDismissedForToday(currentId);
    }

    setDismissedIds((prev) => {
      if (prev.has(currentId)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(currentId);
      return next;
    });

    if (visibleCount <= 1) {
      onClose();
      return;
    }

    setCurrentIndex((prev) => {
      const nextIndex = Math.min(prev, visibleCount - 2);
      return nextIndex < 0 ? 0 : nextIndex;
    });
  };

  const handleClose = (persist = true) => {
    advanceAndDismiss(persist);
  };

  const handleDismissToday = () => {
    advanceAndDismiss(true);
  };

  return (
    <div className="c-dialog-backdrop" onClick={() => handleClose()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="announcement-title" tabIndex={-1} className="c-dialog" onClick={(event) => event.stopPropagation()}>
        <header className="c-dialog__header">
          {isWarning ? <AlertTriangle size={24} className="text-amber-800" /> : <Info size={24} className="text-blue-800" />}
          <div className="min-w-0 flex-1"><h2 id="announcement-title">{currentAnnouncement.popupTitle || (isWarning ? '중요 공지' : '알림')}</h2>{visibleAnnouncements.length > 1 && <p className="mt-1 text-sm text-slate-600">{currentIndex + 1} / {visibleAnnouncements.length}</p>}</div>
          <button type="button" onClick={() => handleClose()} aria-label="공지 닫기" className="min-h-11 min-w-11"><X size={24} /></button>
        </header>
        <div className="c-dialog__body"><p className="whitespace-pre-wrap">{currentAnnouncement.text}</p></div>
        <footer className="c-dialog__footer"><button type="button" onClick={handleDismissToday} className="c-button" data-variant="secondary">오늘 하루 보지 않기</button><button type="button" onClick={() => handleClose()} className="c-button">{currentAnnouncement.popupButtonText || '확인'}</button></footer>
      </div>
    </div>
  );
}
