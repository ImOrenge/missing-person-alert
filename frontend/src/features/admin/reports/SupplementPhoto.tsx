import React, { useEffect, useState } from 'react';
import { getSupplementPhoto } from '../../../services/adminReportingService';

export default function SupplementPhoto({
  reportId,
  draft,
  mediaId,
  index,
}: {
  reportId: string;
  draft: string;
  mediaId: string;
  index: number;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let local = '';
    getSupplementPhoto(reportId, draft, mediaId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        local = URL.createObjectURL(blob);
        setUrl(local);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [open, reportId, draft, mediaId]);
  return (
    <div className="mt-2">
      <button
        type="button"
        className="rounded border bg-white px-3 py-2"
        aria-expanded={open}
        onClick={() => {
          setUrl('');
          setFailed(false);
          setOpen(!open);
        }}
      >
        비공개 사진 {index + 1} {open ? '닫기' : '검토'}
      </button>
      {open &&
        (url ? (
          <img className="mt-2 max-h-96 max-w-full object-contain" src={url} alt={`추가 제보 사진 ${index + 1}`} />
        ) : (
          <p role="status">{failed ? '사진을 표시할 수 없습니다.' : '확인 중입니다.'}</p>
        ))}
    </div>
  );
}
