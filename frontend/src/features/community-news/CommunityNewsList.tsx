import React from 'react';
import { labels, latestFirst, PublishedItem, useCommunityStories } from './community-news';

export default function CommunityNewsList({ feed, onWithdraw, busy }: {
  feed: ReturnType<typeof useCommunityStories>; onWithdraw?: (item: PublishedItem) => void; busy?: boolean;
}) {
  return <section aria-label="게시된 커뮤니티 소식" className="space-y-4">
    {feed.stories.map(story => <article key={story.id} className="c-section-panel">
      {latestFirst(story.items).map((item, index) => <div key={item.id} className={index ? 'mt-4 border-t pt-3' : ''}>
        <div className="text-sm text-slate-600">{item.kind === 'initial' ? '최초 소식' : '후속 소식'} · {labels[item.source]} · 원문 <time>{item.postDate}</time></div>
        <h3 className="my-1 text-lg font-bold">{item.title}</h3>
        <p className="whitespace-pre-line">{item.summary}</p>
        <a className="text-sm underline" href={item.url} target="_blank" rel="noopener noreferrer">원문 보기</a>
        {onWithdraw && <button className="ml-4 text-sm underline" disabled={busy} onClick={() => onWithdraw(item)}>게시 회수</button>}
      </div>)}
    </article>)}
    {feed.loading && <p role="status">소식을 불러오는 중입니다.</p>}
    {feed.error && <p role="alert">{feed.error} <button onClick={() => feed.load(feed.cursor)}>다시 시도</button></p>}
    {!feed.loading && !feed.error && !feed.stories.length && <p>아직 검토를 마치고 게시한 소식이 없습니다.</p>}
    {feed.cursor && !feed.loading && !feed.error && <button className="underline" onClick={() => feed.load(feed.cursor)}>이전 소식 더 보기</button>}
  </section>;
}
export function PublicCommunityNews() {
  const feed = useCommunityStories();
  return <CommunityNewsList feed={feed} />;
}
