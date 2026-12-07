import type { ReportLocationInput, ReportTypeV2 } from '../../types/reporting';
import type { ReportPersonInfo } from '../../types/publicReport';

export interface ReportDraft {
  clientRequestId: string;
  reportType: ReportTypeV2;
  caseId: string;
  occurredAt: string;
  location: ReportLocationInput | null;
  description: string;
  person: ReportPersonInfo;
}

const lifetime = 24 * 60 * 60 * 1000;
const storageKey = (owner: string) => 'missingalert.report-draft.v1.' + owner;
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...Array.from(bytes)));
const decode = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export type Envelope = { id: string; expires: number; salt: string; iv: string; data: string };
export type Unlock = { key: CryptoKey; salt: string };

export function readDraft(owner: string): Envelope | null {
  if (!owner) return null;
  const raw = localStorage.getItem(storageKey(owner));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (
      /^[a-f0-9]{36}$/.test(value.id) &&
      Number.isSafeInteger(value.expires) &&
      value.expires > Date.now() &&
      value.expires <= Date.now() + lifetime &&
      [value.salt, value.iv, value.data].every((v) => typeof v === 'string' && v.length > 0)
    )
      return value;
  } catch {
    /* Discard malformed or expired local records. */
  }
  localStorage.removeItem(storageKey(owner));
  return null;
}

export function deleteSubmittedDraft(owner: string, id: string) {
  if (readDraft(owner)?.id === id) localStorage.removeItem(storageKey(owner));
}

export async function unlock(
  password: string,
  salt = encode(crypto.getRandomValues(new Uint8Array(16))),
): Promise<Unlock> {
  if (!crypto.subtle) throw Error('UNAVAILABLE');
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: decode(salt) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { key, salt };
}

function params(owner: string, record: Pick<Envelope, 'id' | 'expires' | 'iv'>) {
  return {
    name: 'AES-GCM',
    iv: decode(record.iv),
    additionalData: new TextEncoder().encode(JSON.stringify([owner, record.id, record.expires])),
  };
}

export async function sealDraft(owner: string, draft: ReportDraft, secret: Unlock): Promise<Envelope> {
  const { clientRequestId, reportType, caseId, occurredAt, location, description, person } = draft;
  const header = {
    id: clientRequestId,
    expires: Date.now() + lifetime,
    salt: secret.salt,
    iv: encode(crypto.getRandomValues(new Uint8Array(12))),
  };
  const bytes = new TextEncoder().encode(
    JSON.stringify({ clientRequestId, reportType, caseId, occurredAt, location, description, person }),
  );
  const cipher = await crypto.subtle.encrypt(params(owner, header), secret.key, bytes);
  return { ...header, data: encode(new Uint8Array(cipher)) };
}

export function commitDraft(owner: string, next: Envelope, previous: Envelope | null) {
  const current = readDraft(owner);
  if (!owner || current?.iv !== previous?.iv) throw Error('CONFLICT');
  localStorage.setItem(storageKey(owner), JSON.stringify(next));
}

export async function openDraft(owner: string, record: Envelope, secret: Unlock): Promise<ReportDraft> {
  if (record.expires <= Date.now()) throw Error('EXPIRED');
  const bytes = await crypto.subtle.decrypt(params(owner, record), secret.key, decode(record.data));
  const draft = JSON.parse(new TextDecoder().decode(bytes));
  if (
    draft.clientRequestId !== record.id ||
    !['sighting', 'lead', 'new_case_lead'].includes(draft.reportType) ||
    ![draft.caseId, draft.description, draft.occurredAt].every((v) => typeof v === 'string') ||
    !draft.person ||
    (draft.location !== null &&
      !(
        typeof draft.location?.address === 'string' &&
        Number.isFinite(draft.location.lat) &&
        Number.isFinite(draft.location.lng)
      ))
  )
    throw Error('INVALID');
  return draft;
}
