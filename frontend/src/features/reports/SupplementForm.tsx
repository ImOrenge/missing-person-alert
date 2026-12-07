import React, { useRef, useState } from 'react';
import { submitAdditionalReportInformation } from '../../services/reportingService';
import type { OwnReportListItemDto } from '../../types/reporting';

function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return 'supp_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
interface Props {
  report: OwnReportListItemDto;
  mediaEnabled: boolean;
  onSaved: () => void;
  refresh: () => void;
}
const errors: Record<string, string> = {
  INVALID_ADDITIONAL_INFORMATION: '내용 길이와 링크 수를 확인하고 주민등록번호는 제외해 주세요.',
  INVALID_STATUS_TRANSITION: '현재 처리 상태에서는 내용을 추가할 수 없습니다.',
  REPORT_MEDIA_DISABLED: '현재 사진을 접수할 수 없습니다. 첨부를 해제하고 다시 시도해 주세요.',
  REPORT_MEDIA_NOT_READY: '사진 검사가 완료되지 않았습니다. 잠시 뒤 다시 시도해 주세요.',
  REVIEW_CONFLICT: '처리 상태가 변경되었습니다. 목록을 새로고침하고 내용을 확인해 주세요.',
};
export default function SupplementForm({ report, mediaEnabled, onSaved, refresh }: Props) {
  const [open, setOpen] = useState(report.needsInformation);
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ id: string; mediaIds?: string[] } | null>(null);
  async function submit() {
    if (busy || message.trim().length < 10) return;
    setBusy(true);
    setError('');
    try {
      const attempt = pending.current ?? (pending.current = { id: requestId() });
      if (files.length) {
        if (!mediaEnabled) throw Error('현재 사진 첨부를 지원하지 않습니다.');
        const [{ getAuth }, media] = await Promise.all([
          import('firebase/auth'),
          import('../../services/reportMediaService'),
        ]);
        const user = getAuth().currentUser;
        if (!user) throw Error('다시 로그인해 주세요.');
        media.validateReportMedia(files);
        if (!attempt.mediaIds) attempt.mediaIds = await media.uploadReportMediaDrafts(files, user.uid, attempt.id);
        await media.waitForReportMediaDrafts(attempt.id, attempt.mediaIds);
      }
      await submitAdditionalReportInformation(report.reportId, report.version, message.trim(), {
        clientRequestId: attempt.id,
        mediaIds: attempt.mediaIds || [],
      });
      pending.current = null;
      setFiles([]);
      if (input.current) input.current.value = '';
      setMessage('');
      setOpen(false);
      onSaved();
    } catch (e: any) {
      const code = e.response?.data?.error;
      setError(
        errors[code] ||
          (e.response
            ? '추가정보를 접수하지 못했습니다. 목록을 확인해 주세요.'
            : e.message || '잠시 후 다시 시도해 주세요.'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mt-4 rounded border border-blue-200 bg-blue-50 p-4" aria-label="제보 내용 보완">
      {report.needsInformation && (
        <p className="mb-2 text-sm text-slate-800">
          <strong>운영자 요청</strong> {report.informationRequestMessage || '제보 내용을 보완해 주세요.'}
        </p>
      )}
      <button
        type="button"
        className="font-bold text-blue-900 underline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        disabled={busy}
      >
        {open ? '입력창 접기' : report.needsInformation ? '추가정보 요청에 답하기' : '추가 제보하기'}
      </button>
      <fieldset hidden={!open} disabled={busy} className="mt-3 space-y-3 text-sm">
        <p>
          같은 접수번호에 비공개로 추가됩니다. 공개 목록에 자동 게시되지 않습니다. 주민등록번호나 불필요한
          개인정보는 제외해 주세요.
        </p>
        <label className="block font-bold">
          추가로 확인한 내용 (10~1,000자)
          <textarea
            value={message}
            maxLength={1000}
            rows={4}
            onChange={(e) => setMessage(e.target.value)}
            className="mt-2 w-full rounded border bg-white p-3 font-normal"
          />
        </label>
        {mediaEnabled && (
          <label className="block">
            사진 첨부 (선택, JPEG·PNG·WebP 최대 5장, 각 10MB)
            <input
              type="file"
              ref={input}
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="mt-2 block max-w-full"
              onChange={(e) => {
                pending.current = null;
                setFiles(Array.from(e.target.files || []));
                setError('');
              }}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-red-800">
            {error}{' '}
            <button
              type="button"
              className="underline"
              onClick={() => {
                pending.current = null;
                refresh();
              }}
            >
              목록 새로고침
            </button>
          </p>
        )}
        <button
          type="button"
          className="rounded bg-slate-900 px-4 py-3 font-bold text-white disabled:opacity-50"
          disabled={busy || message.trim().length < 10 || files.length > 5}
          onClick={submit}
        >
          {busy ? '접수 중…' : '추가정보 제출'}
        </button>
        {files.length > 5 && <p role="alert">사진은 최대 5장까지 선택할 수 있습니다.</p>}
      </fieldset>
    </section>
  );
}
