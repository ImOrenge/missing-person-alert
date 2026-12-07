import React from 'react';
import { Phone, Shield, AlertTriangle, CheckCircle } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onVerify: () => void;
}

export default function VerificationPromptModal({ isOpen, onClose, onVerify }: Props) {
  const dialogRef = useDialogFocus(isOpen, onClose);
  if (!isOpen) return null;
  return (
    <div className="c-dialog-backdrop" onClick={onClose}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="verification-title" tabIndex={-1} className="c-dialog" onClick={(event) => event.stopPropagation()}>
        <header className="c-dialog__header"><AlertTriangle size={24} className="text-amber-800" /><h2 id="verification-title">전화번호 인증이 필요합니다</h2></header>
        <div className="c-dialog__body">
          <p>실종자 제보 기능을 사용하려면 전화번호 인증이 필수입니다. 허위 신고를 방지하고 제보자를 확인하기 위해 필요합니다.</p>
          <section className="mt-6 border-y border-slate-200 py-4"><h3 className="flex items-center gap-2 font-semibold"><Shield size={18} />인증 후 이용 가능한 기능</h3><ul className="mt-3 space-y-2">{['실종자 제보 등록', '제보 내역 관리', '신뢰도 높은 제보자 인증'].map((label) => <li key={label} className="flex items-center gap-2"><CheckCircle size={16} className="text-emerald-800" />{label}</li>)}</ul></section>
          <p className="mt-4 text-sm text-slate-600">인증 과정은 1~2분이 소요되며, 개인정보는 안전하게 보호됩니다.</p>
        </div>
        <footer className="c-dialog__footer"><button type="button" onClick={onClose} className="c-button" data-variant="secondary">나중에</button><button type="button" onClick={() => { onClose(); onVerify(); }} className="c-button"><Phone size={18} />지금 인증하기</button></footer>
      </div>
    </div>
  );
}
