import React, { useEffect, useRef, useState } from 'react';
import { Bell, ChevronRight, MapPin, UserCircle } from 'lucide-react';
import { regions } from '../display/regions';
import type { OfficialCase } from '../../services/officialCaseSearch';
import { caseThumbnail } from '../../utils/casePhoto';
import '../../styles/features/home-region.css';

const storageKey = 'missingalert.home.region.v1';
const provinces = regions.filter(r => r.slug !== 'all');
const empty = { region: '', district: '' };
type Choice = typeof empty;
type Preview = { districts: string[]; items: OfficialCase[]; total: number; order?: 'firstIngested' | 'missingDate' };

function readChoice(): Choice {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (provinces.some(r => r.slug === value?.region) && typeof value.district === 'string' &&
      /^(?:[가-힣]{1,10}[시군구](?: [가-힣]{1,10}구)?)?$/.test(value.district)) {
      return { region: value.region, district: value.district };
    }
  } catch { /* Private browsing can disable device storage. */ }
  return empty;
}

function useRegionPreview({ region, district }: Choice) {
  const key = region + '/' + district;
  const [response, setResponse] = useState<{key: string; data: Preview | null}>();
  const [revision, setRevision] = useState(0);
  const retry = () => { setResponse(undefined); setRevision(n => n + 1); };

  useEffect(() => {
    if (!region) { setResponse(undefined); return; }
    let pending: AbortController | undefined;
    const load = async () => {
      pending?.abort();
      pending = new AbortController();
      const {signal} = pending;
      try {
        const result = await fetch((process.env.REACT_APP_API_URL || '') + '/api/home/region', {
          method: 'POST', signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
          headers: {'Content-Type': 'application/json'}, body: JSON.stringify({region, district}),
        });
        if (!result.ok) throw new Error();
        const data = await result.json();
        if (!data.success || !Array.isArray(data.districts) || !Array.isArray(data.items) ||
          !Number.isInteger(data.total)) throw new Error();
        if (!signal.aborted) setResponse({key, data});
      } catch {
        if (!signal.aborted) setResponse({key, data: null});
      }
    };
    const resume = () => {
      if (!document.hidden) { setResponse(undefined); void load(); }
    };
    void load();
    const refresh = window.setInterval(() => { if (!document.hidden) void load(); }, 60_000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearInterval(refresh);
      pending?.abort();
      document.removeEventListener('visibilitychange', resume);
    };
  }, [region, district, key, revision]);

  return {data: response?.key === key ? response.data : undefined, retry};
}

function Portrait({source}: {source: string | null}) {
  const [failed, setFailed] = useState(false);
  return <span className="home-interest__portrait">
    {source && !failed
      ? <img {...caseThumbnail(source, '(max-width: 520px) 28vw, 150px')} alt="" width={160} height={160}
          decoding="async" onError={() => setFailed(true)} />
      : <UserCircle size={32} aria-label="사진 없음" role="img" />}
  </span>;
}

export default function HomeRegion({onAppearance}: {onAppearance: () => void}) {
  const [saved, setSaved] = useState(readChoice);
  const [draft, setDraft] = useState<Choice | null>(null);
  const [warning, setWarning] = useState('');
  const toggle = useRef<HTMLButtonElement>(null);
  const choice = draft ?? saved;
  const {region, district} = choice;
  const {data, retry} = useRegionPreview(choice);
  const province = provinces.find(r => r.slug === region)?.name;
  const label = [province, district].filter(Boolean).join(' ');
  const districts = data?.districts ?? [];

  function save(next: Choice) {
    try {
      if (next.region) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
      setWarning('');
    } catch {
      setWarning('브라우저 저장소에 변경 사항을 반영하지 못했습니다. 이번 화면에만 적용됩니다.');
    }
    setSaved(next);
    setDraft(null);
    toggle.current?.focus();
  }

  return <div className="home-interest">
    <div className="home-interest__tools">
      <button type="button" onClick={onAppearance}>실종일·옷차림 검색</button>
      <button type="button" ref={toggle} aria-expanded={!!draft} aria-controls="home-interest-editor"
        onClick={() => setDraft(draft ? null : saved)}>
        <MapPin size={16} aria-hidden="true" />내 관심 지역 {draft ? '닫기' : saved.region ? '변경' : '선택'}
      </button>
    </div>
    {warning && <p role="status">{warning}</p>}
    <div id="home-interest-editor" hidden={!draft}>
      {draft && <form onSubmit={event => {event.preventDefault(); if (region) save(choice);}}>
        <p>위치 권한 없이 선택한 지역만 이 브라우저에 저장합니다.</p>
        <div className="home-interest__fields">
          <label>시·도
            <select required className="c-input" value={region} onChange={e => setDraft({region: e.target.value, district: ''})}>
              <option value="">선택하세요</option>
              {provinces.map(r => <option key={r.slug} value={r.slug}>{r.name}</option>)}
            </select>
          </label>
          <label>시·군·구
            <select className="c-input" value={district} disabled={!region || !data || (!district && !districts.length)}
              onChange={e => setDraft({region, district: e.target.value})}>
              <option value="">전체</option>
              {district && !districts.includes(district) && <option value={district}>{district}</option>}
              {districts.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
        </div>
        <p>시·군·구는 공개 사건에 지역이 표시된 곳만 선택할 수 있습니다. 알림은 별도로 설정해 주세요.</p>
        <div className="home-interest__actions">
          <button className="c-button" type="submit" disabled={!region}>관심 지역 저장</button>
          {saved.region && <button type="button" onClick={() => save(empty)}>저장 해제</button>}
          <button type="button" onClick={() => {setDraft(null); toggle.current?.focus();}}>취소</button>
        </div>
      </form>}
    </div>
    {region && <section className="home-interest__preview" aria-labelledby="home-interest-heading">
      <h2 id="home-interest-heading">{label} 공개 수색</h2>
      {data === undefined ? <p role="status">지역 정보를 확인하고 있습니다.</p>
        : data === null ? <div role="alert">지역 정보를 불러오지 못했습니다. <button type="button" onClick={retry}>다시 시도</button></div>
        : data.items.length === 0 ? <p role="status">현재 이 지역에 표시할 공개 사건이 없습니다.</p>
        : <>
          <p role="status">총 {data.total.toLocaleString('ko-KR')}건 · {data.order === 'firstIngested'
            ? '서비스에 처음 등록된 날짜가 최근인 순' : '실종일이 최근인 순'} · 최대 3건</p>
          <ul>{data.items.slice(0, 3).map(item => <li key={item.id}>
            <a href={item.href}>
              <Portrait key={item.photoUrl} source={item.photoUrl} />
              <strong>{item.name}</strong>
              {item.region !== label && <span>{item.region}</span>}
              <span>{item.missingDate ? <>실종일<br /><time dateTime={item.missingDate}>{item.missingDate}</time></> : '실종일 미상'}</span>
            </a>
          </li>)}</ul>
        </>}
      <div className="home-interest__actions">
        <a href={'/search?tab=cases&sort=date&region=' + encodeURIComponent(label)}>지역 전체 보기 <ChevronRight size={16} aria-hidden="true" /></a>
        <a href={'/alerts?region=' + region}><Bell size={16} aria-hidden="true" />{province} 알림 설정</a>
      </div>
    </section>}
  </div>;
}
