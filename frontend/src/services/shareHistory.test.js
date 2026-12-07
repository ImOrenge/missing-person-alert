import { historyKey, needsRemoval, readShares, recordShare, setHistoryEnabled } from './shareHistory';

beforeEach(() => localStorage.clear());

test('keeps the latest 50 actions and respects opt-out without deleting earlier entries', () => {
  for (let i = 0; i < 51; i++) recordShare(String(i), 'copy');
  setHistoryEnabled(false);
  expect(recordShare('next', 'print')).toBe(false);
  expect(readShares()).toHaveLength(50);
  expect(readShares()[0].id).toBe('50');
});

test('purges expired, malformed and extra personal data on read', () => {
  const row = { id: 'case', action: 'png', at: Date.now() };
  localStorage.setItem(historyKey, JSON.stringify([
    { ...row, name: 'private' }, { ...row, at: row.at - 90 * 86400000 }, { ...row, id: '../' },
  ]));
  expect(readShares()).toEqual([row]);
  expect(JSON.parse(localStorage.getItem(historyKey))).toEqual([row]);
});

test('only affected formats require cleanup when a permission changes', () => {
  const photo = { action: 'png', photo: true };
  expect(needsRemoval(photo, { state: 'unknown' })).toBe(false);
  expect(needsRemoval(photo, { state: 'active', photoAllowed: false })).toBe(true);
  expect(needsRemoval({ action: 'print' }, { state: 'active', photoAllowed: false })).toBe(false);
  expect(needsRemoval({ action: 'copy' }, { state: 'active', flyerState: 'closed' })).toBe(false);
  expect(needsRemoval({ action: 'copy' }, { state: 'closed' })).toBe(true);
});

test('photo sharing follows the external photo switch independently of flyers', () => {
  for (const action of ['native', 'photo']) {
    const row = {action, photo:true};
    expect(needsRemoval(row, {state:'active', sharePhotoAllowed:false, photoAllowed:true})).toBe(true);
    expect(needsRemoval(row, {state:'active', sharePhotoAllowed:true, photoAllowed:false})).toBe(false);
    expect(needsRemoval(row, {state:'unknown'})).toBe(false);
  }
});
