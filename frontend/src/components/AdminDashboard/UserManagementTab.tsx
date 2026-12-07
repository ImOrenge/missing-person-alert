import '../../styles/components/admin-surfaces.css';
import React, { useState, useEffect } from 'react';
import { Users, Mail, Phone, Calendar, Shield, Search, RefreshCw, Ban, CheckCircle } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { toast } from 'react-toastify';

interface UserInfo {
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  displayName: string | null;
  createdAt: string;
  lastSignInTime: string | null;
  isAdmin: boolean;
  reportCount: number;
  disabled: boolean;
}

export default function UserManagementTab() {
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      toast.error('로그인이 필요합니다');
      return;
    }

    try {
      setLoading(true);
      const token = await user.getIdToken();
      const apiUrl = `${process.env.REACT_APP_API_URL || ''}/api/admin/users`;

      const response = await fetch(apiUrl, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '유저 목록 조회에 실패했습니다');
      }

      setUsers(data.users || []);
    } catch (error: any) {
      console.error('유저 목록 조회 실패:', error);
      toast.error(error.message || '유저 목록 조회 중 오류가 발생했습니다');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleUserStatus = async (uid: string, currentStatus: boolean) => {
    const action = currentStatus ? '활성화' : '비활성화';
    if (!window.confirm(`이 사용자를 ${action}하시겠습니까?`)) {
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
      const apiUrl = `${process.env.REACT_APP_API_URL || ''}/api/admin/users/${uid}/toggle-status`;

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ disable: !currentStatus })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `사용자 ${action}에 실패했습니다`);
      }

      toast.success(`사용자가 ${action}되었습니다`);
      loadUsers(); // 목록 새로고침
    } catch (error: any) {
      console.error('사용자 상태 변경 실패:', error);
      toast.error(error.message || '사용자 상태 변경 중 오류가 발생했습니다');
    }
  };

  const filteredUsers = users.filter(user => {
    const query = searchQuery.toLowerCase();
    return (
      user.email?.toLowerCase().includes(query) ||
      user.phoneNumber?.includes(query) ||
      user.displayName?.toLowerCase().includes(query) ||
      user.uid.toLowerCase().includes(query)
    );
  });

  const stats = {
    total: users.length,
    active: users.filter(u => !u.disabled).length,
    disabled: users.filter(u => u.disabled).length,
    withReports: users.filter(u => u.reportCount > 0).length
  };

  return (
    <div>
      {/* 통계 카드 */}
      <div className="c-admin-surface-9d50294b" >
        <StatCard label="전체 사용자" value={stats.total} color="var(--portal-navy-800)" />
        <StatCard label="활성 사용자" value={stats.active} color="#226344" />
        <StatCard label="비활성" value={stats.disabled} color="#b42318" />
        <StatCard label="제보자" value={stats.withReports} color="#9b59b6" />
      </div>

      {/* 검색 및 새로고침 */}
      <div className="c-admin-surface-49070029" >
        <div className="c-admin-surface-97272214" >
          <Search
            size={18}
            className="c-admin-surface-02e6a17f"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="이메일, 전화번호, 이름, UID로 검색..."
            className="c-admin-surface-1fa5aac2"
          />
        </div>
        <button
          onClick={loadUsers}
          disabled={loading}
          className="c-admin-surface-237daddc" style={{cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1}}
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          <span>새로고침</span>
        </button>
      </div>

      {/* 유저 목록 */}
      {loading ? (
        <div className="c-admin-surface-bcb11c34" >
          <RefreshCw size={32} className="animate-spin c-admin-surface-b2e77590"  />
          <p>로딩 중...</p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="c-admin-surface-bcb11c34" >
          <Users size={48} className="c-admin-surface-ae8e4abf"  />
          <p className="c-admin-surface-7da4e821" >
            {searchQuery ? '검색 결과가 없습니다' : '등록된 사용자가 없습니다'}
          </p>
        </div>
      ) : (
        <div className="c-admin-surface-71ddf760" >
          <table className="c-admin-surface-b468078e" >
            <thead>
              <tr className="c-admin-surface-a23b95c7" >
                <th className="c-admin-surface-ec8924c8" >사용자</th>
                <th className="c-admin-surface-ec8924c8" >연락처</th>
                <th className="c-admin-surface-ec8924c8" >가입일</th>
                <th className="c-admin-surface-a75b91b7" >제보수</th>
                <th className="c-admin-surface-a75b91b7" >상태</th>
                <th className="c-admin-surface-a75b91b7" >관리</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user, index) => (
                <tr
                  key={user.uid}
                  style={{
                    borderBottom: index < filteredUsers.length - 1 ? '1px solid #f0f0f0' : 'none',
                    backgroundColor: user.disabled ? '#fff5f5' : 'white'
                  }}
                >
                  <td className="c-admin-surface-c741527e" >
                    <div>
                      <div className="c-admin-surface-e23d3b45" >
                        {user.isAdmin && <Shield size={14} color="#fbbf24" />}
                        <span className="c-admin-surface-c13476c8" >
                          {user.displayName || '이름 없음'}
                        </span>
                      </div>
                      <div className="c-admin-surface-a95f0262" >
                        <Mail size={12} color="var(--portal-slate-500)" />
                        <span className="c-admin-surface-7518515b" >
                          {user.email || 'N/A'}
                        </span>
                      </div>
                      <div className="c-admin-surface-5c3ac05b" >
                        {user.uid}
                      </div>
                    </div>
                  </td>
                  <td className="c-admin-surface-c741527e" >
                    {user.phoneNumber ? (
                      <div className="c-admin-surface-a95f0262" >
                        <Phone size={14} color="var(--portal-slate-500)" />
                        <span className="c-admin-surface-7518515b" >{user.phoneNumber}</span>
                      </div>
                    ) : (
                      <span className="c-admin-surface-ccab395a" >N/A</span>
                    )}
                  </td>
                  <td className="c-admin-surface-c741527e" >
                    <div className="c-admin-surface-a95f0262" >
                      <Calendar size={14} color="var(--portal-slate-500)" />
                      <span className="c-admin-surface-7518515b" >
                        {new Date(user.createdAt).toLocaleDateString('ko-KR')}
                      </span>
                    </div>
                    {user.lastSignInTime && (
                      <div className="c-admin-surface-a8c6ed70" >
                        최근: {new Date(user.lastSignInTime).toLocaleDateString('ko-KR')}
                      </div>
                    )}
                  </td>
                  <td className="c-admin-surface-635c8a8c" >
                    <span className="c-admin-surface-8d8d0389" style={{backgroundColor: user.reportCount > 0 ? '#e8f5e9' : '#f5f5f5', color: user.reportCount > 0 ? '#226344' : 'var(--portal-slate-500)'}}>
                      {user.reportCount}
                    </span>
                  </td>
                  <td className="c-admin-surface-635c8a8c" >
                    {user.disabled ? (
                      <span className="c-admin-surface-73d7ec56" >
                        <Ban size={12} />
                        비활성
                      </span>
                    ) : (
                      <span className="c-admin-surface-bf20c599" >
                        <CheckCircle size={12} />
                        활성
                      </span>
                    )}
                  </td>
                  <td className="c-admin-surface-635c8a8c" >
                    <button
                      onClick={() => handleToggleUserStatus(user.uid, user.disabled)}
                      className="c-admin-surface-e14cca60" style={{backgroundColor: user.disabled ? '#226344' : '#b42318'}}
                    >
                      {user.disabled ? '활성화' : '비활성화'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
    <div className="c-admin-surface-4785209b" style={{border: `2px solid ${color}`}}>
      <p className="c-admin-surface-47f809bf" >
        {label}
      </p>
      <p className="c-admin-surface-62d8db57" style={{color}}>
        {value}
      </p>
    </div>
  );
}
