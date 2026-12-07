import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import type { User } from 'firebase/auth';
import type { MissingPerson } from '../types';
import type { PublicCommunityPostDto } from '../features/community/types';
import {
  createComment,
  fetchCommunityFeed,
  fetchCommunityPost,
  createReply,
  updateComment,
  toggleLikeComment,
} from '../services/commentService';
import CommunityFeed from './CommunityFeed';

jest.mock('../services/commentService', () => {
  const { jest: mock } = require('@jest/globals');
  return {
    createComment: mock.fn(),
    fetchCommunityPost: mock.fn(),
    createReply: mock.fn(),
    updateComment: mock.fn(),
    toggleLikeComment: mock.fn(),
    ensureCommentAuth: mock.fn(),
    fetchCommunityFeed: mock.fn(),
    fetchCommunityProfile: async () => ({ publicNickname: null }),
  };
});
jest.mock('react-toastify', () => ({ toast: { success: () => {}, error: () => {} } }));

const person: MissingPerson = {
  id: 'case-1',
  name: '테스트 사건',
  age: 30,
  gender: 'F',
  type: 'unknown',
  status: 'active',
  location: { lat: 0, lng: 0, address: '서울' },
  description: '',
  missingDate: '2026-01-01',
};
const user = { uid: 'reader' } as User;
const post: PublicCommunityPostDto = {
  id: 'post',
  caseId: person.id,
  parentId: null,
  authorLabel: '익명',
  kind: 'support',
  content: '무사히 돌아오시기를 바랍니다.',
  likeCount: 2,
  replyCount: 1,
  edited: false,
  createdAt: '2026-01-02',
  updatedAt: '2026-01-02',
};
const reply = { ...post, id: 'reply', parentId: post.id, content: '함께 응원하고 있습니다.', replyCount: 0 };
const feed = { items: [post, reply], nextCursor: null, capped: false };
const openLogin = jest.fn();

function Board({
  guest = false,
  itemId = undefined,
  linked = true,
}: {
  guest?: boolean;
  itemId?: string;
  linked?: boolean;
}) {
  const [route, setRoute] = useState<{ personId: string | null; writing: boolean; id?: string }>({
    personId: linked ? person.id : null,
    writing: false,
    id: itemId,
  });
  return (
    <CommunityFeed
      persons={[person]}
      currentUser={guest ? null : user}
      initialMissingPersonId={route.personId}
      initialItemId={route.id}
      writing={route.writing}
      onNavigate={(personId, writing, replace, id) => setRoute({ personId, writing, id })}
      onOpenLogin={openLogin}
      onOpenMap={jest.fn()}
      onOpenReport={jest.fn()}
    />
  );
}

let container: HTMLDivElement;
let root: Root;
const originalScroll = HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  window.history.replaceState({}, '', '/community');
  jest.mocked(fetchCommunityPost).mockResolvedValue({ item: post, replies: [reply] });
  jest.mocked(fetchCommunityFeed).mockResolvedValue(feed);
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
  HTMLElement.prototype.scrollIntoView = jest.fn();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  HTMLElement.prototype.scrollIntoView = originalScroll;
  jest.restoreAllMocks();
  jest.resetAllMocks();
});

async function click(label: string) {
  const button = Array.from(container.querySelectorAll<HTMLElement>('button,a')).find((node) =>
    node.textContent?.includes(label),
  );
  if (!button) throw new Error(`Missing button: ${label}`);
  await act(async () => {
    button.click();
  });
}

async function typePost(content: string, selector = 'textarea') {
  const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, content);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('lets a guest open a post and returns from the login prompt without publishing', async () => {
  await act(async () => {
    root.render(<Board guest />);
  });
  expect(container.querySelector('textarea')).toBeNull();
  expect(container.querySelector('a')?.getAttribute('href')).toContain('itemId=post');
  await click(post.content);
  expect(container.querySelector('[aria-label="게시글 신고"]')).not.toBeNull();
  expect(container.textContent).toContain(reply.content);
  await click('게시판 목록');
  await click('글쓰기');
  expect(container.textContent).not.toContain(post.content);
  await click('로그인');
  expect(openLogin).toHaveBeenCalledTimes(1);
  await click('목록');
  expect(container.textContent).toContain(post.content);
  expect(createComment).not.toHaveBeenCalled();
});

