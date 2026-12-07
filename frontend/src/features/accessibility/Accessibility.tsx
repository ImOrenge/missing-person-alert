import React, { useEffect, useLayoutEffect, useState } from 'react';
import './accessibility.css';

const key = 'ma.accessibility.v1';
const defaults = { large: false, contrast: false, still: false, simple: false };
type Options = typeof defaults;
const labels: Record<keyof Options, [string, string]> = {
  large: ['큰 글씨', '주요 본문과 버튼 글자를 키웁니다.'],
  contrast: ['높은 대비', '본문을 더 진하게 하고 링크와 키보드 초점을 강조합니다.'],
  still: ['움직임 줄이기', '화면 전환 효과와 부드러운 스크롤을 줄입니다.'],
  simple: ['간편 홈', '홈을 자주 쓰는 기능 중심의 큰 버튼으로 바꿉니다. 전체 현황도 열 수 있습니다.'],
};
function read(): Options {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '{}');
    return {
      large: raw.large === true,
      contrast: raw.contrast === true,
      still: raw.still === true,
      simple: raw.simple === true,
    };
  } catch {
    return defaults;
  }
}
export function useAccessibility() {
  const [options, setOptions] = useState(read);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const root = document.documentElement;
    for (const [name, enabled] of Object.entries(options)) root.classList.toggle('ma-' + name, enabled);
    return () => {
      Object.keys(defaults).forEach((name) => root.classList.remove('ma-' + name));
    };
  }, [options]);
  useEffect(() => {
    const update = (e: StorageEvent) => {
      if (!e.key || e.key === key) setOptions(read());
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  const change = (value: Options) => {
    setOptions(value);
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setError('');
    } catch {
      setError('브라우저 저장이 차단되어 현재 화면에만 적용됩니다.');
    }
  };
  return { options, change, error };
}
export function AccessibilityPage({ options, change, error }: ReturnType<typeof useAccessibility>) {
  return (
    <section className="ma-options">
      <fieldset>
        <legend className="text-xl font-bold">이 기기의 표시 설정</legend>
        {(Object.keys(labels) as (keyof Options)[]).map((name) => (
          <label key={name}>
            <input
              type="checkbox"
              checked={options[name]}
              onChange={(e) => change({ ...options, [name]: e.target.checked })}
            />
            <span>
              <strong>{labels[name][0]}</strong>
              <span className="block">{labels[name][1]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p role="status">{error || '변경하면 이 브라우저에 저장됩니다. 별도 화면인 디지털 실종자 게시판에는 적용되지 않습니다.'}</p>
      <p>
        공식 사건 찾기와 장기 실종자 카드에서 ‘읽어 주기’를 누르면 기기에 설치된 한국어 음성으로 공개 정보를 들을
        수 있습니다.
      </p>
      <ReadAloud
        text="실종자 안전정보입니다. 기억나는 옷차림과 특징으로 공개 사건을 찾을 수 있습니다."
        label="음성 시험"
      />
      <button className="min-h-[44px] border px-4" onClick={() => change(defaults)}>
        기본 설정으로 복원
      </button>
      <a className="p-3 font-bold underline" href="/">
        홈으로
      </a>
    </section>
  );
}
export function SimpleHome() {
  const links = [
    ['/search', '실종자 찾기'],
    ['/reports/new', '목격 정보 제보'],
    ['/map', '지도 보기'],
    ['/alerts', '관심 사건과 알림'],
    ['/reports', '내 제보'],
    ['/spotlight', '장기 실종자'],
    ['/participate', '전단지와 시민 참여'],
    ['/shares', '공유 내역'],
    ['/?full=1', '전체 현황과 지역 소식'],
    ['/accessibility', '화면·음성 설정'],
  ];
  return (
    <nav className="ma-simple-links" aria-label="간편 홈">
      {links.map(([url, label]) => (
        <a key={url} href={url}>
          {label}
        </a>
      ))}
    </nav>
  );
}

let speaking: SpeechSynthesisUtterance | undefined;
export function ReadAloud({ text, label = '읽어 주기' }: { text: string; label?: string }) {
  const [active, setActive] = useState(false);
  const [notice, setNotice] = useState('');
  const own = React.useRef<SpeechSynthesisUtterance>();
  useEffect(() => {
    window.speechSynthesis?.getVoices?.();
    const stop = () => {
      if (own.current && speaking === own.current) {
        speaking = undefined;
        window.speechSynthesis.cancel();
      }
      own.current = undefined;
      setActive(false);
    };
    window.addEventListener('ma-stop-reading', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      stop();
      window.removeEventListener('ma-stop-reading', stop);
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [text]);
  const play = () => {
    window.dispatchEvent(new Event('ma-stop-reading'));
    setNotice('');
    if (active) return;
    try {
      const synth = window.speechSynthesis;
      const voice = synth?.getVoices().find((v) => v.localService && /^ko([-_]|$)/i.test(v.lang));
      if (!voice) {
        setNotice('기기의 한국어 음성을 사용할 수 없습니다. 음성 설치 후 다시 시도해 주세요.');
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.95;
      const finish = () => {
        if (own.current === utterance) {
          own.current = undefined;
          speaking = undefined;
          setActive(false);
        }
      };
      utterance.onend = finish;
      utterance.onerror = () => {
        if (own.current === utterance) setNotice('음성을 재생하지 못했습니다.');
        finish();
      };
      own.current = speaking = utterance;
      setActive(true);
      synth.speak(utterance);
    } catch {
      setActive(false);
      setNotice('이 브라우저에서 음성을 사용할 수 없습니다.');
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="min-h-[44px] px-3 font-bold text-blue-900 underline"
        aria-pressed={active}
        onClick={play}
      >
        {active ? '읽기 중지' : label}
      </button>
      {notice && <span role="status">{notice}</span>}
    </span>
  );
}
