import React, { useRef, useState } from 'react';
import { ArrowRight, Copy } from 'lucide-react';
import { regions, regionFromUrl, regionalPath } from './regions';
import ParticipationGuide from './ParticipationGuide';

const action = 'rounded-lg inline-flex min-h-[44px] items-center justify-center gap-2 bg-[var(--portal-navy-800)] px-4 py-2 font-bold text-white';
const select = 'h-11 w-full border border-slate-300 bg-white px-3 text-base font-normal';
const panel = 'rounded-xl min-w-0 border border-slate-200 bg-white p-5 sm:p-6';

function WidgetBuilder() {
  const [region, setRegion] = useState(regionFromUrl);
  const [feed, setFeed] = useState('mixed');
  const [theme, setTheme] = useState('light');
  const [narrow, setNarrow] = useState(false);
  const [notice, setNotice] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const title = (regions.find(r => r.slug === region)?.name || '전국') + ' 공개 수색 정보';
  const path = '/embed/region/' + region + '?' + new URLSearchParams({ feed, theme });
  const url = new URL(path, process.env.REACT_APP_PUBLIC_SITE_ORIGIN || window.location.origin).href;
  const code = '<iframe title="' + title + '" src="' + url.replace(/&/g, '&amp;') +
    '" width="100%" height="440" loading="lazy" referrerpolicy="no-referrer" style="border:0"></iframe>';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setNotice('설치 코드를 복사했습니다.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice('선택한 코드를 직접 복사해 주세요.');
    }
  };

  return <div className="space-y-5">
    <a className="font-bold text-blue-800 underline" href={regionalPath('/participate', region)}>시민 참여로 돌아가기</a>
    <ParticipationGuide kind="widget" />
    <div className="grid gap-5 lg:grid-cols-2">
      <section className={panel} aria-label="위젯 설정">
        <h2 className="text-lg font-bold">표시할 정보</h2>
        <div className="mt-4 grid gap-4 text-sm font-bold">
          <label>지역<select className={select} value={region} onChange={e => { setRegion(e.target.value); setNotice(''); }}>
            {regions.map(r => <option key={r.slug} value={r.slug}>{r.name}</option>)}
          </select></label>
          <label>표시 대상<select className={select} value={feed} onChange={e => { setFeed(e.target.value); setNotice(''); }}>
            <option value="mixed">최근 사건과 장기 실종자 함께</option>
            <option value="recent">최근 사건</option><option value="long">장기 실종자</option>
          </select></label>
          <label>배경<select className={select} value={theme} onChange={e => { setTheme(e.target.value); setNotice(''); }}>
            <option value="light">밝게</option><option value="dark">어둡게</option>
          </select></label>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">이름과 실종일, 지역을 최대 3건까지 표시합니다. 목록에서 사건을 선택하면 최신 공개 상태를 확인할 수 있습니다.</p>
      </section>
      <section className={panel} aria-label="실제 위젯 미리보기">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">미리보기</h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={narrow} onChange={e => setNarrow(e.target.checked)} />모바일 너비로 보기</label>
        </div>
        <iframe key={path} title={title + ' 미리보기'} src={path} referrerPolicy="no-referrer" height="440"
          className="mx-auto w-full border border-slate-200" style={{ maxWidth: narrow ? 320 : undefined }} />
      </section>
    </div>
    <section className={panel}>
      <h2 className="text-lg font-bold"><label htmlFor="widget-code">홈페이지 설치 코드</label></h2>
      <p className="my-3 text-sm leading-6">아래 코드를 사이트의 HTML 편집기에 붙여 넣으세요. 목록이 잘리면 height 값을 늘려 주세요.</p>
      <textarea id="widget-code" ref={field} readOnly rows={4} value={code} className="w-full border border-slate-300 bg-slate-50 p-3 font-mono text-sm" />
      <div className="mt-3 flex flex-wrap items-center gap-3"><button className={action} onClick={copy}><Copy size={17} />설치 코드 복사</button><span role="status">{notice}</span></div>
      <p className="mt-4 break-all text-sm text-slate-600">iframe을 허용하지 않는 사이트에는 이 링크를 넣어 주세요. <a href={url} className="text-blue-800 underline">{url}</a></p>
    </section>
  </div>;
}

const participationCards = [
  {
    image: 'flyer', title: 'QR 전단지', href: '/flyer', label: '전단지 만들기',
    description: '공개 사건을 선택해 QR 전단지를 A4로 인쇄하거나 온라인 게시용 이미지로 저장하세요.',
  },
  {
    image: 'shares', title: '공유 내역', href: '/shares', label: '공유 내역 확인',
    description: '이 기기에서 공유한 사건의 공개 상태를 확인하세요. 공개가 끝났다면 게시한 곳에서 직접 글을 내려 주세요.',
  },
  {
    image: 'display', title: '디지털 실종자 게시판', href: '/display', label: '게시판 설정하기',
    description: '지역과 전환 시간을 정한 뒤 로비나 매장의 TV 브라우저에서 재생 주소를 여세요. 공개 사진이 한 명씩 표시됩니다.',
  },
  {
    image: 'widget', title: '홈페이지 위젯', href: '/participate/widget', label: '위젯 만들기',
    description: '지역과 배경을 선택하고 설치 코드를 홈페이지에 붙여 넣으세요. 공개 사건 목록이 자동으로 갱신됩니다.',
  },
];

