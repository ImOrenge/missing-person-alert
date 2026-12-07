import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { regions, regionalPath } from './regions';
import ParticipationGuide from './ParticipationGuide';
import { useDisplayFeed } from './useDisplayFeed';
import './board.css';

// Revalidate only one ordinary/spotlight cycle per poll on always-on screens.
const PAGE_SIZE = 5;
const speeds = [15, 20, 30];
const layouts = ['auto', 'landscape', 'portrait'];

function optionsFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const speed = Number(params.get('speed'));
  const orientation = params.get('orientation') || '';
  return {
    region: regions.find(r => r.slug === params.get('region'))?.slug || 'all',
    speed: speeds.includes(speed) ? speed : 20,
    orientation: layouts.includes(orientation) ? orientation : 'auto',
    feed: params.get('feed') === 'recent' ? 'recent' : 'mixed',
  };
}

type Options = ReturnType<typeof optionsFromUrl>;
function boardUrl(options: Options, play: boolean) {
  const query = new URLSearchParams({ ...options, speed: String(options.speed) });
  if (play) query.set('play', '1');
  return new URL('/display?' + query, window.location.origin).href;
}

function Settings() {
  const [options, setOptions] = useState(optionsFromUrl);
  const [message, setMessage] = useState('');
  const address = boardUrl(options, true);
  const change = (next: Partial<Options>) => {
    setOptions({ ...options, ...next });
    setMessage('');
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setMessage('재생 주소를 복사했습니다.');
    } catch {
      setMessage('아래 주소를 선택해 직접 복사해 주세요.');
    }
  };
  return <main className="ma-board-settings"><section>
    <a href={regionalPath('/participate', options.region)}>← 시민 참여</a>
    <h1>디지털 실종자 게시판</h1>
    <p>매장이나 기관의 모니터에서 공개 수색 정보를 순서대로 보여줍니다.</p>
    <ParticipationGuide kind="display" />
    <label>표시 지역<select value={options.region} onChange={e => change({ region: e.target.value })}>
      {regions.map(r => <option key={r.slug} value={r.slug}>{r.name}</option>)}
    </select></label>
    <label>화면 배치<select value={options.orientation} onChange={e => change({ orientation: e.target.value })}>
      <option value="auto">화면에 맞추기</option><option value="landscape">가로형</option><option value="portrait">세로형</option>
    </select></label>
    <label>전환 간격<select value={options.speed} onChange={e => change({ speed: Number(e.target.value) })}>
      {speeds.map(s => <option key={s} value={s}>{s}초</option>)}
    </select></label>
    <label><input type="checkbox" checked={options.feed === 'mixed'} onChange={e => change({ feed: e.target.checked ? 'mixed' : 'recent' })} /> 장기 실종자 재조명 포함</label>
    <div className="ma-board-actions"><a href={address}>게시판 재생</a><button onClick={copy}>재생 주소 복사</button></div>
    <p role="status">{message}</p>
    <input aria-label="재생 주소" readOnly value={address} onFocus={e => e.target.select()} />
    <p>모니터에서 이 주소를 즐겨찾기에 저장하세요. 재생 후 전체 화면을 선택할 수 있습니다. 공개 사진을 확인하려면 인터넷 연결이 필요합니다.</p>
  </section></main>;
}

