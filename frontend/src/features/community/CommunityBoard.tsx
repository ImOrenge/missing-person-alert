import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Flame,
  Heart,
  MessageCircle,
  MessagesSquare,
  PenSquare,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useVisitField } from '../../app-routing/use-visit-field';
import type { MissingPerson } from '../../types';
import CaseSearchPicker from './CaseSearchPicker';
import {
  COMMUNITY_KIND_LABELS,
  communityPostTitle,
  formatCommunityRelativeTime,
  isDiscussionPost,
} from './community-utils';
import type { CommunityFeedKind, PublicCollaborationItem } from './types';

interface CommunityBoardProps {
  persons: MissingPerson[];
  items: PublicCollaborationItem[];
  caseId: string | null;
  onCaseChange: (id: string | null) => void;
  onWrite: () => void;
  onOpen: (id: string) => void;
  hrefFor: (id: string) => string;
  onOpenReport: (id?: string) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

const categories: CommunityFeedKind[] = ['all', 'free', 'question', 'support', 'info', 'verified_sighting'];
const badge = {
  free: 'bg-slate-100 text-slate-700',
  question: 'bg-violet-50 text-violet-800',
  support: 'bg-blue-50 text-blue-800',
  info: 'bg-amber-50 text-amber-900',
  verified_sighting: 'bg-emerald-50 text-emerald-800',
};
const columns = 'md:grid md:grid-cols-[6rem_minmax(0,1fr)_6rem_5rem_3rem] md:items-center md:gap-x-2';
const panel = 'min-w-0 rounded-xl border border-slate-200 bg-white';
const newest = (a: PublicCollaborationItem, b: PublicCollaborationItem) =>
  Date.parse(b.createdAt) - Date.parse(a.createdAt);
const likes = (item: PublicCollaborationItem) => (isDiscussionPost(item) ? item.likeCount : 0);
const popular = (a: PublicCollaborationItem, b: PublicCollaborationItem) =>
  likes(b) - likes(a) || newest(a, b);

function Timestamp({ value }: { value: string }) {
  return (
    <time dateTime={value} title={new Date(value).toLocaleString('ko-KR')}>
      {formatCommunityRelativeTime(value)}
    </time>
  );
}

export default function CommunityBoard({
  persons,
  items,
  caseId,
  onCaseChange,
  onWrite,
  onOpen,
  hrefFor,
  onOpenReport,
  loading,
  error,
  onRetry,
}: CommunityBoardProps) {
  const [kind, setKind] = useVisitField<CommunityFeedKind>('community.kind', 'all');
  const [order, setOrder] = useVisitField<'latest' | 'popular'>('community.order', 'latest');
  const [query, setQuery] = useVisitField<string>('community.query', '');
  const [showCases, setShowCases] = useState(false);
  const names = useMemo(() => new Map(persons.map((person) => [person.id, person.name])), [persons]);
  const { posts, ranked, comments } = useMemo(() => {
    const posts = items.filter((item) => !isDiscussionPost(item) || !item.parentId);
    return {
      posts,
      ranked: posts
        .filter((item) => likes(item) > 0)
        .sort(popular)
        .slice(0, 5),
      comments: items
        .filter(isDiscussionPost)
        .filter((item) => item.parentId)
        .sort(newest)
        .slice(0, 4),
    };
  }, [items]);
  const term = query.trim().toLocaleLowerCase('ko-KR');
  const visible = useMemo(
    () =>
      posts
        .filter((item) => {
          if (caseId && item.caseId !== caseId) return false;
          if (kind !== 'all' && item.kind !== kind) return false;
          if (!term) return true;
          const body = isDiscussionPost(item) ? item.content : item.publicDescription;
          return [communityPostTitle(item), body].some((text) =>
            text.toLocaleLowerCase('ko-KR').includes(term),
          );
        })
        .sort(order === 'popular' ? popular : newest),
    [posts, caseId, kind, order, term],
  );

  function link(id: string) {
    return {
      href: hrefFor(id),
      onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onOpen(id);
      },
    };
  }

  const filtered = Boolean(term || caseId || kind !== 'all');
  const reset = () => {
    setKind('all');
    setQuery('');
    setShowCases(false);
    if (caseId) onCaseChange(null);
  };

