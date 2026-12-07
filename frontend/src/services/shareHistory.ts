export const shareActions = {
  native: '기기 공유',
  photo: '공유 사진 저장 요청',
  copy: '링크·문구 복사',
  facebook: 'Facebook 창 열기',
  x: 'X 창 열기',
  print: '인쇄 창 열기',
  png: '전단지 이미지 저장 요청',
} as const;
type Action = keyof typeof shareActions;
export type ShareRecord = { id: string; action: Action; at: number; done?: boolean; photo?: boolean };
export type ShareStatus = {
  id: string;
  state: 'active' | 'closed' | 'unknown';
  name?: string;
  flyerAllowed: boolean;
  photoAllowed?: boolean;
  sharePhotoAllowed?: boolean;
  flyerState?: 'active' | 'closed' | 'unknown';
};
export const historyKey = 'ma.shares.v1';
export const historyEvent = 'ma-shares-changed';
const preference = 'ma.shares.disabled';
const lifetime = 90 * 86400000;
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(id);

export function historyEnabled() {
  try {
    return localStorage.getItem(preference) !== '1';
  } catch {
    return false;
  }
}
export function readShares(): ShareRecord[] {
  try {
    const raw = localStorage.getItem(historyKey);
    if (!raw) return [];
    const rows = JSON.parse(raw);
    const now = Date.now();
    const valid: ShareRecord[] = Array.isArray(rows)
      ? rows
          .filter(
            (r) =>
              r &&
              validId(r.id) &&
              Object.prototype.hasOwnProperty.call(shareActions, r.action) &&
              Number.isSafeInteger(r.at) &&
              r.at <= now + 60000 &&
              r.at > now - lifetime,
          )
          .slice(0, 50)
          .map(({ id, action, at, done, photo }) => ({
            id,
            action,
            at,
            ...(done === true ? { done: true } : {}),
            ...(photo === true ? { photo: true } : {}),
          }))
      : [];
    if (JSON.stringify(valid) !== raw) localStorage.setItem(historyKey, JSON.stringify(valid));
    return valid;
  } catch {
    return [];
  }
}
export function saveShares(rows: ShareRecord[]) {
  try {
    if (rows.length) localStorage.setItem(historyKey, JSON.stringify(rows.slice(0, 50)));
    else localStorage.removeItem(historyKey);
    window.dispatchEvent(new Event(historyEvent));
    return true;
  } catch {
    return false;
  }
}
export function setHistoryEnabled(enabled: boolean) {
  try {
    localStorage.setItem(preference, enabled ? '0' : '1');
    window.dispatchEvent(new Event(historyEvent));
    return true;
  } catch {
    return false;
  }
}
export function recordShare(id: string, action: Action, photo = false) {
  if (!validId(id) || !historyEnabled()) return false;
  return saveShares([{ id, action, at: Date.now(), photo }, ...readShares()]);
}
export async function checkShares(ids: string[], signal: AbortSignal): Promise<ShareStatus[]> {
  const response = await fetch('/api/v2/shares/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    signal,
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw Error('unavailable');
  const data = await response.json();
  if (!Array.isArray(data.items)) throw Error('invalid');
  return data.items.filter(
    (item: ShareStatus) => item && ids.includes(item.id) && ['active', 'closed', 'unknown'].includes(item.state),
  );
}
export function needsRemoval(row: ShareRecord, status?: ShareStatus) {
  return (
    !!status &&
    (status.state === 'closed' ||
      (row.photo === true && (row.action === 'native' || row.action === 'photo') && status.sharePhotoAllowed === false) ||
      ((status.flyerState === 'closed' || (row.photo === true && status.photoAllowed === false)) &&
        (row.action === 'print' || row.action === 'png')))
  );
}
