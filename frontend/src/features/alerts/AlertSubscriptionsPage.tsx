import { trackConversion } from '../../services/conversions';
import FavoriteCases from './FavoriteCases';
import React, { useEffect, useState } from 'react';
import { AlertCircle, Bell, BellOff, CheckCircle2, Loader2, Moon, ShieldCheck } from 'lucide-react';
import { getAlertSubscriptions, saveAlertSubscriptions } from '../../services/alertSubscriptionService';
import type { PushPermissionStatus } from '../../hooks/usePushNotifications';
import type { AlertSubscriptionSettings } from '../../types/alerts';

const REGION_OPTIONS = [
  ['seoul', '서울'],
  ['busan', '부산'],
  ['daegu', '대구'],
  ['incheon', '인천'],
  ['gwangju', '광주'],
  ['daejeon', '대전'],
  ['ulsan', '울산'],
  ['sejong', '세종'],
  ['gyeonggi', '경기'],
  ['gangwon', '강원'],
  ['chungbuk', '충북'],
  ['chungnam', '충남'],
  ['jeonbuk', '전북'],
  ['jeonnam', '전남'],
  ['gyeongbuk', '경북'],
  ['gyeongnam', '경남'],
  ['jeju', '제주'],
] as const;

const EMPTY: AlertSubscriptionSettings = {
  caseIds: [],
  regionCodes: [],
  radius: null,
  pushEnabled: false,
  quietHours: { enabled: false, start: '22:00', end: '07:00', allowEmergency: true },
  deliveryReady: false,
};

type PushActionResult = { status: PushPermissionStatus; token?: string };

interface AlertSubscriptionsPageProps {
  pushStatus: PushPermissionStatus;
  pushProcessing: boolean;
  enablePush: () => Promise<PushActionResult>;
  disablePush: () => Promise<PushActionResult>;
}

const getErrorMessage = (requestError: any, fallback: string) =>
  requestError?.response?.data?.error || requestError?.message || fallback;

