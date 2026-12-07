import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Heart, HelpCircle, Info, LogIn, MessageCircle, ShieldCheck } from 'lucide-react';
import type { MissingPerson } from '../../types';
import CaseSearchPicker from './CaseSearchPicker';
import { COMMUNITY_KIND_LABELS } from './community-utils';
import type { PublicCommunityKind } from './types';

interface CommunityComposerProps {
  persons: MissingPerson[];
  personId: string | null;
  onPersonChange: (id: string | null) => void;
  loggedIn: boolean;
  onOpenLogin: () => void;
  onCancel: () => void;
  onOpenReport: (id?: string) => void;
  nickname: string;
  onNicknameChange: (value: string) => void;
  onSubmit: (kind: PublicCommunityKind, content: string, anonymous: boolean, title: string) => Promise<void>;
}

const categories = [
  { value: 'free', Icon: MessageCircle, hint: '함께 나누고 싶은 이야기를 적어 주세요.' },
  { value: 'question', Icon: HelpCircle, hint: '궁금한 점을 구체적으로 적어 주세요.' },
  { value: 'support', Icon: Heart, hint: '가족과 수색에 힘쓰는 분들에게 응원을 남겨 주세요.' },
  { value: 'info', Icon: Info, hint: '도움이 되는 제도나 확인된 정보를 공유해 주세요.' },
] as const;

const primary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-sm bg-[var(--portal-navy-800)] px-5 text-sm font-bold text-white hover:brightness-110 disabled:opacity-50';

export default function CommunityComposer({
  persons,
  personId,
  onPersonChange,
  loggedIn,
  onOpenLogin,
  onCancel,
  onOpenReport,
  nickname,
  onNicknameChange,
  onSubmit,
}: CommunityComposerProps) {
  const [kind, setKind] = useState<PublicCommunityKind>(personId ? 'support' : 'free');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (posting) return;
    if (!title.trim() || title.length > 80) return setError('제목을 1~80자로 입력해 주세요.');
    if (content.trim().length < 10) return setError('글 내용을 10자 이상 입력해 주세요.');
    if (!anonymous && nickname.trim().length < 2) return setError('공개 별명을 2~20자로 입력해 주세요.');
    setError('');
    setPosting(true);
    try {
      await onSubmit(kind, content.trim(), anonymous, title.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '글을 등록하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <button
        type="button"
        disabled={posting}
        onClick={onCancel}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-slate-700 hover:underline"
      >
        <ArrowLeft size={17} aria-hidden /> 게시판 목록
      </button>
      <section className="c-section-panel" aria-labelledby="community-compose-title">
        <h2 id="community-compose-title" className="text-xl font-bold text-slate-950">
          새 글 작성
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          게시글은 누구나 읽을 수 있습니다. 연락처, 정확한 위치, 외부 링크는 적지 마세요.
        </p>
        {loggedIn ? (
          <form onSubmit={submit} onChange={() => setError('')} className="mt-6" aria-busy={posting}>
            <fieldset disabled={posting} className="min-w-0 space-y-6">
              <div>
                <p className="text-sm font-bold text-slate-700">글 유형</p>
                <div role="group" aria-label="글 유형" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {categories.map(({value, Icon}) => {
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={kind === value}
                        onClick={() => setKind(value)}
                        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border px-2 text-sm font-bold ${
                          kind === value
                            ? 'border-[var(--portal-navy-800)] bg-blue-50 text-[var(--portal-navy-800)]'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon size={16} aria-hidden /> {COMMUNITY_KIND_LABELS[value]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="community-title" className="text-sm font-bold text-slate-700">제목</label>
                  <span className="text-xs tabular-nums text-slate-500">{title.length}/80</span>
                </div>
                <input
                  id="community-title"
                  value={title}
                  maxLength={80}
                  aria-required="true"
                  placeholder="글의 주제를 한 줄로 적어 주세요."
                  onChange={(event) => setTitle(event.target.value)}
                  className="mt-2 h-11 w-full rounded-sm border border-slate-300 px-3 focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="community-content" className="text-sm font-bold text-slate-700">
                    글 내용
                  </label>
                  <span className="text-xs tabular-nums text-slate-500">{content.length}/500</span>
                </div>
                <textarea
                  id="community-content"
                  value={content}
                  rows={7}
                  aria-required="true"
                  maxLength={500}
                  aria-describedby="community-length"
                  onChange={(event) => setContent(event.target.value)}
                  placeholder={categories.find((category) => category.value === kind)?.hint}
                  className="mt-2 block w-full resize-y rounded-sm border border-slate-300 p-3 leading-7 focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
                />
                <p id="community-length" className="mt-2 text-xs text-slate-600">
                  텍스트만 10~500자로 작성해 주세요.
                </p>
              </div>
              <CaseSearchPicker
                persons={persons}
                value={personId}
                label="연결할 공개 사건 (선택)"
                onChange={(id) => {
                  onPersonChange(id);
                  setError('');
                }}
              />
              <div>
                <label className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={!anonymous}
                    onChange={(event) => setAnonymous(!event.target.checked)}
                    className="h-4 w-4"
                  />
                  공개 별명 사용
                </label>
                {anonymous ? (
                  <p className="text-sm text-slate-600">작성자가 익명으로 표시됩니다.</p>
                ) : (
                  <label className="block text-sm text-slate-600">
                    공개 별명 (2~20자)
                    <input
                      value={nickname}
                      maxLength={20}
                      onChange={(event) => onNicknameChange(event.target.value)}
                      placeholder="개인정보가 없는 별명"
                      className="mt-2 block h-11 w-full rounded-sm border border-slate-300 px-3 sm:max-w-xs"
                    />
                  </label>
                )}
              </div>
              {error && (
                <p role="alert" className="break-words rounded-sm bg-red-50 p-3 text-sm text-red-800">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={onCancel}
                  className="min-h-11 rounded-sm border border-slate-300 px-5 text-sm font-bold text-slate-700"
                >
                  취소
                </button>
                <button type="submit" className={primary}>
                  {posting ? '등록 중…' : `${COMMUNITY_KIND_LABELS[kind]} 등록`}
                </button>
              </div>
            </fieldset>
          </form>
        ) : (
          <div className="mt-6 space-y-4 border-t border-slate-200 pt-5">
            <p className="text-sm text-slate-700">
              로그인하면 익명이나 공개 별명으로 게시글을 작성할 수 있습니다.
            </p>
            <button type="button" onClick={onOpenLogin} className={primary}>
              <LogIn size={17} aria-hidden /> 로그인
            </button>
          </div>
        )}
      </section>
      <aside className="flex items-start gap-3 rounded-sm border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">
        <ShieldCheck size={20} className="mt-0.5 flex-none" aria-hidden />
        <div>
          <strong>목격 정보는 제보로 보내 주세요.</strong>
          <p>
            제보는 비공개로 접수하며 승인 후 본문과 주소가 공개될 수 있습니다. 긴급한 상황은 112에 먼저
            신고하세요.
          </p>
          <button
            type="button"
            disabled={posting}
            onClick={() => onOpenReport(personId || undefined)}
            className="inline-flex min-h-11 items-center gap-1 font-bold text-emerald-800 hover:underline"
          >
            목격 정보 제보 <ArrowRight size={16} aria-hidden />
          </button>
        </div>
      </aside>
    </div>
  );
}
