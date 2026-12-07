import '../../styles/components/admin-surfaces.css';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle, Eye, EyeOff, RefreshCw, Shield, Filter, Info } from 'lucide-react';
import { toast } from 'react-toastify';
import {
  CommentReportRecord,
  fetchCommentReports,
  resolveCommentReport,
  moderateCommentVisibility
} from '../../services/commentAdminService';

type ReportStatus = 'pending' | 'resolved' | 'dismissed';

const reasonLabels: Record<CommentReportRecord['reason'], string> = {
  spam: '스팸',
  inappropriate: '부적절',
  false: '허위 정보',
  other: '기타'
};

const statusLabels: Record<ReportStatus, string> = {
  pending: '처리 대기',
  resolved: '처리 완료',
  dismissed: '기각'
};

interface ReportActionState {
  resolvingId: string | null;
  visibilityId: string | null;
}

const CommentReportsTab: React.FC = () => {
  const [reports, setReports] = useState<CommentReportRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<ReportStatus>('pending');
  const [loading, setLoading] = useState(false);
  const [actionState, setActionState] = useState<ReportActionState>({ resolvingId: null, visibilityId: null });
  const [searchTerm, setSearchTerm] = useState('');

  const loadReports = useCallback(async (status?: ReportStatus) => {
    const targetStatus = status ?? statusFilter;
    try {
      setLoading(true);
      const data = await fetchCommentReports(targetStatus);
      setReports(data);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || '신고 목록을 불러오지 못했습니다');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadReports(statusFilter);
  }, [statusFilter, loadReports]);

  const handleResolve = async (report: CommentReportRecord, nextStatus: 'resolved' | 'dismissed', hideComment: boolean) => {
    try {
      setActionState(state => ({ ...state, resolvingId: report.reportId }));
      await resolveCommentReport(report.reportId, nextStatus, hideComment);
      toast.success('신고가 처리되었습니다');
      await loadReports(statusFilter);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || '신고 처리에 실패했습니다');
    } finally {
      setActionState(state => ({ ...state, resolvingId: null }));
    }
  };

  const handleToggleVisibility = async (report: CommentReportRecord, hide: boolean) => {
    if (!report.commentId) {
      toast.error('댓글 정보를 찾을 수 없습니다');
      return;
    }

    try {
      setActionState(state => ({ ...state, visibilityId: report.commentId }));
      await moderateCommentVisibility(report.commentId, hide);
      toast.success(hide ? '댓글이 숨김 처리되었습니다' : '댓글이 다시 노출되었습니다');
      await loadReports(statusFilter);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || '댓글 상태 변경에 실패했습니다');
    } finally {
      setActionState(state => ({ ...state, visibilityId: null }));
    }
  };

  const filteredReports = useMemo(() => {
    if (!searchTerm.trim()) return reports;
    const term = searchTerm.trim().toLowerCase();
    return reports.filter(report =>
      report.commentId.toLowerCase().includes(term) ||
      report.reportedBy.toLowerCase().includes(term) ||
      (report.comment?.title?.toLowerCase() ?? '').includes(term) ||
      (report.comment?.content?.toLowerCase() ?? '').includes(term)
    );
  }, [reports, searchTerm]);

  return (
    <div className="c-admin-surface-89dbb6c2" >
      <div className="c-admin-surface-11cfb227" >
        <div className="c-admin-surface-ca8dfae5" >
          <Shield size={20} color="#8a5200" />
          <div>
            <h3 className="c-admin-surface-77dbe3d5" >댓글 신고 관리</h3>
            <p className="c-admin-surface-f492c0bf" >
              신고된 댓글을 검토하고, 숨김 및 처리 상태를 관리합니다
            </p>
          </div>
        </div>
        <div className="c-admin-surface-0da5f422" >
          <div className="c-admin-surface-a8a90353" >
            <Filter size={16} className="c-admin-surface-c103c253"  />
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as ReportStatus)}
              className="c-admin-surface-97d16c95"
            >
              <option value="pending">처리 대기</option>
              <option value="resolved">처리 완료</option>
              <option value="dismissed">기각</option>
            </select>
          </div>
          <button
            onClick={() => loadReports(statusFilter)}
            disabled={loading}
            className="c-admin-surface-ab64bc81" style={{cursor: loading ? 'not-allowed' : 'pointer'}}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            새로고침
          </button>
        </div>
      </div>

      <div className="c-admin-surface-4699da6b" >
        <div className="c-admin-surface-54dc533a" >
          <p className="c-admin-surface-6a62103b" >전체 신고</p>
          <p className="c-admin-surface-0e1adc50" >{reports.length}</p>
        </div>
        <div className="c-admin-surface-e4dd64bc" >
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="글 ID, 신고자, 제목, 내용 검색"
            className="c-admin-surface-aaf0e046"
          />
        </div>
      </div>

      <div className="c-admin-surface-9562671b" >
        <div className="c-admin-surface-5d0cc33d" >
          <span>게시글·댓글 내용</span>
          <span>신고 정보</span>
          <span>상태</span>
          <span>신고일</span>
          <span className="c-admin-surface-30489cbd" >액션</span>
        </div>

        {loading ? (
          <div className="c-admin-surface-8f8d675d" >
            신고 목록을 불러오는 중...
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="c-admin-surface-153825c9" >
            <Info size={28} />
            <span>표시할 신고가 없습니다</span>
          </div>
        ) : (
          <div className="c-admin-surface-e2cc18db" >
            {filteredReports.map(report => {
              const comment = report.comment;
              const resolving = actionState.resolvingId === report.reportId;
              const togglingVisibility = actionState.visibilityId === report.commentId;
              const commentHidden = comment?.isHidden;

              return (
                <div key={report.reportId} className="c-admin-surface-93b94f83" >
                  <div className="c-admin-surface-d08feb79" >
                    <div className="c-admin-surface-18bb87da" >
                      <AlertTriangle size={14} color="#8a5200" />
                      <span>{report.commentId}</span>
                    </div>
                    {comment?.title && <strong className="block break-words">{comment.title}</strong>}
                    <p className="c-admin-surface-40c5dac1" >{comment?.content || '내용을 불러올 수 없습니다'}</p>
                    <div className="c-admin-surface-04d6ce03" >
                      <span>작성자: {comment?.nickname || '알 수 없음'}</span>
                      <span>신고: {comment?.reportCount ?? 0}회</span>
                      <span>유형: {comment?.type ?? '미정'}</span>
                    </div>
                  </div>

                  <div className="c-admin-surface-d08feb79" >
                    <span className="c-admin-surface-21a1be8a" >{reasonLabels[report.reason]}</span>
                    <span className="c-admin-surface-7518515b" >신고자: {report.reportedBy}</span>
                    {report.description && (
                      <p className="c-admin-surface-72f89244" >{report.description}</p>
                    )}
                  </div>

                  <div className="c-admin-surface-620e22a4" >
                    <span className="c-admin-surface-6017f8c6" style={{backgroundColor: {
                        pending: '#fff3cd',
                        resolved: '#d4efdf',
                        dismissed: '#d6eaf8'
                      }[report.status], color: {
                        pending: '#a67c00',
                        resolved: '#1e8449',
                        dismissed: '#21618c'
                      }[report.status]}}>
                      {statusLabels[report.status]}
                    </span>
                    {report.resolvedBy && (
                      <span className="c-admin-surface-7518515b" >
                        처리자: {report.resolvedBy}
                      </span>
                    )}
                    {report.resolvedAt && (
                      <span className="c-admin-surface-7518515b" >
                        처리일: {report.resolvedAt.toLocaleString('ko-KR')}
                      </span>
                    )}
                  </div>

                  <div className="c-admin-surface-8dbc0bd5" >
                    <div>{report.createdAt.toLocaleDateString('ko-KR')}</div>
                    <div className="c-admin-surface-5f0b0fa3" >{report.createdAt.toLocaleTimeString('ko-KR')}</div>
                  </div>

                  <div className="c-admin-surface-1887d794" >
                    {report.status === 'pending' && (
                      <div className="c-admin-surface-a8b26029" >
                        <button
                          onClick={() => handleResolve(report, 'resolved', true)}
                          disabled={resolving}
                          className="c-admin-surface-32cab873" style={{cursor: resolving ? 'default' : 'pointer'}}
                        >
                          <AlertTriangle size={12} />
                          숨김 처리
                        </button>
                        <button
                          onClick={() => handleResolve(report, 'resolved', false)}
                          disabled={resolving}
                          className="c-admin-surface-fb7b16f7" style={{cursor: resolving ? 'default' : 'pointer'}}
                        >
                          <CheckCircle size={12} />
                          유지
                        </button>
                      </div>
                    )}

                    {report.status !== 'pending' && (
                      <button
                        onClick={() => handleResolve(report, 'dismissed', false)}
                        disabled={resolving}
                        className="c-admin-surface-5a6714d0" style={{cursor: resolving ? 'default' : 'pointer'}}
                      >
                        다시 검토
                      </button>
                    )}

                    <button
                      onClick={() => handleToggleVisibility(report, !commentHidden)}
                      disabled={togglingVisibility}
                      className="c-admin-surface-b15768ea" style={{cursor: togglingVisibility ? 'default' : 'pointer'}}
                    >
                      {commentHidden ? <Eye size={12} /> : <EyeOff size={12} />}
                      {commentHidden ? '노출' : '숨김'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default CommentReportsTab;
