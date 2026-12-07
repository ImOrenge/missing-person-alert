import React, { useEffect, useState } from 'react';
import { ArrowRight, Heart, MapPin, UserCircle } from 'lucide-react';
import { toast } from 'react-toastify';
import type { MissingPerson } from '../../types';
import {
  createReply,
  deleteComment,
  fetchCommunityPost,
  reportComment,
  toggleLikeComment,
  updateComment,
} from '../../services/commentService';
import {
  COMMUNITY_KIND_LABELS,
  communityPostTitle,
  formatCommunityRelativeTime,
  isDiscussionPost,
} from './community-utils';
import type { PublicCommunityPostDto, CommentReportReason } from './types';
import ReportCommentDialog from './ReportCommentDialog';

const getPersonPhoto = (person?: MissingPerson) => person?.photos?.[0] || person?.photo;
const getGenderLabel = (gender: string) => (gender === 'M' ? '남성' : gender === 'F' ? '여성' : '성별 미상');
const getPersonTypeLabel = (person?: MissingPerson) =>
  ({
    missing_child: '실종 아동',
    runaway: '가출인',
    disabled: '지적장애인',
    dementia: '치매환자',
    facility: '시설보호자',
    unknown: '신원불상',
  })[person?.type || 'unknown'];

function PersonBadge({
  person,
  onOpenMap,
}: {
  person?: MissingPerson;
  onOpenMap: (personId?: string) => void;
}) {
  if (!person)
    return (
      <div className="rounded-sm bg-slate-50 px-3 py-2 text-sm text-slate-500">
        공개 대상 사건 정보를 찾을 수 없습니다.
      </div>
    );
  const photo = getPersonPhoto(person);
  return (
    <button
      type="button"
      onClick={() => onOpenMap(person.id)}
      className="flex w-full items-center gap-3 rounded-none border border-slate-200 bg-slate-50 p-3 text-left transition hover:border-[var(--portal-navy-800)] hover:bg-white"
    >
      <div className="h-12 w-12 flex-none overflow-hidden rounded-sm bg-slate-200">
        {photo ? (
          <img src={photo} alt="" className="h-full w-full object-cover" />
        ) : (
          <UserCircle className="m-3 text-slate-400" size={24} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <strong className="truncate text-sm text-slate-950">{person.name}</strong>
          <span className="rounded bg-red-50 px-1.5 py-0.5 text-sm font-bold text-red-700">수색 중</span>
        </div>
        <p className="mt-1 truncate text-sm text-slate-500">
          {person.age || '나이 미상'}
          {person.age ? '세' : ''} · {getGenderLabel(person.gender)} · {getPersonTypeLabel(person)}
        </p>
        <p className="mt-1 flex items-center gap-1 truncate text-sm text-slate-500">
          <MapPin size={12} className="flex-none" /> {person.location.address}
        </p>
      </div>
      <ArrowRight size={16} className="flex-none text-slate-400" />
    </button>
  );
}

type Thread = Awaited<ReturnType<typeof fetchCommunityPost>>;
interface Props {
  id: string;
  persons: MissingPerson[];
  loggedIn: boolean;
  nickname: string;
  onNicknameChange: (name: string) => void;
  prepareNickname: (anonymous: boolean) => Promise<void>;
  onOpenLogin: () => void;
  onBack: () => void;
  onOpenMap: (id?: string) => void;
}
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 disabled:opacity-50';
const primary =
  'min-h-11 rounded-md bg-[var(--portal-navy-800)] px-5 text-sm font-bold text-white disabled:opacity-50';
const field = 'mt-2 block w-full rounded-md border border-slate-300 bg-white p-3 text-base';
const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : '처리하지 못했습니다. 다시 시도해 주세요.';

export default function CommunityThread({
  id,
  persons,
  loggedIn,
  nickname,
  onNicknameChange,
  prepareNickname,
  onOpenLogin,
  onBack,
  onOpenMap,
}: Props) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState<{ title: string; content: string } | null>(null);
  const [reply, setReply] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [reportId, setReportId] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetchCommunityPost(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setThread(data);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(message(cause));
      });
    return () => controller.abort();
  }, [id, retry]);
  const loaded = !!thread;
  useEffect(() => {
    if (!loaded) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById('community-item-' + id);
      if (target) {
        target.scrollIntoView({ block: 'center' });
        target.focus({ preventScroll: true });
      } else document.getElementById('community-thread-title')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [id, loaded]);

  const run = async (action: () => Promise<void>) => {
    if (pending) return;
    setPending(true);
    try {
      await action();
    } catch (cause) {
      toast.error(message(cause));
    } finally {
      setPending(false);
    }
  };
  const sendReport = async (reason: CommentReportReason, description: string) => {
    if (!reportId) return;
    await run(async () => {
      await reportComment(reportId, reason, description || undefined);
      setReportId(null);
      toast.success('신고가 접수되었습니다.');
    });
  };
  const remove = (post: PublicCommunityPostDto) => {
    if (!thread || !window.confirm(post.parentId ? '댓글을 삭제하시겠습니까?' : '게시글을 삭제하시겠습니까?'))
      return;
    void run(async () => {
      await deleteComment(post.id);
      if (post.parentId)
        setThread({ ...thread, replies: thread.replies.filter((row) => row.id !== post.id) });
      else onBack();
      toast.success('삭제되었습니다.');
    });
  };
  const actions = (post: PublicCommunityPostDto) => (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {post.viewer?.canEdit && (
        <>
          {!post.parentId && (
            <button
              disabled={pending}
              type="button"
              onClick={() =>
                setDraft({ title: communityPostTitle(post).slice(0, 80), content: post.content })
              }
            >
              수정
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            className="min-h-10 text-red-700"
            onClick={() => remove(post)}
          >
            삭제
          </button>
        </>
      )}
      <button
        type="button"
        className="min-h-10 text-slate-600"
        aria-label={post.parentId ? '댓글 신고' : '게시글 신고'}
        onClick={() => (loggedIn ? setReportId(post.id) : onOpenLogin())}
      >
        신고
      </button>
    </div>
  );
  const back = (
    <button type="button" className={button} onClick={onBack}>
      ← 게시판 목록
    </button>
  );
  if (!thread)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {back}
        <h1 className="text-xl font-bold">게시글</h1>
        {error ? (
          <div role="alert">
            {error}{' '}
            <button className={button} onClick={() => setRetry((value) => value + 1)}>
              다시 시도
            </button>
          </div>
        ) : (
          <p role="status">게시글을 불러오는 중입니다.</p>
        )}
      </div>
    );
  const { item, replies } = thread;
  const person = persons.find((row) => row.id === item.caseId);
  const discussion = isDiscussionPost(item);
  const like = () => {
    if (!discussion) return;
    if (!loggedIn) return onOpenLogin();
    void run(async () => {
      const result = await toggleLikeComment(item.id);
      setThread({
        ...thread,
        item: {
          ...item,
          likeCount: result.likes,
          viewer: { liked: result.liked, canEdit: !!item.viewer?.canEdit },
        },
      });
    });
  };
  const edit = () => {
    if (!discussion || !draft) return;
    if (!draft.title.trim() || draft.content.trim().length < 10)
      return toast.error('제목과 10자 이상의 본문을 입력해 주세요.');
    void run(async () => {
      const updated = await updateComment(item.id, draft.content.trim(), draft.title.trim());
      setThread({ ...thread, item: updated });
      setDraft(null);
      toast.success('수정되었습니다.');
    });
  };
  const respond = () => {
    if (!discussion) return;
    if (reply.trim().length < 10) return toast.error('댓글은 10자 이상 입력해 주세요.');
    void run(async () => {
      await prepareNickname(anonymous);
      const created = await createReply(item.id, { content: reply.trim(), isAnonymous: anonymous });
      setThread({ ...thread, replies: [...replies, created] });
      setReply('');
      toast.success('댓글이 등록되었습니다.');
    });
  };
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-8 text-slate-900 [overflow-wrap:anywhere]">
      {back}
      <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        <span className="text-sm font-bold text-blue-800">{COMMUNITY_KIND_LABELS[item.kind]}</span>
        <h1
          tabIndex={-1}
          id="community-thread-title"
          className="mt-2 text-2xl font-bold leading-snug outline-none"
        >
          {communityPostTitle(item)}
        </h1>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-sm text-slate-600">
          <span>
            {discussion ? item.authorLabel : item.sourceLabel} ·{' '}
            <time dateTime={item.createdAt}>{formatCommunityRelativeTime(item.createdAt)}</time>
            {discussion && item.edited ? ' · 수정됨' : ''}
          </span>
          {discussion && actions(item)}
        </div>
        {discussion && draft ? (
          <form
            className="mt-5 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              edit();
            }}
          >
            <label className="block">
              제목
              <input
                className={field}
                required
                maxLength={80}
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />
            </label>
            <label className="block">
              본문
              <textarea
                className={field}
                required
                rows={7}
                minLength={10}
                maxLength={500}
                value={draft.content}
                onChange={(event) => setDraft({ ...draft, content: event.target.value })}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={pending} className={button} onClick={() => setDraft(null)}>
                취소
              </button>
              <button disabled={pending} className={primary}>
                수정 저장
              </button>
            </div>
          </form>
        ) : (
          <p className="my-7 whitespace-pre-wrap leading-8">
            {discussion ? item.content : item.publicDescription}
          </p>
        )}
        {!discussion && (
          <p className="my-5 rounded-md bg-emerald-50 p-4 text-emerald-900">
            검토된 목격 정보 · 공개 위치 {item.publicLocationText}
          </p>
        )}
        {item.caseId && (
          <div className="mt-6">
            <p className="mb-2 text-sm font-bold">관련 사건</p>
            {person ? (
              <PersonBadge person={person} onOpenMap={onOpenMap} />
            ) : (
              <button className={button} onClick={() => onOpenMap(item.caseId)}>
                지도에서 관련 사건 확인
              </button>
            )}
          </div>
        )}
        {discussion && (
          <div className="mt-6 text-center">
            <button className={button} disabled={pending} aria-pressed={!!item.viewer?.liked} onClick={like}>
              <Heart
                size={17}
                className="text-rose-600"
                fill={item.viewer?.liked ? 'currentColor' : 'none'}
              />
              공감 {item.likeCount}
            </button>
          </div>
        )}
      </article>
      {discussion && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
          <h2 className="text-lg font-bold">댓글 {replies.length}</h2>
          <ol className="mt-2 divide-y divide-slate-100">
            {replies.map((row) => (
              <li
                key={row.id}
                id={'community-item-' + row.id}
                tabIndex={-1}
                className="scroll-mt-24 py-3 focus:ring-2 focus:ring-blue-400"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <strong>{row.authorLabel}</strong> · {formatCommunityRelativeTime(row.createdAt)}
                  </span>
                  {actions(row)}
                </div>
                <p className="whitespace-pre-wrap leading-7">{row.content}</p>
              </li>
            ))}
          </ol>
          {!replies.length && <p className="my-4 text-sm text-slate-600">아직 댓글이 없습니다.</p>}
          {loggedIn ? (
            <form
              className="mt-4 border-t border-slate-200 pt-5"
              onSubmit={(event) => {
                event.preventDefault();
                respond();
              }}
            >
              <label className="font-bold">
                댓글 작성
                <textarea
                  className={field + ' font-normal'}
                  rows={3}
                  required
                  minLength={10}
                  maxLength={500}
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  placeholder="연락처와 정확한 위치를 제외하고 10~500자로 작성해 주세요."
                />
              </label>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <label className="text-sm">
                    <input
                      type="checkbox"
                      checked={!anonymous}
                      onChange={(event) => setAnonymous(!event.target.checked)}
                    />{' '}
                    공개 별명 사용
                  </label>
                  {!anonymous && (
                    <input
                      className={field}
                      aria-label="댓글 공개 별명"
                      placeholder="별명 2~20자"
                      maxLength={20}
                      value={nickname}
                      onChange={(event) => onNicknameChange(event.target.value)}
                    />
                  )}
                </div>
                <button className={primary} disabled={pending}>
                  댓글 등록
                </button>
              </div>
            </form>
          ) : (
            <button className={button} onClick={onOpenLogin}>
              로그인하고 댓글 쓰기
            </button>
          )}
        </section>
      )}
      <ReportCommentDialog
        open={!!reportId}
        submitting={pending}
        onClose={() => !pending && setReportId(null)}
        onSubmit={sendReport}
      />
    </div>
  );
}