it('keeps the selected case, retains failed input and opens the new thread after retry', async () => {
  const created = { ...post, id: 'new', content: '가족분들께 응원의 마음을 전합니다.', replyCount: 0 };
  jest
    .mocked(createComment)
    .mockRejectedValueOnce(new Error('잠시 후 다시 시도하세요'))
    .mockResolvedValue(created);
  await act(async () => {
    root.render(<Board />);
  });
  await click('글쓰기');
  expect(container.textContent).toContain(person.name);
  expect(container.textContent).not.toContain(post.content);
  await typePost('응원합니다', '#community-title');
  await typePost('짧은 글');
  await click('응원 등록');
  expect(createComment).not.toHaveBeenCalled();
  expect(container.textContent).toContain('10자 이상');
  await typePost(created.content);
  await click('응원 등록');
  expect(container.textContent).toContain('잠시 후 다시 시도하세요');
  expect(container.querySelector('textarea')?.value).toBe(created.content);
  jest.mocked(fetchCommunityPost).mockResolvedValue({ item: created, replies: [] });
  await click('응원 등록');
  expect(createComment).toHaveBeenLastCalledWith(person.id, {
    title: '응원합니다',
    content: created.content,
    kind: 'support',
    isAnonymous: true,
  });
  expect(fetchCommunityPost).toHaveBeenCalledWith(created.id, expect.anything());
  expect(container.textContent).toContain(created.content);
});

it('opens the parent and focuses the linked reply from a notification', async () => {
  await act(async () => {
    root.render(<Board itemId={reply.id} />);
  });
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  expect(document.activeElement?.textContent).toContain(reply.content);
  expect(document.activeElement?.id).toBe(`community-item-${reply.id}`);
});

it('publishes a titled standalone post without requiring a case', async () => {
  const created: PublicCommunityPostDto = {
    ...post,
    caseId: '',
    kind: 'free',
    title: '함께 이야기해요',
    replyCount: 0,
  };
  jest.mocked(createComment).mockResolvedValue(created);
  jest.mocked(fetchCommunityPost).mockResolvedValue({ item: created, replies: [] });
  await act(async () => {
    root.render(<Board linked={false} />);
  });
  await click('글쓰기');
  await typePost(created.content);
  await click('자유소통 등록');
  expect(createComment).not.toHaveBeenCalled();
  await typePost(created.title!, '#community-title');
  await click('자유소통 등록');
  expect(createComment).toHaveBeenCalledWith(null, {
    title: created.title,
    content: created.content,
    kind: 'free',
    isAnonymous: true,
  });
  expect(container.querySelector('h1')?.textContent).toBe(created.title);
  expect(container.textContent).not.toContain('관련 사건');
});

it('loads a thread directly and supports title editing, likes and comments', async () => {
  const item = { ...post, caseId: '', viewer: { canEdit: true, liked: false } };
  jest.mocked(fetchCommunityPost).mockResolvedValue({ item, replies: [] });
  jest.mocked(updateComment).mockResolvedValue({ ...item, title: '수정한 제목' });
  jest.mocked(toggleLikeComment).mockResolvedValue({ liked: true, likes: 3 });
  jest.mocked(createReply).mockResolvedValue({ ...reply, caseId: '' });
  await act(async () => {
    root.render(<Board linked={false} itemId={item.id} />);
  });
  expect(fetchCommunityFeed).not.toHaveBeenCalled();
  await click('수정');
  await typePost('수정한 제목', 'input[maxlength="80"]');
  await click('수정 저장');
  expect(updateComment).toHaveBeenCalledWith(item.id, item.content, '수정한 제목');
  expect(container.querySelector('h1')?.textContent).toBe('수정한 제목');
  await click('공감');
  expect(container.querySelector('[aria-pressed="true"]')).not.toBeNull();
  await typePost(reply.content);
  await click('댓글 등록');
  expect(createReply).toHaveBeenCalledWith(item.id, { content: reply.content, isAnonymous: true });
  expect(container.textContent).toContain(reply.content);
});

it('offers a way back when a linked thread is unavailable', async () => {
  jest.mocked(fetchCommunityPost).mockRejectedValue(new Error('공개되지 않은 글입니다.'));
  await act(async () => {
    root.render(<Board itemId="gone" />);
  });
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('공개되지 않은 글');
  await click('게시판 목록');
  expect(container.textContent).toContain('글쓰기');
});