function Player({ options }: { options: Options }) {
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [warning, setWarning] = useState('');
  const [failedPhoto, setFailedPhoto] = useState('');
  const page = Math.floor(position / PAGE_SIZE) + 1;
  // Playback controls never suspend the independent publication checks.
  const { items, total, status, checkedAt, state } = useDisplayFeed(
    `channel=board&region=${options.region}&feed=${options.feed}&page=${page}&size=${PAGE_SIZE}`
  );
  const count = total === 1 ? 2 : total;
  const interlude = total === 1 && position === 1;
  const item = status === 'ready' && !interlude ? items[position % PAGE_SIZE] : undefined;
  const move = useCallback((delta: number) => {
    if (count) setPosition(i => (i + delta + count) % count);
  }, [count]);

  useEffect(() => {
    if (status === 'ready' && position >= count && position > 0) setPosition(0);
  }, [position, count, status]);
  useEffect(() => {
    if (paused || status !== 'ready' || !count) return;
    const timer = window.setTimeout(() => move(1), options.speed * 1000);
    return () => window.clearTimeout(timer);
  }, [paused, position, options.speed, move, count, status]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowLeft') move(-1);
      if (event.key === 'ArrowRight') move(1);
      if (event.code === 'Space' && event.target === document.body) {
        event.preventDefault();
        setPaused(p => !p);
      }
    };
    const changed = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', changed);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      window.removeEventListener('keydown', key);
    };
  }, [move]);

  const toggleFullscreen = async () => {
    try {
      setWarning('');
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setWarning('브라우저의 전체 화면 기능을 사용해 주세요.');
    }
  };
  const detail = item && new URL(item.detailUrl, window.location.origin).href;
  const photoKey = item?.photoUrl ? item.photoUrl + checkedAt + position : '';
  const empty = status === 'error' ? '공개 정보를 다시 확인하고 있습니다.'
    : status === 'loading' ? '공개 정보를 확인하고 있습니다.'
    : state === 'paused' ? '게시판 운영이 일시 중지되었습니다.'
    : state === 'photos-disabled' ? '현재 외부 사진 게시가 중지되어 있습니다.'
    : interlude ? '관심을 가져 주셔서 감사합니다.'
    : '현재 이 지역에서 게시할 수 있는 사진이 없습니다.';
  return <main className={`ma-board ma-board-${options.orientation}`}>
    <header><b>MissingAlert</b><span>{regions.find(r => r.slug === options.region)?.name} 공개 수색</span></header>
    {item && detail ? <article key={item.id}>
      <div className="ma-board-photo">
        {item.photoUrl && failedPhoto !== photoKey
          ? <img key={photoKey} src={item.photoUrl} alt={item.name + ' 공개 사진'} referrerPolicy="no-referrer" onError={() => setFailedPhoto(photoKey)} />
          : '사진을 확인할 수 없습니다.'}
      </div>
      <section>
        <strong>{item.isLong ? '장기 실종자 재조명' : '이분을 찾습니다'}</strong>
        <h1>{item.name}</h1>
        {item.age != null && <p>실종 당시 {item.age}{/^\d+$/.test(String(item.age)) ? '세' : ''}</p>}
        <p>{item.missingDate} · {item.region}</p>
        <a className="ma-board-qr" href={detail} target="_blank" rel="noopener noreferrer">
          <QRCodeSVG value={detail} marginSize={4} level="M" title="이 사건의 상세 정보 QR 코드" />
          <span>QR로 확인하고 제보하기<br /><small>{detail.replace(/^https?:\/\//, '')}</small></span>
        </a>
      </section>
    </article> : <section className="ma-board-notice"><h1>{empty}</h1><a href={regionalPath('/spotlight', options.region)}>장기 실종자 보기</a></section>}
    <footer>
      <p>경찰청 안전Dream 공개정보 {status === 'ready' && checkedAt && <>· {new Date(checkedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} 확인</>}</p>
      <nav aria-label="게시판 조작">
        <button disabled={!count} onClick={() => move(-1)}>이전</button>
        <button onClick={() => setPaused(p => !p)}>{paused ? '재생' : '일시 정지'}</button>
        <button disabled={!count} onClick={() => move(1)}>다음</button>
        <button onClick={toggleFullscreen}>{fullscreen ? '전체 화면 종료' : '전체 화면'}</button>
        <a href={boardUrl(options, false)}>설정</a>
      </nav>
      {warning && <p role="status">{warning}</p>}
    </footer>
  </main>;
}

export default function BoardPage() {
  useEffect(() => {
    const old = document.title;
    document.title = '디지털 실종자 게시판 | MissingAlert';
    return () => { document.title = old; };
  }, []);
  return new URLSearchParams(window.location.search).get('play') === '1'
    ? <Player options={optionsFromUrl()} /> : <Settings />;
}
