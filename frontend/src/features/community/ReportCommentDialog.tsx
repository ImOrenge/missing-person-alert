import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { CommentReportReason } from './types';

interface ReportCommentDialogProps {
  open: boolean;
  submitting?: boolean;
  onClose: () => void;
  onSubmit: (reason: CommentReportReason, description: string) => void | Promise<void>;
}

const REASONS: Array<{value: CommentReportReason; label: string}> = [
  {value: 'spam', label: '스팸 또는 반복 게시'},
  {value: 'inappropriate', label: '혐오·모욕·부적절한 내용'},
  {value: 'false', label: '허위 또는 오해를 유도하는 정보'},
  {value: 'other', label: '기타 운영 검토 필요'},
];

export default function ReportCommentDialog({ open, submitting = false, onClose, onSubmit }: ReportCommentDialogProps) {
  const [reason, setReason] = useState<CommentReportReason>('spam');
  const [description, setDescription] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose();
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled])'));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => { document.removeEventListener('keydown', handleKeyDown); previousFocus?.focus(); };
  }, [onClose, open, submitting]);

  useEffect(() => {
    if (open) { setReason('spam'); setDescription(''); }
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/55 p-4" onMouseDown={(event) => event.target === event.currentTarget && !submitting && onClose()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="comment-report-title" className="w-full max-w-lg rounded-none bg-white p-5  sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3"><span className="rounded-sm bg-red-50 p-2 text-red-700"><AlertTriangle size={20} /></span><div><h2 id="comment-report-title" className="text-lg font-bold text-slate-950">게시글·댓글 신고</h2><p className="mt-1 text-sm leading-5 text-slate-500">신고 내용은 운영 검토에만 사용되며 작성자에게 공개되지 않습니다.</p></div></div>
          <button ref={closeRef} type="button" onClick={onClose} disabled={submitting} className="rounded-sm p-2 text-slate-500 hover:bg-slate-100" aria-label="신고 대화상자 닫기"><X size={18} /></button>
        </div>
        <fieldset className="mt-5"><legend className="text-sm font-bold text-slate-800">신고 사유</legend><div className="mt-3 space-y-2">{REASONS.map((item) => <label key={item.value} className="flex items-center gap-3 rounded-sm border border-slate-200 p-3 text-sm text-slate-700"><input type="radio" name="comment-report-reason" value={item.value} checked={reason === item.value} onChange={() => setReason(item.value)} />{item.label}</label>)}</div></fieldset>
        <label className="mt-4 block text-sm font-bold text-slate-800">추가 설명 <span className="font-normal text-slate-400">선택</span><textarea value={description} onChange={(event) => setDescription(event.target.value.slice(0, 500))} rows={3} className="mt-2 w-full rounded-sm border border-slate-200 p-3 text-sm font-normal outline-none focus:border-[var(--portal-navy-800)]" placeholder="운영자가 확인할 내용을 적어주세요." /></label>
        <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} disabled={submitting} className="rounded-sm px-4 py-2 text-sm font-bold text-slate-600">취소</button><button type="button" onClick={() => void onSubmit(reason, description.trim())} disabled={submitting} className="rounded-sm bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{submitting ? '접수 중...' : '신고 접수'}</button></div>
      </div>
    </div>
  );
}
