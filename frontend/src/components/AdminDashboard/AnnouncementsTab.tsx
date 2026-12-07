import '../../styles/components/admin-surfaces.css';
import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Eye, EyeOff, AlertTriangle, Info } from 'lucide-react';
import { toast } from 'react-toastify';
import {
  getAllAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  toggleAnnouncementActive
} from '../../services/announcementService';
import type { Announcement, AnnouncementDisplayType } from '../../types/announcement';

export default function AnnouncementsTab() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);

  useEffect(() => {
    loadAnnouncements();
  }, []);

  const loadAnnouncements = async () => {
    setLoading(true);
    const data = await getAllAnnouncements();
    setAnnouncements(data);
    setLoading(false);
  };

  const handleCreate = () => {
    setEditingAnnouncement(null);
    setShowCreateModal(true);
  };

  const handleEdit = (announcement: Announcement) => {
    setEditingAnnouncement(announcement);
    setShowCreateModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('이 공지사항을 삭제하시겠습니까?')) {
      return;
    }

    const result = await deleteAnnouncement(id);
    if (result.success) {
      toast.success('공지사항이 삭제되었습니다');
      loadAnnouncements();
    } else {
      toast.error(result.error || '삭제에 실패했습니다');
    }
  };

  const handleToggleActive = async (id: string, currentActive: boolean) => {
    const result = await toggleAnnouncementActive(id, !currentActive);
    if (result.success) {
      toast.success(currentActive ? '공지사항이 비활성화되었습니다' : '공지사항이 활성화되었습니다');
      loadAnnouncements();
    } else {
      toast.error(result.error || '상태 변경에 실패했습니다');
    }
  };

  if (loading) {
    return (
      <div className="c-admin-surface-44d2e734" >
        <p className="c-admin-surface-5f0b0fa3" >공지사항을 불러오는 중...</p>
      </div>
    );
  }

  return (
    <div>
      {/* 헤더 */}
      <div className="c-admin-surface-8f530d8b" >
        <div>
          <h3 className="c-admin-surface-f9580bc5" >공지사항 관리</h3>
          <p className="c-admin-surface-f94757e5" >
            총 {announcements.length}개의 공지사항
          </p>
        </div>
        <button
          onClick={handleCreate}
          className="c-admin-surface-25856141"
        >
          <Plus size={18} />
          새 공지사항
        </button>
      </div>

      {/* 공지사항 목록 */}
      {announcements.length === 0 ? (
        <div className="c-admin-surface-a7c923d1" >
          <Info size={48} color="var(--portal-slate-500)" className="c-admin-surface-29b7980a"  />
          <p className="c-admin-surface-3c80d66e" >
            등록된 공지사항이 없습니다
          </p>
          <p className="c-admin-surface-6eec465c" >
            새 공지사항 버튼을 클릭하여 공지를 추가하세요
          </p>
        </div>
      ) : (
        <div className="c-admin-surface-a4aea48c" >
          {announcements.map((announcement) => (
            <AnnouncementCard
              key={announcement.id}
              announcement={announcement}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onToggleActive={handleToggleActive}
            />
          ))}
        </div>
      )}

      {/* 생성/수정 모달 */}
      {showCreateModal && (
        <AnnouncementModal
          announcement={editingAnnouncement}
          onClose={() => {
            setShowCreateModal(false);
            setEditingAnnouncement(null);
          }}
          onSuccess={() => {
            setShowCreateModal(false);
            setEditingAnnouncement(null);
            loadAnnouncements();
          }}
        />
      )}
    </div>
  );
}

interface AnnouncementCardProps {
  announcement: Announcement;
  onEdit: (announcement: Announcement) => void;
  onDelete: (id: string) => void;
  onToggleActive: (id: string, currentActive: boolean) => void;
}

