import {regionFromUrl} from '../display/regions';
import React, { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Download, Printer } from 'lucide-react';
import OfficialCaseFinder from '../search/OfficialCaseFinder';
import ParticipationGuide from '../display/ParticipationGuide';
import { recordShare } from '../../services/shareHistory';
import { check, draw, loadPhoto, pathFor, Publication, retry, reviewDay, unavailable } from './flyer';
import './flyer.css';

const button = 'ma-flyer-action';
type Format = 'print' | 'png';
function clearSheet() {
  document.querySelector('body > .ma-flyer-sheet')?.remove();
  document.querySelector('head > style[data-flyer-print]')?.remove();
}
function printSheet(canvas: HTMLCanvasElement) {
  clearSheet();
  const sheet = document.createElement('canvas');
  sheet.width = canvas.width;
  sheet.height = canvas.height;
  const context = sheet.getContext('2d');
  if (!context) throw Error(retry);
  context.drawImage(canvas, 0, 0);
  sheet.className = 'ma-flyer-sheet';
  const page = document.createElement('style');
  page.dataset.flyerPrint = 'true';
  page.textContent = '@page {size:A4 portrait;margin:0}';
  document.head.appendChild(page);
  document.body.appendChild(sheet);
  // Some mobile browsers return from print() before taking the print snapshot.
  window.print();
}

