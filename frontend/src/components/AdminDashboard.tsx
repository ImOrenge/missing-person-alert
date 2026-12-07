import { AdminSyncStatus } from '../features/sync/OfficialSyncStatus';
import '../styles/components/admin-surfaces.css';
import React, { useState } from 'react';
import { X, Shield, Users, BarChart3, Bell, AlertTriangle, Search } from 'lucide-react';
import UserManagementTab from './AdminDashboard/UserManagementTab';
import StatisticsTab from './AdminDashboard/StatisticsTab';
import AnnouncementsTab from './AdminDashboard/AnnouncementsTab';
import CommentReportsTab from './AdminDashboard/CommentReportsTab';
import SeoMetricsTab from '../features/admin/seo/SeoMetricsTab';
import CommunityNewsAdmin from '../features/community-news/CommunityNewsAdmin';
import DisplayOperations from '../features/admin/DisplayOperations';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isPage?: boolean;
}

type TabType = 'users' | 'statistics' | 'seoMetrics' | 'announcements' | 'commentReports' | 'communityNews' | 'display';

export default function AdminDashboard({ isOpen, onClose, isPage = false }: Props) {
  const [activeTab, setActiveTab] = useState<TabType>('users');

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
        className="c-admin-dashboard c-admin-surface-de976247" style={{ maxWidth: isPage ? 'none' : '1200px', maxHeight: isPage ? undefined : '90vh', overflow: isPage ? 'visible' : 'hidden',  border: isPage ? '1px solid #e2e8f0' : undefined}}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="c-admin-surface-f93fbb39" >
          <div className="c-admin-surface-b264e9d1" >
            <Shield size={32} color="#b42318" />
            <div>
              <h2 className="c-admin-surface-80c4d817" >
                관리자 대시보드
              </h2>
              <p className="c-admin-surface-f94757e5" >
                실종자 시스템 관리 콘솔
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="관리자 대시보드 닫기"
            hidden={isPage}
            onClick={onClose}
            className="c-admin-surface-35b777fd"
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f0f0f0'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            <X size={24} />
          </button>
        </div>

        <AdminSyncStatus />

        {/* 탭 네비게이션 */}
        <div role="tablist" aria-label="관리자 대시보드 메뉴" className="c-admin-surface-e2f066ce" >
          <TabButton
            tabId="users"
            active={activeTab === 'users'}
            onClick={() => setActiveTab('users')}
            icon={<Users size={18} />}
            label="유저 관리"
          />
          <TabButton
            tabId="statistics"
            active={activeTab === 'statistics'}
            onClick={() => setActiveTab('statistics')}
            icon={<BarChart3 size={18} />}
            label="통계"
          />
          <TabButton
            tabId="seoMetrics"
            active={activeTab === 'seoMetrics'}
            onClick={() => setActiveTab('seoMetrics')}
            icon={<Search size={18} />}
            label="검색 전환"
          />
          <TabButton
            tabId="announcements"
            active={activeTab === 'announcements'}
            onClick={() => setActiveTab('announcements')}
            icon={<Bell size={18} />}
            label="공지사항"
          />
          <TabButton
            tabId="commentReports"
            active={activeTab === 'commentReports'}
            onClick={() => setActiveTab('commentReports')}
            icon={<AlertTriangle size={18} />}
            label="댓글 신고"
          />
          <TabButton tabId="communityNews" active={activeTab === 'communityNews'}
            onClick={() => setActiveTab('communityNews')} icon={<Search size={18} />} label="커뮤니티 소식" />
          <TabButton tabId="display" active={activeTab === 'display'}
            onClick={() => setActiveTab('display')} icon={<Shield size={18} />} label="외부 게시 관리" />
        </div>

        {/* 탭 콘텐츠 */}
        <div
          id={`admin-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`admin-tab-${activeTab}`}
          className="c-admin-surface-37caf3da"
        >
          {activeTab === 'users' && <UserManagementTab />}
          {activeTab === 'statistics' && <StatisticsTab />}
          {activeTab === 'seoMetrics' && <SeoMetricsTab />}
          {activeTab === 'announcements' && <AnnouncementsTab />}
          {activeTab === 'commentReports' && <CommentReportsTab />}
          {activeTab === 'communityNews' && <CommunityNewsAdmin />}
          {activeTab === 'display' && <DisplayOperations />}
        </div>
      </div>
    </div>
  );
}

interface TabButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  tabId: TabType;
}

function TabButton({ active, onClick, icon, label, tabId }: TabButtonProps) {
  return (
    <button
      id={`admin-tab-${tabId}`}
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={`admin-panel-${tabId}`}
      onClick={onClick}
      className="c-admin-tab c-admin-surface-2ec54aa3" data-active={active}
      onMouseEnter={(e) => {
        if (!active) {
          e.currentTarget.style.backgroundColor = '#f0f0f0';
        }
      }}
      onMouseLeave={(e) => {
        if (!active) {
          e.currentTarget.style.backgroundColor = 'transparent';
        }
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
