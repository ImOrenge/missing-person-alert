// @ts-nocheck -- CRA runs colocated tests with Jest globals.
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import apiClient from '../../services/apiClient';
import CommunityNewsAdmin from './CommunityNewsAdmin';
import { PublicCommunityNews } from './CommunityNewsList';

jest.mock('../../services/apiClient', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));
jest.mock('axios', () => ({ isAxiosError: () => false }));

it('관리자가 원문을 확인하고 입력한 문구만 공개 카드에 표시한다', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const box = document.createElement('div');
  const root = createRoot(box);
  const row = { id: 'sample', source: 'dcinside', url: 'https://gall.dcinside.com/board/view/?id=missing2009&no=1',
    title: '수집된 제목', snippet: '비공개 원문 단서', firstSeen: Date.now(), version: 1 };
  let decision;
  apiClient.get.mockImplementation(async path => {
    if (path.endsWith('/feeds')) return { data: { feeds: [{ source: 'dcinside', urls: [] }] } };
    if (path.endsWith('/queue')) return { data: { items: decision ? [] : [row] } };
    return { data: { stories: decision ? [{ id: 'case', items: [{ ...decision, id: row.id, url: row.url, source: row.source }] }] : [], nextCursor: null } };
  });
  apiClient.post.mockImplementation(async (_, body) => { decision = body; });
  try {
    await act(async () => root.render(<CommunityNewsAdmin />));
    const form = box.querySelector('form.c-section-panel');
    const change = (selector, value) => {
      const element = form.querySelector(selector);
      element.value = value;
      Simulate.change(element);
    };
    act(() => {
      change('input[type=date]', '2026-11-28');
      change('input:not([type])', '승인 제목');
      change('textarea', '검토된 소식');
      change('select', 'followup');
    });
    await act(async () => Simulate.submit(form));
    expect(apiClient.post).toHaveBeenCalledWith('/api/admin/community-news/sample/review', expect.objectContaining({
      action: 'publish', version: 1, kind: 'followup', title: '승인 제목', postDate: '2026-11-28',
    }));
    await act(async () => root.render(<PublicCommunityNews />));
    expect(box.textContent).toContain('검토된 소식');
    expect(box.textContent).toContain('후속 소식');
    expect(box.textContent).not.toContain(row.snippet);
    expect(box.querySelector('a').href).toBe(row.url);
  } finally { act(() => root.unmount()); }
});
