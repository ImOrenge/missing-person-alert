import '../styles/components/legacy-report-lists.css';
import React, { useState, useEffect } from 'react';
import { X, Clock, MapPin, User, Phone, Shield } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { toast } from 'react-toastify';
import { MissingPerson } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function AllReportsModal({ isOpen, onClose }: Props) {
  const [reports, setReports] = useState<MissingPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<'all' | 'active' | 'user_report'>('all');

  useEffect(() => {
    if (isOpen) {
      loadAllReports();
    }
  }, [isOpen]);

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
      console.log('📡 전체 제보 조회:', apiUrl);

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

  const filteredReports = reports.filter(report => {
    if (filter === 'all') return true;
    if (filter === 'active') return report.status === 'active';
    if (filter === 'user_report') return report.source === 'user_report';
    return true;
  });

  if (!isOpen) return null;

  return (
    <div
      className="c-report-list-surface-e545f5de"
      onClick={onClose}
    >
      <div
        className="c-report-list-surface-54fd59e3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="c-report-list-surface-8f530d8b" >
          <div className="c-report-list-surface-f265ed37" >
            <Shield size={28} color="#e74c3c" />
            <h2 className="c-report-list-surface-45d46fd0" >
              전체 제보 관리 (관리자)
            </h2>
          </div>
          <button
            onClick={onClose}
            className="c-report-list-surface-2e6974c0"
          >
            <X size={24} />
          </button>
        </div>

        {/* 필터 버튼 */}
        <div className="c-report-list-surface-49070029" >
          <button
            onClick={() => setFilter('all')}
            className="c-report-list-surface-fff2e1c5" style={{backgroundColor: filter === 'all' ? '#3498db' : '#ecf0f1', color: filter === 'all' ? 'white' : '#7f8c8d', fontWeight: filter === 'all' ? 'bold' : 'normal'}}
          >
            전체 ({reports.length})
          </button>
          <button
            onClick={() => setFilter('user_report')}
            className="c-report-list-surface-fff2e1c5" style={{backgroundColor: filter === 'user_report' ? '#3498db' : '#ecf0f1', color: filter === 'user_report' ? 'white' : '#7f8c8d', fontWeight: filter === 'user_report' ? 'bold' : 'normal'}}
          >
            사용자 제보
          </button>
        </div>

        {loading ? (
          <div className="c-report-list-surface-3b7e01d2" >
            로딩 중...
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="c-report-list-surface-3b7e01d2" >
            <p>제보된 실종자가 없습니다</p>
          </div>
        ) : (
          <div className="c-report-list-surface-cb15a8a5" >
            {filteredReports.map((person) => (
              <div
                key={person.id}
                className="c-report-list-surface-7945e932"
              >
                <div className="c-report-list-surface-ed310ac0" >
                  <div className="c-report-list-surface-634a28be" >
                    <div className="c-report-list-surface-726e5ae6" >
                      <h3 className="c-report-list-surface-4916223b" >{person.name}</h3>
                      <span className="c-report-list-surface-7518515b" >
                        {person.age}세 · {person.gender === 'M' ? '남성' : '여성'}
                      </span>
                      {person.source === 'user_report' && (
                        <span className="c-report-list-surface-95c1f580" >
                          사용자 제보
                        </span>
                      )}
                    </div>

                    <div className="c-report-list-surface-3afe1fec" >
                      <MapPin size={16} />
                      <span className="c-report-list-surface-05854e51" >{person.location.address}</span>
                    </div>

                    <div className="c-report-list-surface-3afe1fec" >
                      <Clock size={16} />
                      <span className="c-report-list-surface-05854e51" >
                        {new Date(person.missingDate).toLocaleDateString('ko-KR', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric'
                        })}
                      </span>
                    </div>

                    {person.description && (
                      <p className="c-report-list-surface-32afd455" >
                        {person.description}
                      </p>
                    )}

                    {person.reportedBy && (
                      <div className="c-report-list-surface-0820d21d" >
                        <div className="c-report-list-surface-1a0e0b19" >
                          <User size={14} />
                          <span className="c-report-list-surface-5775efad" >
                            제보자: {person.reportedBy.name}
                          </span>
                        </div>
                        <div className="c-report-list-surface-1a0e0b19" >
                          <Phone size={14} />
                          <span className="c-report-list-surface-602b118b" >
                            연락처: {person.reportedBy.phone}
                          </span>
                        </div>
                        {person.reportedBy.relation && (
                          <p className="c-report-list-surface-f6061f4b" >
                            관계: {person.reportedBy.relation}
                          </p>
                        )}
                        <p className="c-report-list-surface-f6061f4b" >
                          제보일: {new Date(person.reportedBy.reportedAt).toLocaleString('ko-KR')}
                        </p>
                        <p className="c-report-list-surface-cfa1c5ec" >
                          UID: {person.reportedBy.uid}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
