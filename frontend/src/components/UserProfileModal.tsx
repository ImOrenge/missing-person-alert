import { useDialogFocus } from '../hooks/useDialogFocus';
import '../styles/components/profile-details.css';
import React, { useState, useEffect } from 'react';
import { X, User, Mail, Phone, Calendar, Shield, AlertCircle, CheckCircle, Edit2, Save, Bell, BellOff } from 'lucide-react';
import { getAuth, updateProfile, type User as FirebaseUser } from 'firebase/auth';
import { toast } from 'react-toastify';
import { PhoneAuthModal } from './PhoneAuthModal';
import { deleteCurrentAccount } from '../services/firebase';
import { usePushNotifications } from '../hooks/usePushNotifications';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isPage?: boolean;
}

export default function UserProfileModal({ isOpen, onClose, isPage = false }: Props) {
  const [user, setUser] = useState<any>(null);
  const [displayName, setDisplayName] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showPhoneAuth, setShowPhoneAuth] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const firebaseUser = (user as FirebaseUser | null) ?? null;
  const {
    status: pushStatus,
    permission: pushPermission,
    optedOut: pushOptedOut,
    isProcessing: isPushProcessing,
    enablePush: enablePushSetting,
    disablePush: disablePushSetting
  } = usePushNotifications(firebaseUser);

  useEffect(() => {
    if (isOpen) {
      const auth = getAuth();
      const currentUser = auth.currentUser;
      if (currentUser) {
        setUser(currentUser);
        setDisplayName(currentUser.displayName || '');

        // 전화번호 인증 필요 여부 확인
        const hasPhoneNumber = !!currentUser.phoneNumber;
        setNeedsVerification(!hasPhoneNumber);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setIsEditing(false);
      setIsSaving(false);
      setShowPhoneAuth(false);
      setShowDeleteConfirm(false);
      setDeleteConfirmText('');
      setIsDeleting(false);
    }
  }, [isOpen]);

  const handleSaveProfile = async () => {
    const auth = getAuth();
    const currentUser = auth.currentUser;

    if (!currentUser) {
      toast.error('로그인이 필요합니다');
      return;
    }

    try {
      setIsSaving(true);

      await updateProfile(currentUser, {
        displayName: displayName.trim() || null
      });

      // 사용자 정보 새로고침
      await currentUser.reload();
      setUser(auth.currentUser);

      toast.success('프로필이 업데이트되었습니다');
      setIsEditing(false);
    } catch (error: any) {
      console.error('프로필 업데이트 실패:', error);
      toast.error('프로필 업데이트 중 오류가 발생했습니다');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePhoneAuthSuccess = () => {
    const auth = getAuth();
    const currentUser = auth.currentUser;

    if (currentUser) {
      setUser(currentUser);
      setNeedsVerification(!currentUser.phoneNumber);
    }

    setShowPhoneAuth(false);
    toast.success('전화번호 인증이 완료되었습니다!');
  };

  const pushStatusConfig = (() => {
    switch (pushStatus) {
      case 'enabled':
        return { label: '알림 사용 중', color: '#166534', background: '#dcfce7', icon: <Bell size={14} color="#166534" /> };
      case 'prompt':
        return { label: '권한 요청 필요', color: '#1d4ed8', background: '#dbeafe', icon: <Bell size={14} color="#1d4ed8" /> };
      case 'off':
        return { label: '알림 꺼짐', color: '#92400e', background: '#fef3c7', icon: <BellOff size={14} color="#92400e" /> };
      case 'blocked':
        return { label: '브라우저에서 차단됨', color: '#b91c1c', background: '#fee2e2', icon: <BellOff size={14} color="#b91c1c" /> };
      case 'unsupported':
      default:
        return { label: '지원되지 않음', color: '#4b5563', background: '#e5e7eb', icon: <BellOff size={14} color="#4b5563" /> };
    }
  })();

  const pushStatusMessage = (() => {
    switch (pushStatus) {
      case 'enabled':
        return '실시간 실종자 알림을 받을 준비가 완료되었습니다.';
      case 'prompt':
        return '아직 알림 권한을 허용하지 않았습니다. 아래 버튼으로 알림을 켜주세요.';
      case 'off':
        return '사용자 설정으로 알림이 꺼져 있습니다. 다시 알림을 받고 싶다면 알림 켜기 버튼을 눌러주세요.';
      case 'blocked':
        return '브라우저에서 알림이 차단되어 있습니다. 아래 안내를 따라 권한을 다시 허용한 뒤 알림을 켜주세요.';
      case 'unsupported':
      default:
        return '현재 사용 중인 브라우저 또는 기기에서는 웹 푸시 알림을 지원하지 않습니다.';
    }
  })();

  const handleEnablePushNotifications = async () => {
    if (pushStatus === 'unsupported') {
      toast.error('이 브라우저에서는 푸시 알림을 지원하지 않습니다.');
      return;
    }

    try {
      const result = await enablePushSetting();
      if (result.status === 'enabled') {
        toast.success('푸시 알림을 활성화했습니다.');
      } else if (result.status === 'blocked') {
        toast.warning('브라우저 알림이 차단되어 있습니다. 안내에 따라 권한을 허용한 뒤 다시 시도해주세요.');
      }
    } catch (error: any) {
      console.error('푸시 알림 활성화 실패:', error);
      toast.error(error?.message || '푸시 알림 활성화에 실패했습니다.');
    }
  };

  const handleDisablePushNotifications = async () => {
    try {
      const result = await disablePushSetting();
      if (result.status === 'off') {
        toast.info('푸시 알림을 비활성화했습니다.');
      }
    } catch (error: any) {
      console.error('푸시 알림 비활성화 실패:', error);
      toast.error(error?.message || '푸시 알림 비활성화에 실패했습니다.');
    }
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);

    const result = await deleteCurrentAccount();

    if (result.success) {
      toast.success('계정이 삭제되었습니다. 이용해 주셔서 감사합니다.');
      setIsDeleting(false);
      setShowDeleteConfirm(false);
      setDeleteConfirmText('');
      onClose();
      return;
    }

    if (result.requiresRecentLogin) {
      toast.error('보안을 위해 최근에 다시 로그인한 뒤 탈퇴를 진행해주세요');
    } else {
      toast.error(result.message || '계정을 삭제할 수 없습니다');
    }

    setIsDeleting(false);
  };

  const profileDialogRef = useDialogFocus(isOpen && Boolean(user) && !isPage && !showPhoneAuth && !showDeleteConfirm, onClose);
  const deleteDialogRef = useDialogFocus(isOpen && showDeleteConfirm, () => { if (!isDeleting) { setShowDeleteConfirm(false); setDeleteConfirmText(''); } });
  if (!isOpen || !user) return null;

  const getProviderName = (providerId: string) => {
    switch (providerId) {
      case 'google.com':
        return 'Google';
      case 'facebook.com':
        return 'Facebook';
      case 'twitter.com':
        return 'Twitter';
      case 'github.com':
        return 'GitHub';
      case 'phone':
        return '전화번호';
      case 'password':
        return '이메일/비밀번호';
      default:
        return providerId;
    }
  };

  const providers = user.providerData?.map((p: any) => getProviderName(p.providerId)) || [];

  return (
    <>
      <div className="c-profile-overlay" data-layout={isPage ? 'page' : 'dialog'} hidden={showPhoneAuth}
        onClick={isPage ? undefined : onClose}
      >
        <div
          className="c-profile-details" data-layout={isPage ? 'page' : 'dialog'} ref={profileDialogRef} role={isPage ? undefined : 'dialog'} aria-modal={isPage ? undefined : true} aria-label={isPage ? undefined : '내 프로필'} tabIndex={isPage ? undefined : -1}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 헤더 */}
          <div className="c-profile-surface-02a4f40e" hidden={isPage}>
            <div className="c-profile-surface-b264e9d1" >
              <User size={28} color="#3498db" />
              <h2 className="c-profile-surface-45d46fd0" >
                내 프로필
              </h2>
            </div>
            <button
              onClick={onClose}
              className="c-profile-surface-2e6974c0"
            >
              <X size={24} />
            </button>
          </div>

          {/* 인증 필요 알림 */}
          {needsVerification && (
            <div className="c-profile-surface-e68c9d60" >
              <AlertCircle size={24} color="#856404" className="c-profile-surface-8a72d7cd"  />
              <div className="c-profile-surface-634a28be" >
                <h4 className="c-profile-surface-47fe3547" >
                  전화번호 인증이 필요합니다
                </h4>
                <p className="c-profile-surface-eacac762" >
                  실종자 제보 기능을 사용하려면 전화번호 인증이 필요합니다.
                  허위 신고 방지 및 제보자 확인을 위해 필수적으로 진행됩니다.
                </p>
                <button
                  onClick={() => setShowPhoneAuth(true)}
                  className="c-profile-surface-e0aaf748"
                >
                  <Phone size={16} />
                  지금 인증하기
                </button>
              </div>
            </div>
          )}

          {/* 프로필 정보 */}
          <div className="c-profile-surface-eb473949" >
            <h3 className="c-profile-surface-fef55646" >
              기본 정보
            </h3>

            {/* 이름 */}
            <div className="c-profile-surface-62149a6c" >
              <label className="c-profile-surface-dacabf62" >
                이름
              </label>
              {isEditing ? (
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="이름을 입력하세요"
                  className="c-profile-surface-309d4075"
                />
              ) : (
                <div className="c-profile-surface-afd5e6c0" >
                  {user.displayName || '이름 없음'}
                </div>
              )}
            </div>

            {/* 이메일 */}
            <div className="c-profile-surface-62149a6c" >
              <label className="c-profile-surface-dacabf62" >
                <Mail size={14} className="c-profile-surface-f76629be"  />
                이메일
              </label>
              <div className="c-profile-surface-c88ccc1e" >
                <span>{user.email || 'N/A'}</span>
                {user.emailVerified && (
                  <span className="c-profile-surface-17463765" >
                    <CheckCircle size={12} />
                    인증됨
                  </span>
                )}
              </div>
            </div>

            {/* 전화번호 */}
            <div className="c-profile-surface-62149a6c" >
              <label className="c-profile-surface-dacabf62" >
                <Phone size={14} className="c-profile-surface-f76629be"  />
                전화번호
              </label>
              <div className="c-profile-surface-8745ddeb" style={{backgroundColor: user.phoneNumber ? '#f8f9fa' : '#fff5f5'}}>
                <span>{user.phoneNumber || '인증되지 않음'}</span>
                {user.phoneNumber ? (
                  <span className="c-profile-surface-17463765" >
                    <CheckCircle size={12} />
                    인증됨
                  </span>
                ) : (
                  <button
                    onClick={() => setShowPhoneAuth(true)}
                    className="c-profile-surface-9a111b42"
                  >
                    인증하기
                  </button>
                )}
              </div>
            </div>

            {/* 푸시 알림 설정 */}
            <div
              className="c-profile-surface-07b50f5f"
            >
              <div className="c-profile-surface-82e4c011" >
                <div className="c-profile-surface-634a28be" >
                  <h4 className="c-profile-surface-5f688653" >푸시 알림</h4>
                  <p className="c-profile-surface-1250e5d1" >
                    {pushStatusMessage}
                  </p>
                  <p className="c-profile-surface-ab0f29bd" >
                    브라우저 상태: {pushPermission === 'granted' ? '허용됨' : pushPermission === 'denied' ? '차단됨' : '권한 요청 전'}
                  </p>
                </div>
                <span
                  className="c-profile-surface-88d4a42f" style={{backgroundColor: pushStatusConfig.background, color: pushStatusConfig.color}}
                >
                  {pushStatusConfig.icon}
                  {pushStatusConfig.label}
                </span>
              </div>

              {pushStatus === 'prompt' && (
                <p className="c-profile-surface-2ea04e18" >
                  알림을 켜면 브라우저 권한 창이 나타납니다. &quot;허용&quot;을 선택해주세요.
                </p>
              )}

              <div className="c-profile-surface-f4975994" >
                <button
                  type="button"
                  onClick={handleEnablePushNotifications}
                  disabled={isPushProcessing || pushStatus === 'enabled' || pushStatus === 'unsupported'}
                  className="c-profile-surface-950f7003" style={{backgroundColor: isPushProcessing || pushStatus === 'enabled' || pushStatus === 'unsupported' ? '#fca5a5' : '#dc2626', cursor: isPushProcessing || pushStatus === 'enabled' || pushStatus === 'unsupported' ? 'not-allowed' : 'pointer'}}
                >
                  <Bell size={16} />
                  {isPushProcessing ? '처리 중...' : '알림 켜기'}
                </button>
                <button
                  type="button"
                  onClick={handleDisablePushNotifications}
                  disabled={isPushProcessing || pushStatus === 'off' || pushStatus === 'blocked' || pushStatus === 'unsupported'}
                  className="c-profile-surface-1e43d64c" style={{color: isPushProcessing || pushStatus === 'off' || pushStatus === 'blocked' || pushStatus === 'unsupported' ? '#9ca3af' : '#4b5563', cursor: isPushProcessing || pushStatus === 'off' || pushStatus === 'blocked' || pushStatus === 'unsupported' ? 'not-allowed' : 'pointer'}}
                >
                  <BellOff size={16} />
                  알림 끄기
                </button>
              </div>

              {pushStatus === 'blocked' && (
                <div
                  className="c-profile-surface-e19ae823"
                >
                  <p className="c-profile-surface-78f3ea1d" >브라우저에서 알림이 차단되었습니다.</p>
                  <p className="c-profile-surface-6e1a2b9f" >
                    주소창 왼쪽의 자물쇠(사이트 정보)를 클릭해 &quot;알림&quot;을 &quot;허용&quot;으로 변경한 뒤 페이지를 새로고침하고 다시 시도해주세요.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const helpUrl = 'https://support.google.com/chrome/answer/3220216?hl=ko';
                      window.open(helpUrl, '_blank', 'noopener');
                    }}
                    className="c-profile-surface-89154ee7"
                  >
                    브라우저 도움말 보기
                  </button>
                </div>
              )}

              {pushStatus === 'unsupported' && (
                <p className="c-profile-surface-3f480ecf" >
                  모바일 앱 또는 Chrome, Edge, Samsung Internet과 같은 최신 브라우저에서 접속하면 실시간 알림을 받을 수 있습니다.
                </p>
              )}

              {pushOptedOut && pushStatus !== 'blocked' && pushStatus !== 'unsupported' && (
                <p className="c-profile-surface-3f480ecf" >
                  알림을 끈 상태입니다. 다시 켜면 새로운 실종자 속보를 실시간으로 받아볼 수 있습니다.
                </p>
              )}
            </div>

            {/* 가입일 */}
            <div className="c-profile-surface-62149a6c" >
              <label className="c-profile-surface-dacabf62" >
                <Calendar size={14} className="c-profile-surface-f76629be"  />
                가입일
              </label>
              <div className="c-profile-surface-afd5e6c0" >
                {user.metadata?.creationTime
                  ? new Date(user.metadata.creationTime).toLocaleString('ko-KR')
                  : 'N/A'}
              </div>
            </div>

            {/* 로그인 방법 */}
            <div>
              <label className="c-profile-surface-dacabf62" >
                <Shield size={14} className="c-profile-surface-f76629be"  />
                로그인 방법
              </label>
              <div className="c-profile-surface-afd5e6c0" >
                {providers.length > 0 ? providers.join(', ') : 'N/A'}
              </div>
            </div>
          </div>

          {/* 버튼 */}
          <div className="c-profile-surface-0a5454af" >
            {isEditing ? (
              <>
                <button
                  onClick={() => {
                    setIsEditing(false);
                    setDisplayName(user.displayName || '');
                  }}
                  className="c-profile-surface-de9e6f94"
                >
                  취소
                </button>
                <button
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                  className="c-profile-surface-3a36ec81" style={{cursor: isSaving ? 'not-allowed' : 'pointer', opacity: isSaving ? 0.6 : 1}}
                >
                  <Save size={16} />
                  {isSaving ? '저장 중...' : '저장'}
                </button>
              </>
            ) : (
              <button
                onClick={() => setIsEditing(true)}
                className="c-profile-surface-c1510fe3"
              >
                <Edit2 size={16} />
                프로필 수정
              </button>
            )}
          </div>

          <div
            className="c-profile-surface-1d5b9c5a"
          >
            <h3 className="c-profile-surface-fb61fe7b" >
              계정 삭제
            </h3>
            <p className="c-profile-surface-586cc715" >
              계정을 삭제하면 모든 프로필 정보와 제보 기록이 즉시 삭제되며 복구할 수 없습니다. 더 이상 서비스 이용이 필요하지 않을 때만 진행해주세요.
            </p>
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmText('');
                setShowDeleteConfirm(true);
              }}
              className="c-profile-surface-3d245912"
            >
              계정 영구 삭제
            </button>
          </div>
        </div>
      </div>

      {/* 전화번호 인증 모달 */}
      <PhoneAuthModal
        isOpen={showPhoneAuth}
        onClose={() => setShowPhoneAuth(false)}
        onSuccess={handlePhoneAuthSuccess}
        mode="signup"
      />

      {showDeleteConfirm && (
        <div
          className="c-profile-surface-82fb354a"
          onClick={() => {
            if (!isDeleting) {
              setShowDeleteConfirm(false);
              setDeleteConfirmText('');
            }
          }}
        >
          <div
            className="c-dialog c-profile-surface-1146c3e4" ref={deleteDialogRef} role="dialog" aria-modal="true" aria-label="계정 삭제 확인" tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="c-profile-surface-2caffcaa" >
              <AlertCircle size={28} color="#dc2626" />
              <h4 className="c-profile-surface-947a08a2" >정말로 계정을 삭제하시겠습니까?</h4>
            </div>
            <p className="c-profile-surface-b18146ad" >
              이 작업은 취소할 수 없으며, 모든 개인정보와 제보 기록이 즉시 삭제됩니다. 계속하려면 아래 입력란에 <strong>삭제</strong>라고 입력해주세요.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="삭제"
              disabled={isDeleting}
              className="c-profile-surface-8c5644ac"
            />
            <div className="c-profile-surface-7a1eb43d" >
              <button
                type="button"
                onClick={() => {
                  if (!isDeleting) {
                    setShowDeleteConfirm(false);
                    setDeleteConfirmText('');
                  }
                }}
                disabled={isDeleting}
                className="c-profile-surface-a77286e8" style={{cursor: isDeleting ? 'not-allowed' : 'pointer', opacity: isDeleting ? 0.6 : 1}}
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={deleteConfirmText !== '삭제' || isDeleting}
                className="c-profile-surface-5acb8fac" style={{backgroundColor: deleteConfirmText === '삭제' && !isDeleting ? '#dc2626' : '#fca5a5', cursor: deleteConfirmText === '삭제' && !isDeleting ? 'pointer' : 'not-allowed'}}
              >
                {isDeleting ? '삭제 중…' : '영구 삭제'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
