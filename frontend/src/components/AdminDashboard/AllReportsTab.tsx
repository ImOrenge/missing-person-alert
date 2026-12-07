import '../../styles/components/admin-surfaces.css';
import React, { useState, useEffect } from 'react';
import { Clock, MapPin, User, Phone, RefreshCw, Trash2 } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { toast } from 'react-toastify';
import { MissingPerson } from '../../types';

export default function AllReportsTab() {
  const [reports, setReports] = useState<MissingPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<'all' | 'active' | 'user_report'>('all');

  useEffect(() => {
    loadAllReports();
  }, []);

  const loadAllReports = async () => {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      toast.error('로그인이 필요합니다');
      return;
    }

    try {
      setLoading(true);
      const token = await user.getIdToken();
      const apiUrl = `${process.env.REACT_APP_API_URL || ''}/api/reports/all?uid=${user.uid}`;

      const response = await fetch(apiUrl, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '전체 제보 조회에 실패했습니다');
      }

      setReports(data.reports || []);
    } catch (error: any) {
      console.error('전체 제보 조회 실패:', error);
      toast.error(error.message || '전체 제보 조회 중 오류가 발생했습니다');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!window.confirm('이 제보를 삭제하시겠습니까?')) {
      return;
    }

    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      toast.error('로그인이 필요합니다');
      return;
    }

    try {
      const token = await user.getIdToken();
      const apiUrl = `${process.env.REACT_APP_API_URL || ''}/api/reports/${reportId}`;

      const response = await fetch(apiUrl, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '제보 삭제에 실패했습니다');
      }

      toast.success('제보가 삭제되었습니다');
      loadAllReports(); // 목록 새로고침
    } catch (error: any) {
      console.error('제보 삭제 실패:', error);
      toast.error(error.message || '제보 삭제 중 오류가 발생했습니다');
    }
  };

  const filteredReports = reports.filter(report => {
    if (filter === 'all') return true;
    if (filter === 'active') return report.status === 'active';
    if (filter === 'user_report') return report.source === 'user_report';
    return true;
  });

  const stats = {
    total: reports.length,
    userReports: reports.filter(r => r.source === 'user_report').length,
    active: reports.filter(r => r.status === 'active').length
  };

  return (
    <div>
      {/* 통계 카드 */}
      <div className="c-admin-surface-d283b36d" >
        <StatCard label="전체 제보" value={stats.total} color="var(--portal-navy-800)" />
        <StatCard label="사용자 제보" value={stats.userReports} color="#9b59b6" />
        <StatCard label="활성 제보" value={stats.active} color="#226344" />
      </div>

      {/* 필터 및 새로고침 버튼 */}
      <div className="c-admin-surface-8f530d8b" >
        <div className="c-admin-surface-d1956ddc" >
          <FilterButton
            active={filter === 'all'}
            onClick={() => setFilter('all')}
            label={`전체 (${reports.length})`}
          />
          <FilterButton
            active={filter === 'user_report'}
            onClick={() => setFilter('user_report')}
            label="사용자 제보"
          />
          <FilterButton
            active={filter === 'active'}
            onClick={() => setFilter('active')}
            label="활성"
          />
        </div>

        <button
          onClick={loadAllReports}
          disabled={loading}
          className="c-admin-surface-c7ed4a78" style={{cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1}}
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          <span>새로고침</span>
        </button>
      </div>

      {/* 제보 목록 */}
      {loading ? (
        <div className="c-admin-surface-bcb11c34" >
          <RefreshCw size={32} className="animate-spin c-admin-surface-b2e77590"  />
          <p>로딩 중...</p>
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="c-admin-surface-bcb11c34" >
          <p className="c-admin-surface-7da4e821" >제보된 실종자가 없습니다</p>
        </div>
      ) : (
        <div className="c-admin-surface-cb15a8a5" >
          {filteredReports.map((person) => (
            <ReportCard
              key={person.id}
              person={person}
              onDelete={handleDeleteReport}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface StatCardProps {
  label: string;
  value: number;
  color: string;
}

function StatCard({ label, value, color }: StatCardProps) {
  return (
    <div className="c-admin-surface-01f4e74b" style={{border: `2px solid ${color}`}}>
      <p className="c-admin-surface-e2439b0e" >
        {label}
      </p>
      <p className="c-admin-surface-e630115b" style={{color}}>
        {value}
      </p>
    </div>
  );
}

interface FilterButtonProps {
  active: boolean;
  onClick: () => void;
  label: string;
}

function FilterButton({ active, onClick, label }: FilterButtonProps) {
  return (
    <button
      onClick={onClick}
      className="c-admin-surface-1ec39f9c" style={{backgroundColor: active ? 'var(--portal-navy-800)' : 'white', color: active ? 'white' : 'var(--portal-slate-500)', border: active ? 'none' : '1px solid #ddd', fontWeight: active ? 'bold' : 'normal'}}
    >
      {label}
    </button>
  );
}

interface ReportCardProps {
  person: MissingPerson;
  onDelete: (id: string) => void;
}

function ReportCard({ person, onDelete }: ReportCardProps) {
  return (
    <div className="c-admin-surface-31a063c2" >
      <div className="c-admin-surface-ed310ac0" >
        <div className="c-admin-surface-634a28be" >
          <div className="c-admin-surface-5fecc33e" >
            <h3 className="c-admin-surface-c05a381c" >
              {person.name}
            </h3>
            <span className="c-admin-surface-7518515b" >
              {person.age}세 · {person.gender === 'M' ? '남성' : '여성'}
            </span>
            {person.source === 'user_report' && (
              <span className="c-admin-surface-a1bc7f95" >
                사용자 제보
              </span>
            )}
            {person.status === 'active' && (
              <span className="c-admin-surface-fc62e09a" >
                활성
              </span>
            )}
          </div>

          <div className="c-admin-surface-c1bbec06" >
            <MapPin size={16} />
            <span className="c-admin-surface-05854e51" >{person.location.address}</span>
          </div>

          <div className="c-admin-surface-c1bbec06" >
            <Clock size={16} />
            <span className="c-admin-surface-05854e51" >
              {new Date(person.missingDate).toLocaleDateString('ko-KR', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              })}
            </span>
          </div>

          {person.description && (
            <p className="c-admin-surface-fcaca59b" >
              {person.description}
            </p>
          )}

          {person.reportedBy && (
            <div className="c-admin-surface-7c479f6c" >
              <div className="c-admin-surface-17838d38" >
                <User size={14} />
                <span className="c-admin-surface-5775efad" >
                  제보자: {person.reportedBy.name}
                </span>
              </div>
              <div className="c-admin-surface-17838d38" >
                <Phone size={14} />
                <span className="c-admin-surface-602b118b" >
                  연락처: {person.reportedBy.phone}
                </span>
              </div>
              {person.reportedBy.relation && (
                <p className="c-admin-surface-84d7c1b3" >
                  관계: {person.reportedBy.relation}
                </p>
              )}
              <p className="c-admin-surface-84d7c1b3" >
                제보일: {new Date(person.reportedBy.reportedAt).toLocaleString('ko-KR')}
              </p>
              <p className="c-admin-surface-0286ef85" >
                UID: {person.reportedBy.uid}
              </p>
            </div>
          )}
        </div>

        {/* 삭제 버튼 */}
        {person.source === 'user_report' && (
          <button
            onClick={() => onDelete(person.id)}
            className="c-admin-surface-a7b729da"
            title="제보 삭제"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
