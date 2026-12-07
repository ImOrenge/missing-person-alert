import React from 'react';
import { ArrowRight, MessageCircle, ShieldCheck } from 'lucide-react';

interface CommentsPanelProps {
  missingPersonId: string;
}

const CommentsPanel: React.FC<CommentsPanelProps> = ({ missingPersonId }) => (
  <section className="mt-4 rounded-none border border-slate-200 bg-slate-50 p-4" aria-labelledby={`case-collaboration-${missingPersonId}`}>
    <div className="flex items-start gap-3">
      <span className="rounded-sm bg-blue-100 p-2 text-[var(--portal-navy-800)]"><MessageCircle size={18} /></span>
      <div>
        <h3 id={`case-collaboration-${missingPersonId}`} className="font-bold text-slate-900">사건별 안전 소통</h3>
        <p className="mt-1 text-sm leading-5 text-slate-600">문의와 응원은 공개 소통에서, 사진·위치·연락처가 포함된 목격 정보는 비공개 제보에서 받습니다.</p>
      </div>
    </div>
    <div className="mt-4 grid gap-2 sm:grid-cols-2">
      <a href={`/community?personId=${encodeURIComponent(missingPersonId)}`} className="flex items-center justify-center gap-1 rounded-sm bg-[var(--portal-navy-950)] px-3 py-2.5 text-sm font-bold text-white">문의·응원 보기 <ArrowRight size={14} /></a>
      <a href={`/reports/new?personId=${encodeURIComponent(missingPersonId)}`} className="flex items-center justify-center gap-1 rounded-sm border border-emerald-200 bg-white px-3 py-2.5 text-sm font-bold text-emerald-800"><ShieldCheck size={14} /> 비공개 목격 제보</a>
    </div>
  </section>
);

export default CommentsPanel;
