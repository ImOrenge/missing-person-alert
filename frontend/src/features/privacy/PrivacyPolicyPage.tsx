import React from 'react';
import { ExternalLink, FileCheck2, Mail, ShieldCheck } from 'lucide-react';
import { PRIVACY_POLICY } from '../../components/LoginModal';

const preference = 'missingalert.disableVitals';

function PerformancePreference() {
  const [disabled, setDisabled] = React.useState(() => {
    try { return localStorage.getItem(preference) === '1'; } catch { return true; }
  });
  const [message, setMessage] = React.useState('');
  return <section className="mx-5 border-b border-slate-200 py-5 sm:mx-7">
    <h2 className="font-bold">익명 화면 성능 통계</h2>
    <label className="flex min-h-[44px] items-center gap-2">
      <input type="checkbox" checked={disabled} onChange={event => {
        const next = event.target.checked;
        try {
          if (next) localStorage.setItem(preference, '1');
          else localStorage.removeItem(preference);
          setDisabled(next);
          setMessage('설정을 저장했습니다.');
        } catch { setMessage('브라우저 저장 설정을 확인해 주세요.'); }
      }} />
      이 브라우저에서 화면 성능 측정 거부
    </label>
    <p className="text-sm text-slate-600">거부하면 이후 성능 등급을 전송하지 않습니다. 거부를 해제하면 다음 공개 페이지를 열 때부터 적용됩니다. 브라우저의 추적 거부 설정이 우선합니다.</p>
    <p role="status" className="text-sm">{message}</p>
  </section>;
}

export default function PrivacyPolicyPage() {
  return (
    <div className="c-reading-layout">
    <nav className="c-reading-nav" aria-label="개인정보 처리방침 목차"><strong>내용 바로가기</strong><a href="#privacy-policy-title">처리방침 안내</a><a href="#privacy-principles">정보 보호 원칙</a><a href="#privacy-full-text">정책 전문</a><a href="#privacy-contact">권리 요청·문의</a></nav>
    <article className="f-document-page mx-auto max-w-4xl overflow-hidden rounded-none border border-slate-200 bg-white " aria-labelledby="privacy-policy-title">
      <header className="border-b border-slate-200 bg-slate-50 p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-none bg-[var(--portal-navy-950)] text-white"><ShieldCheck size={21} /></span>
          <div>

            <h2 id="privacy-policy-title" className="mt-1 text-2xl font-bold text-slate-950">개인정보 처리방침</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">회원가입 없이 언제든지 확인할 수 있으며, 제보·알림에서 처리되는 정보와 이용자의 권리를 설명합니다.</p>
          </div>
        </div>
        <div id="privacy-principles" className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="flex items-start gap-2 rounded-none border border-emerald-100 bg-emerald-50 p-4 text-sm leading-5 text-emerald-900"><FileCheck2 className="mt-0.5 flex-none" size={16} /><span><strong className="block">검토 전 비공개·승인 후 공개</strong>승인 전에는 비공개이며, 승인 후에는 제보 본문과 주소 문구가 전체 공개될 수 있습니다. 연락처와 정확 좌표는 공개하지 않습니다.</span></div>
          <div className="flex items-start gap-2 rounded-none border border-blue-100 bg-blue-50 p-4 text-sm leading-5 text-blue-900"><ShieldCheck className="mt-0.5 flex-none" size={16} /><span><strong className="block">권리 요청 창구</strong>열람·정정·삭제·처리정지와 동의 철회를 요청할 수 있습니다.</span></div>
        </div>
      </header>
      <a href="/about/transparency" className="mx-5 inline-flex min-h-11 items-center font-bold text-[var(--portal-navy-800)] underline sm:mx-7">공개 정보 정정·게시 중단 요청 방법</a>
      <PerformancePreference />
      <div id="privacy-full-text" className="whitespace-pre-wrap px-5 py-6 text-sm leading-7 text-slate-700 sm:px-7">{PRIVACY_POLICY.trim()}</div>
      <footer id="privacy-contact" className="border-t border-slate-200 bg-slate-50 p-5 sm:px-7">
        <a href="mailto:jmgi1024@gmail.com" className="inline-flex items-center gap-2 text-sm font-bold text-[var(--portal-navy-800)]"><Mail size={16} />개인정보 문의 이메일 <ExternalLink size={14} /></a>
        <p className="mt-2 text-sm leading-5 text-slate-500">기술·운영 문의에 대한 답변은 법률 의견을 대신하지 않습니다.</p>
      </footer>
    </article>
    </div>
  );
}
