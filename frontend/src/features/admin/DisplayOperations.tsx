import React, { useCallback, useEffect, useState } from 'react';
import { getAuth } from 'firebase/auth';
import apiClient from '../../services/apiClient';

const labels = {
  paused: '전체 게시',
  spotlight: '장기 실종자 재조명',
  board: '디지털 게시판',
  widget: '외부 위젯',
  flyer: 'QR 전단지 제작',
  flyerPhotosEnabled: '전단지 사진 게시',
  photosEnabled: '공통 사진 게시 (전단지 제외)',
};
type Flag = keyof typeof labels;
type Settings = {
  controls: Record<Flag, boolean>;
  flyerPhotosInherited: boolean;
  canEnablePhotos: boolean;
  canEnableFlyerPhotos?: boolean;
  holds: { id: string; reason: string }[];
};
const path = '/api/v2/admin/display';
const button = 'rounded border border-slate-400 px-4 py-2 font-bold disabled:opacity-50';
export default function DisplayOperations() {
  const [settings, setSettings] = useState<Settings>();
  const [reason, setReason] = useState('');
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const canEnableFlyerPhotos = settings?.canEnableFlyerPhotos ?? settings?.canEnablePhotos;
  const mustSeparateFlyer = settings?.flyerPhotosInherited && !canEnableFlyerPhotos && settings.canEnablePhotos;
  const load = useCallback(async () => {
    const response = await apiClient.get<Settings>(path);
    setSettings(response.data);
  }, []);
  const refresh = useCallback(async (renewToken = false) => {
    setBusy(true);
    try {
      if (renewToken) await getAuth().currentUser?.getIdToken(true);
      await load();
      setMessage(renewToken ? '현재 계정의 권한과 게시 설정을 다시 확인했습니다.' : '');
    } catch (e: any) {
      setSettings(undefined);
      setMessage(e.response?.data?.error || '권한과 설정을 확인하지 못했습니다. 다시 로그인한 뒤 새로고침해 주세요.');
    } finally {
      setBusy(false);
    }
  }, [load]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function change(target: Flag | 'hold', value: boolean, caseId?: string) {
    if (busy || !reason.trim()) return;
    if (target === 'photosEnabled' || target === 'flyerPhotosEnabled') {
      const flyer = target === 'flyerPhotosEnabled';
      if (value && !(flyer ? canEnableFlyerPhotos : settings?.canEnablePhotos && !mustSeparateFlyer)) return;
      const includesFlyer = flyer || settings?.flyerPhotosInherited;
      const scope = flyer
        ? '전단지 사진을 별도로 관리합니다.'
        : includesFlyer
          ? '현재 전단지도 이 설정을 따릅니다.'
          : '전단지 사진 설정은 유지됩니다.';
      const notice = includesFlyer ? ' 이미 인쇄하거나 저장한 전단지는 회수할 수 없습니다.' : '';
      const question = value
        ? '사진 재게시 허용 범위를 확인하고 게시를 허용하시겠습니까?'
        : '사진 게시를 중단하시겠습니까?';
      if (!window.confirm(scope + notice + ' ' + question)) return;
    }
    setBusy(true);
    try {
      await apiClient.post(path, { target, value, id: caseId, reason });
      await load();
      setReason('');
      setId('');
      setMessage('변경을 저장했습니다. 열려 있는 화면은 다음 확인 때 반영됩니다.');
    } catch (e: any) {
      setMessage(e.response?.data?.error || '변경 결과를 새로고침으로 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || !reason.trim();
  return (
    <section className="mx-auto max-w-3xl space-y-4 p-4 text-slate-900">
      <h2 className="text-xl font-bold">외부 게시 관리</h2>
      <p>재조명, 게시판, 위젯, 전단지와 전용 상세 링크에 적용됩니다. 기존 검색과 지도 공개 상태는 별도로 관리합니다.</p>
      <button className={button} disabled={busy} onClick={() => refresh(true)}>
        새로고침
      </button>
      <p role="status">{message}</p>
      {settings && (
        <>
          <label className="block font-bold">
            변경 사유 (필수)
            <input
              className="mt-1 block w-full rounded border p-3"
              required
              value={reason}
              maxLength={200}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
              placeholder="개인정보를 제외하고 기록해 주세요"
            />
          </label>
          {settings.controls.paused && (
            <p role="alert">전체 게시가 중단되어 있습니다. 채널 설정은 전체 재개 후 적용됩니다.</p>
          )}
          <ul>
            {(Object.keys(labels) as Flag[]).map((key) => {
              const value = settings.controls[key];
              const photo = key === 'photosEnabled' || key === 'flyerPhotosEnabled';
              const canEnable = key === 'flyerPhotosEnabled' ? canEnableFlyerPhotos : settings.canEnablePhotos;
              const enabled = photo ? value : !value;
              const inherited = key === 'flyerPhotosEnabled' && settings.flyerPhotosInherited;
              const label = key === 'photosEnabled' && settings.flyerPhotosInherited
                ? '공통 사진 게시 (전단지 포함)'
                : labels[key];
              const action = enabled ? '중단하기' : '허용하기';
              const hints: string[] = [];
              if (key === 'paused') hints.push('전체 게시를 재개해도 중단된 채널과 사진 설정은 유지됩니다.');
              if (key !== 'paused' && settings.controls.paused)
                hints.push('전체 게시 중단 중입니다. 변경한 설정은 전체 게시를 재개한 뒤 적용됩니다.');
              if (key === 'flyer')
                hints.push('전단지 제작을 관리합니다. 사진을 넣으려면 전단지 사진 게시도 허용하세요.');
              if (key === 'flyerPhotosEnabled') {
                if (settings.controls.flyer)
                  hints.push('QR 전단지 채널이 중단되어 있습니다. 사진을 허용해도 전단지를 만들려면 채널을 재개해야 합니다.');
                else hints.push('사진 게시를 중단하면 전단지에는 글과 QR만 들어갑니다.');
                if (inherited) hints.push('별도 설정한 뒤에는 공통 사진 설정이 전단지에 적용되지 않습니다.');
              }
              if (key === 'photosEnabled') {
                hints.push(settings.flyerPhotosInherited
                  ? '현재 전단지도 공통 설정을 따릅니다. 전단지만 변경하려면 위의 전단지 사진 게시에서 설정하세요.'
                  : '장기 실종자 재조명, 디지털 게시판, 위젯 상세, 공유 사진 첨부·저장과 링크 미리보기에 적용됩니다. 전단지 사진은 위에서 별도로 관리합니다.');
                if (!enabled) hints.push('공통 사진 게시가 중단되면 디지털 게시판에 인물이 표시되지 않습니다.');
              }
              if (photo && !canEnable)
                hints.push(key === 'flyerPhotosEnabled'
                  ? '현재 계정에는 전단지 사진 게시를 허용할 권한이 없습니다. 전단지 사진 게시 권한을 받았다면 새로고침하세요.'
                  : '공통 사진 게시 권한이 필요합니다. 권한을 받았다면 새로고침하세요.');
              const blockedByInheritance = key === 'photosEnabled' && !enabled && mustSeparateFlyer;
              if (blockedByInheritance)
                hints.push('전단지 사진 게시 권한이 없습니다. 위에서 전단지 사진을 현재 상태(중단)로 별도 설정한 뒤 공통 사진 게시를 허용하세요.');
              if (!reason.trim()) hints.push('위에 변경 사유를 입력하세요.');
              const hintId = hints.length ? 'display-hint-' + key : undefined;
              return (
                <li key={key} className="flex flex-wrap items-center justify-between gap-2 border-b py-3">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <strong>{label}</strong>
                    <span id={'display-state-' + key} className={'rounded-full px-2.5 py-1 text-sm font-bold ' +
                      (enabled ? 'bg-green-100 text-green-900' : 'bg-slate-100 text-slate-800')}>
                      {enabled ? '현재 허용 중' : '현재 중단됨'}
                    </span>
                    {inherited && <span className="text-sm">공통 설정을 따르는 중</span>}
                  </div>
                  <button
                    className={button}
                    aria-label={label + ' ' + action}
                    aria-describedby={['display-state-' + key, hintId].filter(Boolean).join(' ')}
                    disabled={disabled || (photo && !enabled && !canEnable) || blockedByInheritance}
                    onClick={() => change(key, !value)}
                  >
                    {action}
                  </button>
                  {inherited && (
                    <button
                      className={button + ' w-full'}
                      aria-describedby={hintId}
                      disabled={disabled || (enabled && !canEnable)}
                      onClick={() => change(key, value)}
                    >
                      전단지 사진을 현재 상태({enabled ? '허용' : '중단'})로 별도 설정
                    </button>
                  )}
                  {hints.length > 0 && (
                    <div id={hintId} className="w-full space-y-1 text-sm text-slate-700">
                      {hints.map((hint) => <p key={hint}>{hint}</p>)}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <h3 className="font-bold">개별 사건 보류</h3>
          <label>
            사건 ID{' '}
            <input
              className="max-w-full rounded border p-2"
              value={id}
              disabled={busy}
              onChange={(e) => setId(e.target.value)}
            />
          </label>{' '}
          <button
            className={button}
            disabled={disabled || !id.trim()}
            onClick={() => change('hold', true, id.trim())}
          >
            모든 참여 화면에서 보류
          </button>
          {!reason.trim() && <p className="text-sm">보류하거나 해제하려면 위에 변경 사유를 입력하세요.</p>}
          <ul>
            {settings.holds.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-3">
                <span className="break-all">
                  {row.id} · {row.reason}
                </span>
                <button className={button} disabled={disabled} onClick={() => change('hold', false, row.id)}>
                  보류 해제
                </button>
              </li>
            ))}
          </ul>
          {!settings.holds.length && <p>보류 중인 사건이 없습니다.</p>}
        </>
      )}
    </section>
  );
}
