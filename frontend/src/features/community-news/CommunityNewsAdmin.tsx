import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import apiClient from '../../services/apiClient';
import CommunityNewsList from './CommunityNewsList';
import { adminBase, Candidate, Feed, labels, latestFirst, PublishedItem, Story, useCommunityStories } from './community-news';

const field = 'block w-full rounded border border-slate-300 p-2';
const button = 'rounded border border-slate-300 px-3 py-2 disabled:opacity-50';
const searchTerms = {
  dcinside: 'site:gall.dcinside.com/board/view/ (inurl:missing2009 OR inurl:dcbest) (실종 OR "사람을 찾습니다")',
  bobaedream: 'site:bobaedream.co.kr (실종 OR "가족을 찾습니다")',
  theqoo: 'site:theqoo.net/square/ (실종 OR "수색 종료")',
};
function message(err: unknown) {
  return axios.isAxiosError(err) && typeof err.response?.data?.error === 'string'
    ? err.response.data.error : '요청을 처리하지 못했습니다. 다시 시도해 주세요.';
}

function FeedForm({ feed }: { feed: Feed }) {
  const [value, setValue] = useState(feed.urls.join('\n'));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.put(adminBase + '/feeds/' + feed.source, { urls: value.split(/\s+/).filter(Boolean) });
      setStatus(value.trim() ? '저장했습니다. 다음 수집부터 적용됩니다.' : '이 수집처를 중지했습니다.');
    } catch (err) { setStatus(message(err)); }
    finally { setBusy(false); }
  };
  return <form className="space-y-2 border-t py-3" onSubmit={save}>
    <label className="font-bold">{labels[feed.source]} RSS 주소
      <textarea className={field} rows={2} value={value} onChange={e => { setValue(e.target.value); setStatus(''); }} />
    </label>
    <p className="break-words text-sm">추천 검색식 <code>{searchTerms[feed.source]}</code></p>
    <p className="text-sm">마지막 수집 {feed.lastRun ? new Date(feed.lastRun).toLocaleString('ko-KR') + ' · 허용 게시글 ' + feed.count + '건 · 실패 피드 ' + feed.errors + '개' : '기록 없음'}</p>
    <button className={button} disabled={busy}>주소 저장</button> <span role="status">{status}</span>
  </form>;
}

function ReviewForm({ item, stories, submit, busy }: {
  item: Candidate; stories: Story[]; busy: boolean;
  submit: (item: Candidate, body: Record<string, unknown>) => void;
}) {
  const [kind, setKind] = useState('initial');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [postDate, setPostDate] = useState('');
  const [storyId, setStoryId] = useState('');
  return <form className="c-section-panel space-y-3" onSubmit={e => {
    e.preventDefault(); submit(item, { action: 'publish', kind, title, summary, postDate, storyId });
  }}>
    <p className="text-sm">{labels[item.source]} · 수집 {new Date(item.firstSeen).toLocaleDateString('ko-KR')}</p>
    <h3 className="font-bold"><a className="underline" href={item.url} target="_blank" rel="noopener noreferrer">{item.title} ↗</a></h3>
    <p>{item.snippet}</p>
    {item.unavailable && <p role="status">원문이 삭제되었거나 접근할 수 없습니다. 게시 중이라면 아래 목록에서 회수할 수 있습니다.</p>}
    {item.originalExcerpt && <details><summary>수집한 원문 본문</summary><p>{item.originalExcerpt}</p></details>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label>소식 유형<select className={field} value={kind} onChange={e => setKind(e.target.value)}>
        <option value="initial">최초 소식</option><option value="followup">후속 소식</option>
      </select></label>
      <label>원문 작성일<input className={field} type="date" required value={postDate} onChange={e => setPostDate(e.target.value)} /></label>
    </div>
    {item.storyId ? <p>게시하면 기존 사건 카드의 이 소식을 갱신합니다.</p> :
      <label>사건 카드<select className={field} value={storyId} onChange={e => setStoryId(e.target.value)}>
        <option value="">새 사건 카드</option>
        {stories.map(story => <option key={story.id} value={story.id}>{latestFirst(story.items)[0].title}</option>)}
      </select></label>}
    <label>공개 제목<input className={field} required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} /></label>
    <label>검토한 공개 요약<textarea className={field} required maxLength={500} value={summary} onChange={e => setSummary(e.target.value)} /></label>
    <div className="flex gap-3">
      <button className={button} disabled={busy}>승인하고 게시</button>
      <button className={button} type="button" disabled={busy} onClick={() => submit(item, { action: 'reject' })}>이번 후보 제외</button>
    </div>
  </form>;
}

export default function CommunityNewsAdmin() {
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [items, setItems] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const published = useCommunityStories();
  const reload = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [config, queue] = await Promise.all([apiClient.get(adminBase + '/feeds'), apiClient.get(adminBase + '/queue')]);
      setFeeds(config.data.feeds); setItems(queue.data.items);
    } catch (err) { setError(message(err)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  const review = async (id: string, body: Record<string, unknown>) => {
    setBusy(true); setStatus('');
    try {
      await apiClient.post(adminBase + '/' + id + '/review', body);
      setStatus(body.action === 'publish' ? '게시했습니다.' : body.action === 'withdraw' ? '게시를 회수했습니다.' : '후보에서 제외했습니다.');
      await Promise.all([reload(), published.load()]);
    } catch (err) { setStatus(message(err)); }
    finally { setBusy(false); }
  };
  const withdraw = (item: PublishedItem) => {
    if (window.confirm('이 소식을 공개 페이지에서 회수할까요?')) void review(item.id, { action: 'withdraw', publishedAt: item.publishedAt });
  };
  return <section className="space-y-4" aria-label="커뮤니티 소식 검토">
    <details className="c-section-panel"><summary className="cursor-pointer font-bold">Google 알리미 RSS 설정</summary>
      <p className="my-3 text-sm"><a href="https://www.google.com/alerts" target="_blank" rel="noreferrer" className="underline">Google 알리미</a>에서 수신 방법을 RSS 피드로 선택하고 주소를 한 줄에 하나씩 입력하세요. 수집 주기는 30분입니다.</p>
      {feeds.map(feed => <FeedForm key={feed.source} feed={feed} />)}
    </details>
    <div className="flex items-center justify-between"><h2 className="font-bold">검토 대기</h2>
      <button className={button} disabled={loading || busy} onClick={reload}>새로고침</button></div>
    {error && <p role="alert">{error}</p>}
    <p role="status">{status}</p>
    {loading && <p>검토 목록을 불러오는 중입니다.</p>}
    {!loading && !error && !items.length && <p>검토할 글이 없습니다.</p>}
    {items.map(item => <ReviewForm key={item.id + ':' + item.version} item={item} stories={published.stories} busy={busy || loading}
      submit={(row, body) => review(row.id, { ...body, version: row.version })} />)}
    <h2 className="font-bold">게시 중인 사건 카드</h2>
    <CommunityNewsList feed={published} onWithdraw={withdraw} busy={busy} />
  </section>;
}