export default function AlertSubscriptionsPage({
  pushStatus,
  pushProcessing,
  enablePush,
  disablePush,
}: AlertSubscriptionsPageProps) {
  const requestedCode = new URLSearchParams(window.location.search).get('region');
  const requestedRegion = REGION_OPTIONS.find(([code]) => code === requestedCode);
  const [savedRegions, setSavedRegions] = useState<string[]>([]);
  const [settings, setSettings] = useState(EMPTY);
  const [savedPush, setSavedPush] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getAlertSubscriptions(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setSettings(value);
          setSavedRegions(value.regionCodes);
          setSavedPush(value.pushEnabled);
        }
      })
      .catch(
        (requestError: any) =>
          !controller.signal.aborted &&
          setError(requestError?.response?.data?.error || '알림 설정을 불러오지 못했습니다.'),
      )
      .finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  }, []);

  const toggleRegion = (code: string) => {
    setSettings((current) => {
      const selected = current.regionCodes.includes(code);
      if (!selected && current.regionCodes.length >= 5) {
        setError('관심 지역은 최대 5개까지 선택할 수 있습니다.');
        return current;
      }
      setError(null);
      return {
        ...current,
        regionCodes: selected
          ? current.regionCodes.filter((item) => item !== code)
          : [...current.regionCodes, code],
      };
    });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (settings.pushEnabled && !savedPush) {
        if (pushStatus === 'unsupported') {
          throw new Error(
            '이 브라우저에서는 푸시 알림을 지원하지 않습니다. 지원되는 모바일 브라우저에서 다시 시도해주세요.',
          );
        }
        if (pushStatus === 'blocked') {
          throw new Error(
            '브라우저에서 알림이 차단되어 있습니다. 주소창의 사이트 설정에서 알림을 허용한 뒤 다시 저장해주세요.',
          );
        }
        if (pushStatus !== 'enabled') {
          const activation = await enablePush();
          if (activation.status !== 'enabled') {
            throw new Error('알림 권한이 허용되지 않아 기기 등록을 완료하지 못했습니다.');
          }
        }
      }

      const deliveryReady = await saveAlertSubscriptions({
        caseIds: settings.caseIds,
        regionCodes: settings.regionCodes,
        radius: settings.radius,
        pushEnabled: settings.pushEnabled,
        quietHours: settings.quietHours,
      });
      if (settings.pushEnabled && (!savedPush || settings.regionCodes.some(code => !savedRegions.includes(code)))) {
        trackConversion('alert_subscribe');
      }
      setSavedRegions(settings.regionCodes);
      setSavedPush(settings.pushEnabled);
      if (!settings.pushEnabled && savedPush && pushStatus === 'enabled') {
        await disablePush();
      }
      setSettings((current) => ({ ...current, deliveryReady }));
      setMessage(
        deliveryReady
          ? '관심 목록과 알림 설정을 저장했습니다.'
          : '설정을 저장했습니다. 발송 큐 승인 전까지 실제 푸시는 일시 중지됩니다.',
      );
    } catch (requestError: any) {
      setError(getErrorMessage(requestError, '알림 설정을 저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  const pushStatusNotice =
    settings.pushEnabled && pushStatus !== 'enabled' ? (
      <p
        className={`mt-3 rounded-sm p-3 text-sm leading-5 ${pushStatus === 'blocked' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'}`}
        role="status"
      >
        <BellOff className="mr-1 inline" size={14} />
        {pushStatus === 'blocked'
          ? '브라우저 알림이 차단되어 있습니다. 사이트 설정에서 알림을 허용해야 기기 등록이 완료됩니다.'
          : pushStatus === 'unsupported'
            ? '이 브라우저에서는 푸시 알림을 지원하지 않습니다.'
            : savedPush
              ? '이 기기에서도 알림을 받으려면 아래에서 연결해 주세요.'
              : '설정 저장을 누르면 브라우저 알림 권한을 요청하고 이 기기를 안전하게 등록합니다.'}
      </p>
    ) : settings.pushEnabled && pushStatus === 'enabled' ? (
      <p className="mt-3 rounded-sm bg-emerald-50 p-3 text-sm leading-5 text-emerald-800" role="status">
        <CheckCircle2 className="mr-1 inline" size={14} />이 기기가 푸시 알림에 연결되었습니다.
      </p>
    ) : null;

  if (loading)
    return (
      <div
        className="rounded-none border border-slate-200 bg-white py-16 text-center text-sm text-slate-500"
        role="status"
      >
        <Loader2 className="mx-auto mb-3 animate-spin" />
        알림 설정을 불러오는 중입니다.
      </div>
    );
  if (savedPush === null)
    return (
      <p role="alert">
        {error === 'REPORT_NOTIFICATIONS_DISABLED'
          ? '현재 관심 알림 설정이 비활성화되어 있습니다.'
          : '알림 설정을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.'}
      </p>
    );
  return (
    <fieldset disabled={saving || pushProcessing} className="f-alert-settings min-w-0 space-y-4">
      {requestedRegion && (
        <section className="c-section-panel">
          <h2 className="font-bold">{requestedRegion[1]} 실종 알림</h2>
          <p className="mt-2 text-sm" role="status">
            {settings.regionCodes.includes(requestedRegion[0]) ? '관심 지역에 선택되어 있습니다.' : '기존 관심 지역을 유지하면서 추가할 수 있습니다.'}
            {' '}푸시 알림을 켜고 아래에서 설정을 저장해 주세요.
          </p>
          {!settings.regionCodes.includes(requestedRegion[0]) && (
            <button type="button" className="c-button mt-3" onClick={() => toggleRegion(requestedRegion[0])}>
              {requestedRegion[1]} 관심 지역에 추가
            </button>
          )}
        </section>
      )}
      <FavoriteCases
        ids={settings.caseIds}
        onChange={(caseIds) => {
          setSettings((current) => ({ ...current, caseIds }));
          setMessage('관심 목록이 변경되었습니다. 아래 설정 저장을 눌러 주세요.');
          setError(null);
        }}
      />
      <section className="c-section-panel">
        <div className="flex items-start gap-3">
          <Bell className="mt-0.5 text-[var(--portal-navy-800)]" />
          <div>
            <h2 className="font-bold text-slate-950">푸시 알림</h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              승인된 공개 정보만 알림에 사용하며 정확 위치와 연락처는 포함하지 않습니다.
            </p>
          </div>
        </div>
        <label className="mt-4 flex items-center gap-3 text-sm font-bold text-slate-700">
          <input
            type="checkbox"
            checked={settings.pushEnabled}
            onChange={(event) => setSettings((current) => ({ ...current, pushEnabled: event.target.checked }))}
          />
          이 계정에서 푸시 알림 받기
        </label>
        {pushStatusNotice}
        {savedPush && settings.pushEnabled && (pushStatus === 'prompt' || pushStatus === 'off') && (
          <button
            type="button"
            className="mt-3 min-h-[44px] rounded border px-3 font-bold"
            onClick={async () => {
              setError(null);
              try {
                if ((await enablePush()).status !== 'enabled') setError('기기 알림 권한을 확인해 주세요.');
              } catch {
                setError('기기 연결을 완료하지 못했습니다.');
              }
            }}
          >
            이 기기 알림 연결
          </button>
        )}
        {!settings.deliveryReady && (
          <p className="mt-3 rounded-sm bg-amber-50 p-3 text-sm leading-5 text-amber-800">
            <AlertCircle className="mr-1 inline" size={14} />
            실제 알림 발송이 아직 활성화되지 않았습니다. 설정은 저장할 수 있습니다.
          </p>
        )}
      </section>
      <section className="c-section-panel">
        <h2 className="font-bold text-slate-950">관심 지역(최대 5개)</h2>
        <div className="c-option-grid mt-4">
          {REGION_OPTIONS.map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => toggleRegion(code)}
              aria-pressed={settings.regionCodes.includes(code)}
              className={`rounded-sm px-3 py-2 text-sm font-bold ${settings.regionCodes.includes(code) ? 'bg-[var(--portal-navy-950)] text-white' : 'border border-slate-200 text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="mt-5 block text-sm font-bold text-slate-700">
          10km 반경 기준 지역
          <select
            value={settings.radius?.regionCode || ''}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                radius: event.target.value ? { regionCode: event.target.value, distanceKm: 10 } : null,
              }))
            }
            className="mt-2 h-11 w-full rounded-sm border border-slate-200 px-3 font-normal"
          >
            <option value="">사용하지 않음</option>
            {REGION_OPTIONS.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-sm text-slate-500">
          반경 알림은 사용자의 정확 좌표가 아니라 선택한 지역 중심과 공개 위치를 사용합니다.
        </p>
      </section>
      <section className="c-section-panel">
        <div className="flex items-center gap-2">
          <Moon size={18} className="text-[var(--portal-navy-800)]" />
          <h2 className="font-bold text-slate-950">야간 알림</h2>
        </div>
        <label className="mt-4 flex items-center gap-3 text-sm font-bold">
          <input
            type="checkbox"
            checked={settings.quietHours.enabled}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                quietHours: { ...current.quietHours, enabled: event.target.checked },
              }))
            }
          />
          야간 방해 금지
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <input
            type="time"
            aria-label="야간 방해 금지 시작 시각"
            value={settings.quietHours.start}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                quietHours: { ...current.quietHours, start: event.target.value },
              }))
            }
            className="h-10 rounded-sm border border-slate-200 px-3"
          />
          <input
            type="time"
            aria-label="야간 방해 금지 종료 시각"
            value={settings.quietHours.end}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                quietHours: { ...current.quietHours, end: event.target.value },
              }))
            }
            className="h-10 rounded-sm border border-slate-200 px-3"
          />
        </div>
        <label className="mt-3 flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={settings.quietHours.allowEmergency}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                quietHours: { ...current.quietHours, allowEmergency: event.target.checked },
              }))
            }
            className="mt-1"
          />
          별도 동의한 긴급 알림은 야간에도 허용
        </label>
      </section>
      {error && (
        <p className="rounded-sm bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="flex items-center gap-2 rounded-sm bg-emerald-50 p-3 text-sm text-emerald-700" role="status">
          <CheckCircle2 size={17} />
          {message}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={saving || pushProcessing}
        className="flex w-full items-center justify-center gap-2 rounded-sm bg-[var(--portal-navy-950)] px-5 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        {saving || pushProcessing ? <Loader2 className="animate-spin" size={17} /> : <ShieldCheck size={17} />}
        {!savedPush &&
        settings.pushEnabled &&
        pushStatus !== 'enabled' &&
        pushStatus !== 'unsupported' &&
        pushStatus !== 'blocked'
          ? '기기 알림 연결하고 저장'
          : '설정 저장'}
      </button>
    </fieldset>
  );
}