function AnnouncementCard({ announcement, onEdit, onDelete, onToggleActive }: AnnouncementCardProps) {
  const isWarning = announcement.type === 'warning';

  return (
    <div className="c-admin-surface-57d1fd62" >
      {/* 타입 아이콘 */}
      <div className="c-admin-surface-59a62059" style={{backgroundColor: isWarning ? '#fff3cd' : '#d1ecf1'}}>
        {isWarning ? (
          <AlertTriangle size={24} color="#856404" />
        ) : (
          <Info size={24} color="#0c5460" />
        )}
      </div>

      {/* 내용 */}
      <div className="c-admin-surface-634a28be" >
        <div className="c-admin-surface-e23d3b45" >
          <span className="c-admin-surface-9ddbaae5" style={{backgroundColor: isWarning ? '#ffc107' : '#17a2b8'}}>
            {isWarning ? '경고' : '정보'}
          </span>
          <span className="c-admin-surface-9ddbaae5" style={{backgroundColor: announcement.active ? '#28a745' : '#6c757d'}}>
            {announcement.active ? '활성' : '비활성'}
          </span>
          <span className="c-admin-surface-9ddbaae5" style={{backgroundColor: announcement.displayType === 'popup' ? '#9b59b6' : announcement.displayType === 'both' ? '#8a5200' : 'var(--portal-navy-800)'}}>
            {announcement.displayType === 'banner' ? '배너' : announcement.displayType === 'popup' ? '팝업' : '배너+팝업'}
          </span>
          <span className="c-admin-surface-7518515b" >
            우선순위: {announcement.priority}
          </span>
        </div>
        <p className="c-admin-surface-eebf0c8b" >
          {announcement.text}
        </p>
        <p className="c-admin-surface-f94757e5" >
          작성일: {announcement.createdAt.toDate().toLocaleString('ko-KR')}
        </p>
      </div>

      {/* 액션 버튼 */}
      <div className="c-admin-surface-b9b7b537" >
        <button
          onClick={() => onToggleActive(announcement.id, announcement.active)}
          className="c-admin-surface-cfb78380" style={{backgroundColor: announcement.active ? '#ffc107' : '#28a745'}}
          title={announcement.active ? '비활성화' : '활성화'}
        >
          {announcement.active ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
        <button
          onClick={() => onEdit(announcement)}
          className="c-admin-surface-54e3c4df"
          title="수정"
        >
          <Edit2 size={14} />
        </button>
        <button
          onClick={() => onDelete(announcement.id)}
          className="c-admin-surface-35ec9342"
          title="삭제"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

interface AnnouncementModalProps {
  announcement: Announcement | null;
  onClose: () => void;
  onSuccess: () => void;
}

function AnnouncementModal({ announcement, onClose, onSuccess }: AnnouncementModalProps) {
  const [text, setText] = useState(announcement?.text || '');
  const [type, setType] = useState<'info' | 'warning'>(announcement?.type || 'info');
  const [displayType, setDisplayType] = useState<AnnouncementDisplayType>(announcement?.displayType || 'banner');
  const [active, setActive] = useState(announcement?.active ?? true);
  const [priority, setPriority] = useState(announcement?.priority || 999);
  const [popupTitle, setPopupTitle] = useState(announcement?.popupTitle || '');
  const [popupButtonText, setPopupButtonText] = useState(announcement?.popupButtonText || '확인');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!text.trim()) {
      toast.error('공지사항 내용을 입력하세요');
      return;
    }

    setSubmitting(true);

    try {
      if (announcement) {
        // 수정
        const result = await updateAnnouncement(announcement.id, {
          text,
          type,
          displayType,
          active,
          priority,
          popupTitle: popupTitle || undefined,
          popupButtonText: popupButtonText || undefined
        });

        if (result.success) {
          toast.success('공지사항이 수정되었습니다');
          onSuccess();
        } else {
          toast.error(result.error || '수정에 실패했습니다');
        }
      } else {
        // 생성
        const result = await createAnnouncement({
          text,
          type,
          displayType,
          active,
          priority,
          popupTitle: popupTitle || undefined,
          popupButtonText: popupButtonText || undefined
        });

        if (result.success) {
          toast.success('공지사항이 생성되었습니다');
          onSuccess();
        } else {
          toast.error(result.error || '생성에 실패했습니다');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="c-admin-surface-ec1609b8"
      onClick={onClose}
    >
      <div
        className="c-admin-surface-ae43c900"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="c-admin-surface-dc3f9302" >
          {announcement ? '공지사항 수정' : '새 공지사항 작성'}
        </h3>

        <form onSubmit={handleSubmit}>
          {/* 공지 내용 */}
          <div className="c-admin-surface-29b7980a" >
            <label className="c-admin-surface-2d1bff8b" >
              공지 내용 *
            </label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="공지사항 내용을 입력하세요"
              rows={4}
              className="c-admin-surface-e389de09"
              required
            />
          </div>

          {/* 타입 선택 */}
          <div className="c-admin-surface-29b7980a" >
            <label className="c-admin-surface-2d1bff8b" >
              타입 *
            </label>
            <div className="c-admin-surface-8f624a55" >
              <label className="c-admin-surface-a6f65e4a" >
                <input
                  type="radio"
                  name="type"
                  value="info"
                  checked={type === 'info'}
                  onChange={(e) => setType('info')}
                />
                <Info size={16} color="#17a2b8" />
                <span>정보</span>
              </label>
              <label className="c-admin-surface-a6f65e4a" >
                <input
                  type="radio"
                  name="type"
                  value="warning"
                  checked={type === 'warning'}
                  onChange={(e) => setType('warning')}
                />
                <AlertTriangle size={16} color="#ffc107" />
                <span>경고</span>
              </label>
            </div>
          </div>

          {/* 표시 방식 선택 */}
          <div className="c-admin-surface-29b7980a" >
            <label className="c-admin-surface-2d1bff8b" >
              표시 방식 *
            </label>
            <div className="c-admin-surface-69ac017e" >
              <label className="c-admin-surface-a6f65e4a" >
                <input
                  type="radio"
                  name="displayType"
                  value="banner"
                  checked={displayType === 'banner'}
                  onChange={(e) => setDisplayType('banner')}
                />
                <span>배너만 (하단 슬라이드 배너)</span>
              </label>
              <label className="c-admin-surface-a6f65e4a" >
                <input
                  type="radio"
                  name="displayType"
                  value="popup"
                  checked={displayType === 'popup'}
                  onChange={(e) => setDisplayType('popup')}
                />
                <span>팝업만 (중앙 팝업 창)</span>
              </label>
              <label className="c-admin-surface-a6f65e4a" >
                <input
                  type="radio"
                  name="displayType"
                  value="both"
                  checked={displayType === 'both'}
                  onChange={(e) => setDisplayType('both')}
                />
                <span>배너 + 팝업 (둘 다 표시)</span>
              </label>
            </div>
          </div>

          {/* 팝업 전용 옵션 */}
          {(displayType === 'popup' || displayType === 'both') && (
            <>
              <div className="c-admin-surface-29b7980a" >
                <label className="c-admin-surface-2d1bff8b" >
                  팝업 제목 (선택사항)
                </label>
                <input
                  type="text"
                  value={popupTitle}
                  onChange={(e) => setPopupTitle(e.target.value)}
                  placeholder="미입력 시 기본 제목 사용"
                  className="c-admin-surface-309d4075"
                />
              </div>

              <div className="c-admin-surface-29b7980a" >
                <label className="c-admin-surface-2d1bff8b" >
                  팝업 버튼 텍스트
                </label>
                <input
                  type="text"
                  value={popupButtonText}
                  onChange={(e) => setPopupButtonText(e.target.value)}
                  placeholder="확인"
                  className="c-admin-surface-309d4075"
                />
              </div>
            </>
          )}

          {/* 우선순위 */}
          <div className="c-admin-surface-29b7980a" >
            <label className="c-admin-surface-2d1bff8b" >
              우선순위 (낮을수록 먼저 표시)
            </label>
            <input
              type="number"
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value))}
              min={1}
              className="c-admin-surface-309d4075"
            />
          </div>

          {/* 활성화 여부 */}
          <div className="c-admin-surface-eb473949" >
            <label className="c-admin-surface-a6f65e4a" >
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />
              <span className="c-admin-surface-8dbc0bd5" >활성화 (체크 시 바로 사용자에게 표시)</span>
            </label>
          </div>

          {/* 버튼 */}
          <div className="c-admin-surface-a8904c7c" >
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="c-admin-surface-dea78218" style={{cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.6 : 1}}
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="c-admin-surface-bc3fd705" style={{cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.6 : 1}}
            >
              {submitting ? '처리 중...' : (announcement ? '수정' : '생성')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
