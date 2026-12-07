import SupplementForm from './SupplementForm';
import ReportPersonSummary from './ReportPersonSummary';
import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Eye, FileText, Image, Loader2, MapPin, RotateCcw } from 'lucide-react';
import { getOwnReportDetailV2, listOwnReportsV2, withdrawOwnReportV2 } from '../../services/reportingService';
import type { OwnReportDetailDto, OwnReportListItemDto, ReportTypeV2 } from '../../types/reporting';

const REPORT_TYPE_LABELS: Record<ReportTypeV2, string> = {
  sighting: '목격 제보',
  lead: '관련 단서',
  new_case_lead: '새 실종 관련 단서',
};

export default function OwnReportsPage({mediaEnabled=false,submissionEnabled=true}:{mediaEnabled?:boolean;submissionEnabled?:boolean}) {
  const [reports, setReports] = useState<OwnReportListItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice,setNotice]=useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<OwnReportDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailController = useRef<AbortController | null>(null);

  const load = (silent=false) => {
    const controller = new AbortController();
    if (!silent) setLoading(true);
    setError(null);
    listOwnReportsV2(controller.signal).then(setReports).catch((requestError: any) => {
      if (!controller.signal.aborted) setError(requestError?.response?.data?.error || '내 제보를 불러오지 못했습니다.');
    }).finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  };

  useEffect(()=>load(), []);
  useEffect(() => () => detailController.current?.abort(), []);

  const loadDetail = async (reportId: string) => {
    detailController.current?.abort();
    const controller = new AbortController();
    detailController.current = controller;
    setExpandedId(reportId);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await getOwnReportDetailV2(reportId, controller.signal);
      if (!controller.signal.aborted) setDetail(response);
    } catch (requestError: any) {
      if (!controller.signal.aborted) setDetailError(requestError?.response?.data?.error || '제보 상세를 불러오지 못했습니다.');
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  };

  const toggleDetail = async (reportId: string) => {
    if (expandedId === reportId) {
      detailController.current?.abort();
      setExpandedId(null);
      setDetail(null);
      setDetailError(null);
      return;
    }
    await loadDetail(reportId);
  };

  const withdraw = async (report: OwnReportListItemDto) => {
    if (!window.confirm(`${report.receiptNumber} 제보를 취소하시겠습니까? 민감 원본은 정책에 따라 30일 후 파기됩니다.`)) return;
    try {
      await withdrawOwnReportV2(report.reportId);
      load();
    } catch (requestError: any) {
      setError(requestError?.response?.data?.error || '제보를 취소하지 못했습니다.');
    }
  };

  if (loading) return <div className="rounded-none border border-slate-200 bg-white py-16 text-center text-sm text-slate-500" role="status"><Loader2 className="mx-auto mb-3 animate-spin" />내 제보를 불러오고 있습니다.</div>;

  return <div className="f-own-reports space-y-4">
    {notice && <p role="status" className="bg-emerald-50 p-4 font-bold text-emerald-900">{notice}</p>}
    {error && <div className="rounded-none border border-red-100 bg-red-50 p-4 text-sm text-red-700" role="alert"><AlertCircle className="mr-2 inline" size={17} />{error}<button type="button" onClick={()=>load()} className="ml-3 font-bold underline"><RotateCcw className="mr-1 inline" size={14} />다시 시도</button></div>}
    {reports.length === 0 ? <div className="c-empty-state"><FileText className="text-[var(--portal-navy-800)]" size={32} /><h2 className="mt-3 font-bold text-slate-950">접수한 제보가 없습니다.</h2><p className="mt-2 text-sm text-slate-500">제보를 접수하면 접수 번호와 검토 상태, 추가정보 요청을 이곳에서 확인할 수 있습니다.</p><a href="/reports/new" className="c-button mt-4">새 제보 작성</a></div> : reports.map((report) => <article key={report.reportId} className="c-section-panel">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-mono text-sm font-bold text-slate-400">{report.receiptNumber}</p><h2 className="mt-1 font-bold text-slate-950">{report.locationLabel}</h2><p className="mt-1 text-sm text-slate-500">목격 시각 {new Date(report.occurredAt).toLocaleString('ko-KR')}</p></div><span className="rounded-sm bg-blue-50 px-3 py-1 text-sm font-bold text-[var(--portal-navy-800)]">{report.displayStatus}</span></div>
      <button type="button" onClick={() => toggleDetail(report.reportId)} aria-expanded={expandedId === report.reportId} aria-controls={`report-detail-${report.reportId}`} className="mt-4 flex w-full items-center justify-between rounded-none border border-slate-200 bg-slate-50 px-4 py-3 text-left text-sm font-bold text-slate-800 hover:bg-slate-100"><span className="flex items-center gap-2"><Eye size={17} />제보 상세 {expandedId === report.reportId ? '닫기' : '보기'}</span>{expandedId === report.reportId ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</button>
      {expandedId === report.reportId && <section id={`report-detail-${report.reportId}`} className="mt-3 rounded-none border border-blue-100 bg-blue-50/50 p-4" aria-label={`${report.receiptNumber} 제보 상세`}>
        {detailLoading ? <p className="flex items-center gap-2 text-sm text-slate-500" role="status"><Loader2 className="animate-spin" size={16} />상세 내용을 불러오고 있습니다.</p> : detailError ? <div className="text-sm text-red-700" role="alert">{detailError}<button type="button" onClick={() => loadDetail(report.reportId)} className="ml-2 font-bold underline">다시 시도</button></div> : detail ? <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-sm bg-white p-3"><span className="text-sm font-bold text-slate-400">제보 유형</span><strong className="mt-1 block text-sm text-slate-900">{REPORT_TYPE_LABELS[detail.reportType]}</strong></div><div className="rounded-sm bg-white p-3"><span className="text-sm font-bold text-slate-400">공식 사건 연결</span><strong className="mt-1 block break-all text-sm text-slate-900">{detail.caseId || '연결되지 않음'}</strong></div></div>
          {detail.additionalInformation?.length ? <section className="rounded bg-white p-4"><h3 className="font-bold">추가로 제출한 내용</h3>{detail.additionalInformation.map((item,index)=><div key={index} className="mt-3 border-t pt-3"><p className="whitespace-pre-wrap break-words">{item.message}</p><p className="text-sm text-slate-600">{new Date(item.createdAt).toLocaleString('ko-KR')} · 사진 {item.mediaCount}장</p></div>)}</section>:null}
          <ReportPersonSummary person={detail.person} />
          <div><h3 className="text-sm font-bold text-slate-700">제출한 내용</h3><p className="mt-2 whitespace-pre-wrap rounded-sm bg-white p-4 text-sm leading-6 text-slate-700">{detail.description || '입력된 설명이 없습니다.'}</p></div>
          <div className="grid gap-3 text-sm sm:grid-cols-2"><p className="flex items-start gap-2 rounded-sm bg-white p-3 text-slate-600"><MapPin className="mt-0.5 shrink-0" size={16} /><span><strong className="block text-sm text-slate-800">목격 장소</strong>{detail.locationLabel}</span></p><p className="flex items-start gap-2 rounded-sm bg-white p-3 text-slate-600"><Image className="mt-0.5 shrink-0" size={16} /><span><strong className="block text-sm text-slate-800">첨부 사진</strong>{detail.mediaCount}건</span></p></div>
          <dl className="grid gap-2 border-t border-blue-100 pt-3 text-sm text-slate-500 sm:grid-cols-2"><div><dt className="font-bold">접수 일시</dt><dd className="mt-1">{new Date(detail.createdAt).toLocaleString('ko-KR')}</dd></div><div><dt className="font-bold">최근 처리 일시</dt><dd className="mt-1">{new Date(detail.updatedAt).toLocaleString('ko-KR')}</dd></div></dl>
        </div> : null}
      </section>}
      {submissionEnabled && (report.canSupplement ?? report.needsInformation) && <SupplementForm report={report} mediaEnabled={mediaEnabled} refresh={()=>load(true)} onSaved={()=>{
        setNotice(report.receiptNumber+'에 추가정보를 비공개로 접수했습니다.');
        load(true);
        void loadDetail(report.reportId);
      }}/>}
      {!submissionEnabled && report.needsInformation && <p className="mt-3">{report.informationRequestMessage} · 현재 추가정보 접수가 중단되어 있습니다.</p>}
      {['접수 완료', '검토 중', '추가정보 필요'].includes(report.displayStatus) && <button type="button" onClick={() => withdraw(report)} className="mt-4 text-sm font-bold text-red-700 underline underline-offset-2">제보 취소</button>}
    </article>)}
  </div>;
}