  return (
    <div className="grid items-start gap-5 pb-6 text-slate-900 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section aria-labelledby="board-heading" className="min-w-0">
        <header className="mb-3 flex items-center justify-between gap-3">
          <h2 id="board-heading" className="text-xl font-bold">
            최근 게시글
            {!loading && !error && (
              <span aria-live="polite" className="ml-2 text-base text-blue-800">
                {visible.length}건
              </span>
            )}
          </h2>
          <button type="button" onClick={onWrite} className="c-button">
            <PenSquare size={18} aria-hidden /> 글쓰기
          </button>
        </header>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm leading-6 text-emerald-950">
          <span>목격 위치와 연락처는 비공개로 제보하세요. 긴급 신고는 112입니다.</span>
          <button
            type="button"
            onClick={() => onOpenReport(caseId || undefined)}
            className="inline-flex min-h-10 items-center gap-1 font-bold text-emerald-800 hover:underline"
          >
            <ShieldCheck size={17} aria-hidden /> 목격 정보 제보 <ArrowRight size={15} aria-hidden />
          </button>
        </div>
        <div className={panel}>
          <div
            role="group"
            aria-label="게시글 유형"
            onKeyDown={(event) => {
              if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
              const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
              const index = buttons.indexOf(event.target as HTMLButtonElement);
              if (index < 0) return;
              event.preventDefault();
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? buttons.length - 1
                    : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
              buttons[next].focus();
              buttons[next].click();
            }}
            className="grid grid-cols-3 gap-x-1 border-b border-slate-200 px-2 min-[380px]:flex min-[380px]:flex-wrap min-[380px]:justify-between sm:justify-start sm:gap-x-3 sm:px-4"
          >
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={kind === category}
                onClick={() => setKind(category)}
                className={`min-h-12 border-b-2 px-1 text-sm font-bold sm:px-3 sm:text-base ${
                  kind === category
                    ? 'border-blue-700 text-blue-800'
                    : 'border-transparent text-slate-600 hover:text-blue-800'
                }`}
              >
                {category === 'all' ? '전체' : COMMUNITY_KIND_LABELS[category]}
              </button>
            ))}
          </div>
          <div className="space-y-3 p-3 sm:p-4">
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-0 basis-full sm:flex-1">
                <span className="sr-only">최근 게시글 제목·내용 검색</span>
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3 top-3.5 text-slate-500"
                  aria-hidden
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="최근 게시글 제목·내용 검색"
                  className="h-11 w-full rounded-md border border-slate-300 pl-10 pr-3 text-sm"
                />
              </label>
              <button
                type="button"
                aria-expanded={showCases}
                aria-controls="board-cases"
                onClick={() => setShowCases(!showCases)}
                className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-md border border-slate-300 px-3 text-sm sm:max-w-[12rem]"
              >
                <span className="truncate">
                  {caseId ? names.get(caseId) || '선택한 사건' : '사건별 보기'}
                </span>
                <ChevronDown
                  size={16}
                  aria-hidden
                  className={showCases ? 'shrink-0 rotate-180' : 'shrink-0'}
                />
              </button>
              <select
                aria-label="게시글 정렬"
                value={order}
                onChange={(event) => setOrder(event.target.value === 'popular' ? 'popular' : 'latest')}
                className="h-11 rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="latest">최신순</option>
                <option value="popular">공감순</option>
              </select>
            </div>
            <div id="board-cases" hidden={!showCases}>
              <CaseSearchPicker
                persons={persons}
                value={caseId}
                label="사건별 소통 찾기"
                allowAll
                onChange={(id) => {
                  setShowCases(false);
                  onCaseChange(id);
                }}
              />
            </div>
            {filtered && (
              <button
                type="button"
                onClick={reset}
                className="text-sm font-bold text-blue-800 underline underline-offset-4"
              >
                검색·필터 초기화
              </button>
            )}
          </div>
          {loading ? (
            <p role="status" className="p-10 text-center">
              게시글을 불러오는 중입니다.
            </p>
          ) : error ? (
            <div role="alert" className="p-8 text-center text-red-700">
              {error}
              <button type="button" onClick={onRetry} className="ml-3 underline">
                다시 시도
              </button>
            </div>
          ) : !visible.length ? (
            <div role="status" className="border-t border-slate-200 px-4 py-12 text-center">
              <MessagesSquare size={30} aria-hidden className="mx-auto mb-3 text-slate-500" />
              <p className="font-bold">
                {filtered ? '조건에 맞는 최근 게시글이 없습니다.' : '아직 게시글이 없습니다.'}
              </p>
              <p className="mt-2 text-sm text-slate-600">
                {filtered ? '검색어나 필터를 바꿔 보세요.' : '첫 이야기를 남겨 보세요.'}
              </p>
            </div>
          ) : (
            <>
              <div
                aria-hidden
                className={`hidden border-y border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm font-bold text-slate-600 ${columns}`}
              >
                <span>분류</span>
                <span className="text-left">제목</span>
                <span>작성자</span>
                <span>작성일</span>
                <span>공감</span>
              </div>
              <ul className="divide-y divide-slate-200 border-t border-slate-200 md:border-t-0">
                {visible.map((item) => {
                  const post = isDiscussionPost(item) ? item : null;
                  const person = item.caseId && names.get(item.caseId);
                  return (
                    <li key={item.id}>
                      <a
                        {...link(item.id)}
                        className={`group flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-4 text-sm text-slate-600 hover:bg-blue-50/50 ${columns}`}
                      >
                        <span
                          className={`justify-self-center rounded-md px-2 py-1 font-bold ${badge[item.kind]}`}
                        >
                          {COMMUNITY_KIND_LABELS[item.kind]}
                        </span>
                        <span className="order-3 min-w-0 basis-full md:order-none">
                          <span className="flex items-center gap-2">
                            <strong className="line-clamp-2 break-all text-base text-slate-950 group-hover:text-blue-800 group-hover:underline md:line-clamp-1">
                              {communityPostTitle(item)}
                            </strong>
                            {post && post.replyCount > 0 && (
                              <span className="inline-flex shrink-0 items-center gap-1 font-bold text-blue-800">
                                <MessageCircle size={14} aria-hidden />
                                <span className="sr-only">댓글</span>
                                {post.replyCount}
                              </span>
                            )}
                          </span>
                          {person && <span className="mt-1 block truncate">관련 사건 · {person}</span>}
                        </span>
                        <span className="order-4 max-w-full truncate md:order-none md:text-center">
                          {isDiscussionPost(item) ? item.authorLabel : item.sourceLabel}
                        </span>
                        <span className="ml-auto md:ml-0 md:text-center">
                          <Timestamp value={item.createdAt} />
                        </span>
                        {post ? (
                          <span className="order-5 inline-flex items-center gap-1 md:order-none md:justify-center">
                            <Heart size={14} aria-hidden className="md:hidden" />
                            <span className="sr-only">공감</span>
                            {post.likeCount}
                          </span>
                        ) : (
                          <span aria-hidden className="hidden text-center md:block">
                            —
                          </span>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </section>
      <aside aria-label="커뮤니티 소식" className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-1">
        {!loading && !error && (
          <>
            <section className={`${panel} p-5`}>
              <h2 className="flex items-center gap-2 font-bold">
                <Flame size={19} aria-hidden className="text-orange-600" />
                인기글
              </h2>
              <p className="mt-1 text-sm text-slate-600">최근 불러온 글 중 공감이 많은 순</p>
              {ranked.length ? (
                <ol className="mt-2 divide-y divide-slate-100">
                  {ranked.map((item, index) => (
                    <li key={item.id}>
                      <a
                        {...link(item.id)}
                        className="flex min-h-11 items-center gap-2 py-2 text-sm hover:text-blue-800 hover:underline"
                      >
                        <strong className="w-4 shrink-0 text-blue-800">{index + 1}</strong>
                        <span className="min-w-0 flex-1 truncate font-semibold">
                          {communityPostTitle(item)}
                        </span>
                        <Heart size={13} aria-hidden className="text-slate-500" />
                        <span className="sr-only">공감</span>
                        {likes(item)}
                      </a>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-4 text-sm text-slate-600">아직 공감을 받은 글이 없습니다.</p>
              )}
            </section>
            <section className={`${panel} p-5`}>
              <h2 className="flex items-center gap-2 font-bold">
                <MessagesSquare size={19} aria-hidden className="text-blue-800" />
                최근 댓글
              </h2>
              {comments.length ? (
                <ul className="mt-2 divide-y divide-slate-100">
                  {comments.map((comment) => (
                    <li key={comment.id}>
                      <a
                        {...link(comment.id)}
                        className="block py-3 text-sm hover:text-blue-800 hover:underline"
                      >
                        <span className="block truncate font-semibold">{comment.content}</span>
                        <span className="mt-1 flex justify-between gap-2 text-slate-600">
                          <span className="min-w-0 flex-1 truncate">{comment.authorLabel}</span>
                          <Timestamp value={comment.createdAt} />
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-600">최근 불러온 댓글이 없습니다.</p>
              )}
            </section>
          </>
        )}
        <section className={`${panel} p-5 sm:col-span-2 lg:col-span-1`}>
          <h2 className="flex items-center gap-2 font-bold">
            <BookOpen size={19} aria-hidden className="text-blue-800" />
            게시판 이용 안내
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            누구나 글을 읽을 수 있습니다. 로그인하면 글과 댓글을 남기고 공감할 수 있습니다.
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            검색과 정렬은 최근 불러온 게시글에 적용됩니다. 목격 정보는 운영 검토 후 공개됩니다.
          </p>
        </section>
      </aside>
    </div>
  );
}