function download(canvas: HTMLCanvasElement, day: string) {
  const link = document.createElement('a');
  link.download = 'MissingAlert-' + day + '.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function Preview({ id, onReturn }: { id: string; onReturn?: () => void }) {
  const code = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Publication | null>(null);
  const [message, setMessage] = useState('최신 공개 상태를 확인하고 있습니다.');
  const [busy, setBusy] = useState(false);
  const [format, setFormat] = useState<Format>('print');
  const run = useRef<(action?: Format) => void>(() => {});
  const href = new URL(pathFor(id) + '?channel=flyer', window.location.origin).href;
  useEffect(() => {
    const holder = preview.current!;
    let request: AbortController | undefined, expiry: number | undefined, timer: number | undefined;
    let presented: Publication | null = null;
    const clear = (notice: string) => {
      clearSheet();
      window.clearTimeout(expiry);
      holder.replaceChildren();
      presented = null;
      setData(null);
      setBusy(false);
      setMessage(notice);
    };
    const stop = () => {
      clearSheet();
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      request?.abort();
      request = undefined;
      holder.replaceChildren();
    };
    const load = async (action?: Format) => {
      if (document.hidden) return;
      clearSheet();
      window.clearTimeout(timer);
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const { signal } = controller;
      const current = () => request === controller && !signal.aborted && !document.hidden;
      const timeout = window.setTimeout(() => {
        if (request === controller) {
          controller.abort();
          clear(retry);
        }
      }, 20000);
      if (action) {
        setBusy(true);
        setMessage('게시 가능 여부를 다시 확인하고 있습니다.');
      }
      try {
        const next = await check(id, signal);
        if (!current()) return;
        const photo = await loadPhoto(next.item.photoUrl, signal);
        const qr = code.current?.querySelector('canvas');
        if (!current()) return;
        if (!qr || !qr.width || next.until <= Date.now()) throw Error(retry);
        const canvas = draw(next, photo, qr, format);
        const same =
          presented && presented.day === next.day && JSON.stringify(presented.item) === JSON.stringify(next.item);
        if (action && same) {
          // Recheck after photo loading and rendering, before releasing the static copy.
          const final = await check(id, signal);
          if (!current()) return;
          if (
            final.day !== next.day ||
            JSON.stringify(final.item) !== JSON.stringify(next.item) ||
            next.until <= Date.now()
          )
            throw Error(retry);
          if (action === 'print') printSheet(canvas);
          else download(canvas, next.day);
          recordShare(id, action, Boolean(photo));
          if (!current()) return;
          setMessage(
            action === 'print'
              ? '인쇄 창을 열었습니다. 인쇄 또는 PDF 저장 여부를 확인해 주세요.'
              : 'PNG 다운로드를 요청했습니다. 저장된 파일을 확인해 주세요.',
          );
        } else if (action) {
          setMessage('공개 정보가 바뀌었습니다. 새 미리보기를 확인하고 다시 선택해 주세요.');
        } else if (!same) setMessage('');
        if (next.until <= Date.now()) throw Error(retry);
        holder.replaceChildren(canvas);
        presented = next;
        setData(next);
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => clear(retry), next.until - Date.now());
      } catch (error) {
        if (current()) clear(error instanceof Error && error.message === unavailable ? unavailable : retry);
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) {
          setBusy(false);
          timer = window.setTimeout(() => void load(), 60000);
        }
      }
    };
    run.current = load;
    const hide = () => {
      stop();
      clear('최신 공개 상태를 다시 확인합니다.');
    };
    const resume = () => {
      hide();
      void load();
    };
    const offline = () => {
      stop();
      clear(retry);
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) resume();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    window.addEventListener('offline', offline);
    window.addEventListener('online', resume);
    window.addEventListener('afterprint', clearSheet);
    resume();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', resume);
      window.removeEventListener('afterprint', clearSheet);
    };
  }, [id, format]);
  const describe = data
    ? [
        data.item.name,
        data.item.age && '실종 당시 ' + data.item.age + '세',
        data.item.missingDate + ' 실종',
        data.item.region,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  return (
    <div className="ma-flyer">
      <div className="ma-flyer-controls">
        <a href="/flyer" className="font-bold underline" onClick={event => {
          if (!onReturn || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onReturn();
        }}>
          다른 사건 선택
        </a>
        <h2>QR 전단지 만들기</h2>
        <ParticipationGuide kind="flyer" />
        <a className="font-bold underline" href="/shares">이 기기의 제작 기록과 공개 종료 확인</a>
        <p>
          인쇄용 A4 또는 소셜 미디어용 세로 이미지를 선택하세요. QR은 이 사건의 최신 공개 정보와 제보 화면으로
          연결됩니다.
        </p>
        <div role="group" aria-label="전단지 형식" className="ma-flyer-buttons">
          <button
            type="button"
            className={button}
            aria-pressed={format === 'print'}
            disabled={busy}
            onClick={() => setFormat('print')}
          >
            A4 인쇄용
          </button>
          <button
            type="button"
            className={button}
            aria-pressed={format === 'png'}
            disabled={busy}
            onClick={() => setFormat('png')}
          >
            SNS 이미지
          </button>
        </div>
        {data && (
          <>
            <p className="font-bold">{describe}</p>
            {!data.item.photoUrl && (
              <p role="status">
                {data.item.photoDisabled
                  ? '전단지 사진 게시가 꺼져 있어 글과 QR 코드만 표시됩니다.'
                  : '이 사건에는 전단지에 게시할 수 있는 사진이 없어 글과 QR 코드만 표시됩니다.'}
              </p>
            )}
            <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
              QR 연결 화면 확인 (새 창)
            </a>
            <p>
              권장 게시 기한은 {reviewDay(data.day)}입니다. 인쇄물과 저장된 이미지는 자동으로 변경되지 않습니다.
              공개가 종료되면 즉시 회수·삭제해 주세요.
            </p>
          </>
        )}
        <p>
          인쇄·저장 요청은 기본적으로 이 브라우저에 기록됩니다.{' '}
          <a className="underline" href="/shares">공유 기록 확인 또는 끄기</a>
        </p>
        {format === 'print' && (
          <p>
            아래 버튼으로 인쇄 창을 열어 A4 세로와 여백 없음, 머리글·바닥글 끄기를 선택하세요. PDF는 인쇄 대상에서
            ‘PDF로 저장’을 선택하세요.
          </p>
        )}
        <button
          type="button"
          className={button + ' ma-flyer-export'}
          disabled={!data || busy}
          onClick={() => run.current(format)}
        >
          {format === 'print' ? (
            <>
              <Printer size={20} aria-hidden="true" />
              인쇄 또는 PDF 저장
            </>
          ) : (
            <>
              <Download size={20} aria-hidden="true" />
              PNG 저장 (1080 × 1350)
            </>
          )}
        </button>
        <p role="status">{message}</p>
        {!data && (
          <button type="button" className={button} onClick={() => run.current()}>
            다시 확인
          </button>
        )}
      </div>
      <div ref={code} hidden aria-hidden="true">
        <QRCodeCanvas value={href} size={600} level="M" marginSize={4} />
      </div>
      <div
        ref={preview}
        className="ma-flyer-preview"
        role="img"
        aria-label={describe ? '전단지 미리보기 · ' + describe : '전단지 준비 중'}
      />
    </div>
  );
}

const currentCase = () => new URLSearchParams(window.location.search).get('personId');

export default function FlyerPage() {
  const [id, setId] = useState(currentCase);
  const openedHere = useRef(false);
  useEffect(() => {
    const sync = () => setId(currentCase());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  useEffect(() => {
    if (!id || !openedHere.current) return;
    const main = document.getElementById('portal-main');
    main?.focus({preventScroll: true});
    if (main) main.scrollTop = 0;
  }, [id]);
  const openPreview = (personId: string) => {
    openedHere.current = true;
    window.history.pushState({flyerPreview: true}, '', '/flyer?personId=' + encodeURIComponent(personId));
    setId(personId);
  };
  return (
    <>
    {id && <Preview key={id} id={id} onReturn={openedHere.current && window.history.state?.flyerPreview
      ? () => window.history.back() : undefined} />}
    <section hidden={!!id} className="space-y-4">
      <h2 className="text-xl font-bold">전단지를 만들 사건을 선택하세요</h2>
      <ParticipationGuide kind="flyer" />
      <p>
        선택 후 외부 게시 가능 여부를 확인합니다. 게시 설정에 따라 사진이 제외되거나 제작이 제한될 수 있습니다.
      </p>
      <OfficialCaseFinder initialRegion={regionFromUrl()} active={!id} onSelect={openPreview} />
    </section>
    </>
  );
}
