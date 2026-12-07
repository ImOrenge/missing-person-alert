import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { toast } from 'react-toastify';
import type { MissingPerson } from '../types';
import { getPathForView } from '../app-routing/route-contract';
import {
  createComment,
  ensureCommentAuth,
  fetchCommunityFeed,
  fetchCommunityProfile,
  saveCommunityProfile,
} from '../services/commentService';
import type { PublicCollaborationItem, PublicCommunityKind } from '../features/community/types';
import CommunityBoard from '../features/community/CommunityBoard';
import CommunityComposer from '../features/community/CommunityComposer';
import CommunityThread from '../features/community/CommunityThread';

interface CommunityFeedProps {
  persons: MissingPerson[];
  currentUser: User | null;
  writing: boolean;
  initialMissingPersonId?: string | null;
  initialItemId?: string | null;
  onNavigate: (personId: string | null, writing: boolean, replace: boolean, itemId?: string) => void;
  onOpenMap: (personId?: string) => void;
  onOpenReport: (personId?: string) => void;
  onOpenLogin: () => void;
}

export default function CommunityFeed({
  persons,
  currentUser,
  writing,
  initialMissingPersonId: caseId = null,
  initialItemId: itemId = null,
  onNavigate,
  onOpenMap,
  onOpenReport,
  onOpenLogin,
}: CommunityFeedProps) {
  const [items, setItems] = useState<PublicCollaborationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [postCase, setPostCase] = useState(caseId);
  const [nickname, setNickname] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const screen = writing ? 'write' : itemId ? 'post:' + itemId : 'board';
  const previousScreen = useRef(screen);
  const uid = currentUser?.uid;

  useEffect(() => {
    setPostCase(caseId);
  }, [caseId, writing]);
  useEffect(() => {
    if (previousScreen.current === screen) return;
    previousScreen.current = screen;
    document.getElementById('portal-main')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [screen]);

  useEffect(() => {
    setNickname('');
    setSavedName(null);
    if (!uid) return;
    let active = true;
    fetchCommunityProfile()
      .then(({ publicNickname }) => {
        if (!active) return;
        setSavedName(publicNickname);
        setNickname((value) => value || publicNickname || '');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [uid]);

  useEffect(() => {
    if (screen !== 'board') return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(null);
    setItems([]);
    fetchCommunityFeed({ board: true, order: 'latest', caseId: caseId || undefined, limit: 100, signal })
      .then((result) => {
        if (!signal.aborted) setItems(result.items);
      })
      .catch((cause) => {
        if (!signal.aborted) setError(cause.message || '게시글을 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [caseId, screen, uid, retry]);

  const prepareNickname = async (anonymous: boolean) => {
    ensureCommentAuth();
    if (anonymous) return;
    const normalized = nickname.replace(/\s+/g, ' ').trim();
    if (normalized.length < 2 || normalized.length > 20)
      throw new Error('공개 별명은 2~20자로 입력해 주세요.');
    if (normalized !== savedName) {
      const saved = await saveCommunityProfile(normalized);
      setSavedName(saved.publicNickname);
      setNickname(saved.publicNickname);
    }
  };
  const back = () => onNavigate(caseId, false, true);
  const submit = async (kind: PublicCommunityKind, content: string, isAnonymous: boolean, title: string) => {
    await prepareNickname(isAnonymous);
    const created = await createComment(postCase, {
      title: title.trim(),
      content: content.trim(),
      kind,
      isAnonymous,
    });
    onNavigate(caseId === postCase ? caseId : null, false, true, created.id);
    toast.success('게시글이 등록되었습니다.');
  };
  const identity = { loggedIn: !!uid, onOpenLogin, nickname, onNicknameChange: setNickname };
  if (writing)
    return (
      <CommunityComposer
        {...identity}
        persons={persons}
        personId={postCase}
        onPersonChange={setPostCase}
        onCancel={back}
        onOpenReport={onOpenReport}
        onSubmit={submit}
      />
    );
  if (itemId)
    return (
      <CommunityThread
        key={JSON.stringify([itemId, uid])}
        {...identity}
        id={itemId}
        persons={persons}
        onBack={back}
        onOpenMap={onOpenMap}
        prepareNickname={prepareNickname}
      />
    );
  return (
    <CommunityBoard
      persons={persons}
      items={items}
      caseId={caseId}
      loading={loading}
      error={error}
      onRetry={() => setRetry((value) => value + 1)}
      onCaseChange={(id) => onNavigate(id, false, true)}
      onWrite={() => onNavigate(caseId, true, false)}
      onOpenReport={onOpenReport}
      hrefFor={(id) => getPathForView('community', caseId || undefined, id)}
      onOpen={(id) => onNavigate(caseId, false, false, id)}
    />
  );
}
