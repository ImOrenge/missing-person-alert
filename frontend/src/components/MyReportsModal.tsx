import '../styles/components/legacy-report-lists.css';
import React, { useState, useEffect } from 'react';
import { X, Clock, MapPin, Trash2 } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { toast } from 'react-toastify';
import { MissingPerson } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isPage?: boolean;
}

export default function MyReportsModal({ isOpen, onClose, isPage = false }: Props) {
  const [reports, setReports] = useState<MissingPerson[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadMyReports();
    }
  }, [isOpen]);

  const loadMyReports = async () => {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      toast.error('로그인이 필요합니다');
      return;
    }

    try {
      setLoading(true);
      const token = await user.getIdToken();
      const apiUrl = `${process.env.REACT_APP_API_URL || ''}/api/reports/my?uid=${user.uid}`;
      console.log('📡 제보 기록 조회:', apiUrl);

      const response = await fetch(apiUrl, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        // 응답이 실패한 경우, JSON 파싱 전에 먼저 확인
        let errorMessage = '제보 기록 조회에 실패했습니다';
        try {
          const data = await response.json();
          errorMessage = data.error || errorMessage;
        } catch (e) {
          // JSON 파싱 실패 시 기본 메시지 사용
          console.error('응답이 JSON 형식이 아닙니다:', e);
        }
        throw new Error(errorMessage);
      }

      const data = await response.json();

      setReports(data.reports || []);
    } catch (error: any) {
      console.error('제보 기록 조회 실패:', error);
      toast.error(error.message || '제보 기록 조회 중 오류가 발생했습니다');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('정말 이 제보를 삭제하시겠습니까?')) {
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
      const apiUrl = `${process.env.REACT_APP_API_URL || ''}/api/reports/${id}`;
      const response = await fetch(apiUrl, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ uid: user.uid })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '제보 삭제에 실패했습니다');
      }

      toast.success('제보가 삭제되었습니다');
      setReports(reports.filter(r => r.id !== id));
    } catch (error: any) {
      console.error('제보 삭제 실패:', error);
      toast.error(error.message || '제보 삭제 중 오류가 발생했습니다');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: isPage ? 'static' : 'fixed',
        top: isPage ? undefined : 0,
        left: isPage ? undefined : 0,
        right: isPage ? undefined : 0,
        bottom: isPage ? undefined : 0,
        backgroundColor: isPage ? 'transparent' : 'rgba(0, 0, 0, 0.7)',
        display: isPage ? 'block' : 'flex',
        alignItems: isPage ? undefined : 'center',
        justifyContent: isPage ? undefined : 'center',
        zIndex: isPage ? undefined : 2000,
        padding: isPage ? 0 : '20px'
      }}
      onClick={isPage ? undefined : onClose}
    >
      <div
        className="c-report-list-surface-21f9ae57" style={{ padding: isPage ? '24px' : '30px', maxWidth: isPage ? 'none' : '800px', maxHeight: isPage ? undefined : '90vh', overflowY: isPage ? undefined : 'auto',  border: isPage ? '1px solid #e2e8f0' : undefined}}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="c-report-list-surface-8f530d8b" >
          <h2 className="c-report-list-surface-45d46fd0" >내 제보 기록</h2>
          <button
            onClick={onClose}
            className="c-report-list-surface-2e6974c0"
          >
            <X size={24} />
          </button>
        </div>

        {loading ? (
          <div className="c-report-list-surface-3b7e01d2" >
            로딩 중...
          </div>
        ) : reports.length === 0 ? (
          <div className="c-report-list-surface-3b7e01d2" >
            <p>제보한 실종자가 없습니다</p>
          </div>
        ) : (
          <div className="c-report-list-surface-cb15a8a5" >
            {reports.map((person) => (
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
                      <div className="c-report-list-surface-b7fe5e5e" >
                        <p className="c-report-list-surface-926b71ca" >
                          제보자: {person.reportedBy.name} ({person.reportedBy.phone})
                          {person.reportedBy.relation && ` · ${person.reportedBy.relation}`}
                        </p>
                        <p className="c-report-list-surface-7fa3114f" >
                          제보일: {new Date(person.reportedBy.reportedAt).toLocaleString('ko-KR')}
                        </p>
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => handleDelete(person.id)}
                    className="c-report-list-surface-79c1b563"
                    title="제보 삭제"
                  >
                    <Trash2 size={14} />
                    삭제
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
