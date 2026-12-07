import { useEffect } from 'react';
import { doc, setDoc, getFirestore } from 'firebase/firestore';
import { firebaseApp } from '../services/firebase';
import { logger } from '../utils/logger';

const firestore = getFirestore(firebaseApp);

const SESSION_STORAGE_KEY = 'missing_person_session_id';
const SESSION_CREATED_AT_KEY = 'missing_person_session_created_at';
const HEARTBEAT_INTERVAL_MS = 60_000;
const VISIBILITY_PING_COOLDOWN_MS = 10_000;
const ensureSessionId = (): { sessionId: string; createdAt: number } | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    let sessionId = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    let createdAt = window.sessionStorage.getItem(SESSION_CREATED_AT_KEY);

    if (!sessionId || !/^sess_[a-f0-9-]{36}$/.test(sessionId)) {
      if (!window.crypto?.randomUUID) return null;
      sessionId = `sess_${window.crypto.randomUUID()}`;
      createdAt = null;
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
    }

    if (!createdAt) {
      createdAt = Date.now().toString();
      window.sessionStorage.setItem(SESSION_CREATED_AT_KEY, createdAt);
    }

    return {
      sessionId,
      createdAt: Number(createdAt) || Date.now()
    };
  } catch (error) {
    logger.warn('세션 ID 확보 실패 (세션 추적 비활성화 가능):', error);
    return null;
  }
};

export function useActiveSessionTracker(authenticated: boolean): void {
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const sessionInfo = ensureSessionId();
    if (!sessionInfo) {
      return undefined;
    }

    const { sessionId, createdAt } = sessionInfo;
    const recordRef = doc(firestore, 'activeSessions', sessionId);
    let lastVisibilityPing = 0;
    let cancelled = false;

    const writeSession = async (isActive = true) => {
      try {
        const now = Date.now();
        // Replace any legacy identity fields when an existing tab upgrades.
        await setDoc(recordRef, {sessionId, createdAt, updatedAt: now, lastActive: now, authenticated, isActive});
      } catch (error) {
        if (!cancelled) {
          logger.warn('[activeSession] 세션 정보 업데이트 실패:', error);
        }
      }
    };

    void writeSession(true);

    const intervalId = window.setInterval(() => {
      void writeSession(true);
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastVisibilityPing >= VISIBILITY_PING_COOLDOWN_MS) {
          lastVisibilityPing = now;
          void writeSession(true);
        }
      }
    };

    const handleFocus = () => {
      void writeSession(true);
    };

    const handleOnline = () => {
      void writeSession(true);
    };

    const handleBeforeUnload = () => {
      void writeSession(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('beforeunload', handleBeforeUnload);

      void writeSession(false);
    };
  }, [authenticated]);
}