function LocalNotice({region}: {region: string}) {
  const name = regions.find(r => r.slug === region)?.name || '전국';
  const path = regionalPath('/missing/long-term', region);
  // Build the public link from the validated province. Never forward the current URL,
  // a case identifier, tracking parameters, or a snapshot of a person's details.
  const url = 'https://missingalert.kr' + path;
  const text = [
    name + ' 장기 실종자 찾기에 함께해 주세요.',
    '아래 명단에서 현재 공개 중인 수색 정보를 확인해 주세요.',
    url,
    '사진이나 개인정보를 다시 올리지 말고 명단 주소를 공유해 주세요. 목격 정보는 경찰에 알려 주세요.',
  ].join('\n');
  const field = useRef<HTMLTextAreaElement>(null);
  const [notice, setNotice] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice('안내문을 복사했습니다. 게시할 곳에 붙여 넣으세요.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice('자동 복사를 사용할 수 없습니다. 선택된 안내문을 직접 복사해 주세요.');
    }
  };
  return <>
    <nav aria-label="선택 지역의 수색 정보" className="flex flex-wrap gap-x-5 text-sm font-bold text-blue-800 underline">
      <a className="inline-flex min-h-[44px] items-center" href={path}>{name} 장기 실종자 명단</a>
      <a className="inline-flex min-h-[44px] items-center" href={regionalPath('/spotlight', region)}>돌아가며 소개하는 사건</a>
      <a className="inline-flex min-h-[44px] items-center" href={regionalPath('/alerts', region)}>지역 알림 설정</a>
    </nav>
    <h3 className="mt-3 font-bold"><label htmlFor="local-notice">소식지·단체 대화방에 올릴 안내문</label></h3>
    <textarea id="local-notice" readOnly rows={5} ref={field} value={text}
      className="mt-2 w-full rounded border border-slate-300 bg-slate-50 p-3 text-sm leading-6" />
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button type="button" className={action} onClick={copy}><Copy size={17} aria-hidden="true" />안내문 복사</button>
      <span role="status" className="text-sm">{notice}</span>
    </div>
  </>;
}

export default function ParticipationPage({ widget }: { widget: boolean }) {
  const [region, setRegion] = useState(regionFromUrl);
  if (widget) return <WidgetBuilder />;
  return <div className="space-y-5">
    <section className={panel} aria-labelledby="participation-local">
      <h2 id="participation-local" className="text-xl font-bold">우리 지역 장기 실종자 알리기</h2>
      <p className="mt-2 text-sm leading-6 text-slate-700">지역을 고르면 명단 주소와 안내문이 바뀝니다. 학교·도서관·상점에서는 아래의 전단지, 게시판, 위젯에도 같은 지역을 적용할 수 있습니다.</p>
      <label className="mt-4 block max-w-sm text-sm font-bold">알릴 지역
        <select className={select + ' mt-1'} value={region} onChange={e => {
          const next = e.target.value;
          setRegion(next);
          window.history.replaceState(window.history.state, '', regionalPath('/participate', next));
        }}>
          {regions.map(r => <option key={r.slug} value={r.slug}>{r.name}</option>)}
        </select>
      </label>
      <LocalNotice key={region} region={region} />
    </section>
    <div className="grid gap-5 md:grid-cols-2">
      {participationCards.map(({ image, title, description, href, label }) => (
        <section key={href} className="flex min-w-0 flex-col overflow-hidden rounded-xl shadow-sm border border-slate-200 bg-white">
          <img src={`/images/participation/${image}.webp`} width={1200} height={500}
            className="h-auto w-full" alt="" />
          <div className="flex flex-1 flex-col items-start p-5 sm:p-6">
            <h2 className="text-xl font-bold">{title}</h2>
            <p className="mb-4 mt-2 leading-6 text-slate-600">{description}</p>
            <a className={action + ' mt-auto'} href={image === 'shares' ? href : regionalPath(href, region)}>{label} <ArrowRight size={17} aria-hidden="true" /></a>
          </div>
        </section>
      ))}
    </div>
    <aside className="border-l-4 border-blue-800 bg-blue-50 p-5 text-sm leading-6 text-slate-800">
      <h2 className="font-bold">공개가 끝나면 정보가 내려가도록 도와주세요</h2>
      <p>화면을 캡처해 게시하면 공개가 끝나도 사진이 남습니다. 인터넷에 연결된 화면에서 게시판이나 위젯 주소를 그대로 사용해 주세요.</p>
      <p className="mt-2">인쇄물이나 개별 사건을 게시했다면 담당자와 게시 장소를 기록하세요. 게시 중에도 원문을 확인하고 공개가 끝났거나 확인할 수 없으면 게시물을 내려 주세요. 다른 곳에 전달했다면 그곳에도 알려 주세요.</p>
      <a href="/about/transparency" className="mt-3 inline-flex min-h-[44px] items-center font-bold text-blue-800 underline">공개 정보와 운영 기준 확인</a>
    </aside>
  </div>;
}
