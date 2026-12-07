import React, {useEffect, useRef, useState} from 'react';
import {MissingPerson} from '../types';
import {recordShare} from '../services/shareHistory';
import {trackConversion} from '../services/conversions';
import {logPublicImpactEvent} from '../services/analyticsService';
import {buildCaseImpactContext, PUBLIC_IMPACT_EVENT_NAMES} from '../services/analytics/events';

interface Props {
  person: MissingPerson;
  isOpen: boolean;
  onClose: () => void;
}

type OpenShare = (options: {
  id: string;
  url: string;
  onClose: () => void;
  onAttempt: (channel: 'native' | 'link') => void;
  onResult: (action: 'native' | 'copy' | 'photo', photo: boolean) => void;
}) => () => void;

declare global {
  interface Window { openCaseShare?: OpenShare }
}

let loading: Promise<OpenShare> | undefined;
function loadShare(): Promise<OpenShare> {
  if (window.openCaseShare) return Promise.resolve(window.openCaseShare);
  if (!loading) {
    loading = new Promise<OpenShare>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/case-share.js';
      script.onload = () => window.openCaseShare ? resolve(window.openCaseShare) : reject();
      script.onerror = reject;
      document.head.appendChild(script);
    }).catch(error => { loading = undefined; throw error; });
  }
  return loading;
}

export default function ShareModal({person, isOpen, onClose}: Props) {
  const close = useRef(onClose);
  close.current = onClose;
  const [failed, setFailed] = useState(false);
  const {id, type, source, location: {address}} = person;
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    let dispose: (() => void) | undefined;
    setFailed(false);
    const context = buildCaseImpactContext({
      caseCategory: type, address, surface: 'detail', routeGroup: 'map',
      sourceAgency: source === 'api' ? 'police' : 'other_public',
    });
    loadShare().then(open => {
      if (!active) return;
      const origin = process.env.REACT_APP_PUBLIC_SITE_ORIGIN?.replace(/\/+$/, '') || 'https://missingalert.kr';
      dispose = open({
        id, url: origin + '/share/' + encodeURIComponent(id),
        onClose: () => { if (active) close.current(); },
        onAttempt: channel => logPublicImpactEvent(PUBLIC_IMPACT_EVENT_NAMES.SHARE_CLICK, {
          ...context, share_channel: channel,
        }),
        onResult: (action, photo) => {
          recordShare(id, action, photo);
          if (action !== 'photo') trackConversion('missing_share');
        },
      });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; dispose?.(); };
  }, [isOpen, id, type, source, address]);
  return isOpen && failed ? (
    <div className="c-dialog-backdrop">
      <div className="c-dialog" role="alertdialog" aria-label="공유 오류">
        <p>공유 화면을 불러오지 못했습니다. 닫고 다시 시도해 주세요.</p>
        <button type="button" className="c-button" onClick={onClose}>닫기</button>
      </div>
    </div>
  ) : null;
}

export function CaseShareButton({person}: {person: MissingPerson}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" className="min-h-[44px] rounded-lg border border-blue-800 px-4 font-bold text-blue-900"
      onClick={() => setOpen(true)}>정보 공유</button>
    {open && <ShareModal person={person} isOpen onClose={() => setOpen(false)} />}
  </>;
}
