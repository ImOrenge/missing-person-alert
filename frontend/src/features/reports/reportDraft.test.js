import { webcrypto } from 'crypto';
import { TextEncoder, TextDecoder } from 'util';
import { commitDraft, deleteSubmittedDraft, openDraft, readDraft, sealDraft, unlock } from './reportDraft';

const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  Object.assign(globalThis, { TextEncoder, TextDecoder });
});
afterEach(() => localStorage.clear());
afterAll(() => {
  if (original) Object.defineProperty(globalThis, 'crypto', original);
  else delete globalThis.crypto;
});
const draft = {
  clientRequestId: 'a'.repeat(36),
  reportType: 'sighting',
  caseId: 'sample',
  occurredAt: '2026-01-01T10:30',
  location: { address: '비공개주소', lat: 37, lng: 127 },
  description: '비공개목격내용',
  person: { clothing: '검은 외투' },
};

test('encrypted drafts survive reopening without contacts, files or consent and are bound to the account', async () => {
  const key = await unlock('example-only');
  const record = await sealDraft(
    'alice',
    { ...draft, contactPhone: '010', files: ['secret'], consent: true },
    key,
  );
  commitDraft('alice', record, null);
  expect(JSON.stringify(localStorage)).not.toContain(draft.description);
  expect(readDraft('bob')).toBeNull();
  const saved = readDraft('alice');
  expect(await openDraft('alice', saved, await unlock('example-only', saved.salt))).toEqual(draft);
  await expect(openDraft('bob', record, key)).rejects.toBeDefined();
  await expect(openDraft('alice', record, await unlock('wrong-password', record.salt))).rejects.toBeDefined();
  await expect(openDraft('alice', { ...record, expires: record.expires - 1 }, key)).rejects.toBeDefined();
});

test('a stale tab cannot overwrite a newer save or revive a submitted draft', async () => {
  const key = await unlock('example-only');
  const first = await sealDraft('alice', draft, key);
  const next = await sealDraft('alice', { ...draft, description: 'changed' }, key);
  commitDraft('alice', first, null);
  commitDraft('alice', next, first);
  expect(() => commitDraft('alice', first, first)).toThrow('CONFLICT');
  deleteSubmittedDraft('alice', 'another-id');
  expect(readDraft('alice')).toEqual(next);
  deleteSubmittedDraft('alice', draft.clientRequestId);
  expect(readDraft('alice')).toBeNull();
  expect(() => commitDraft('alice', next, next)).toThrow('CONFLICT');
});

test('expired drafts cannot be restored and are removed on access', async () => {
  const key = await unlock('example-only');
  const saved = await sealDraft('alice', draft, key);
  commitDraft('alice', saved, null);
  const now = jest.spyOn(Date, 'now').mockReturnValue(saved.expires);
  try {
    expect(readDraft('alice')).toBeNull();
    expect(localStorage.length).toBe(0);
    await expect(openDraft('alice', saved, key)).rejects.toThrow('EXPIRED');
  } finally {
    now.mockRestore();
  }
});
