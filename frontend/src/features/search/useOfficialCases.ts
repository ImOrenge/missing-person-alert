import { useEffect, useState } from 'react';
import { CaseQuery, OfficialCaseResults, searchOfficialCases } from '../../services/officialCaseSearch';

interface Snapshot {
  query: CaseQuery;
  data?: OfficialCaseResults;
  error?: string;
}

// The caller keeps the submitted query stable while the user edits filters.
export function useOfficialCases(query: CaseQuery | null) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!query) {
      setSnapshot(undefined);
      return;
    }
    let request: AbortController | undefined;
    let timer: number | undefined;
    const cancel = () => {
      request?.abort();
      request = undefined;
      window.clearTimeout(timer);
    };
    const load = async () => {
      cancel();
      if (document.hidden) {
        setSnapshot(undefined);
        return;
      }
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const data = await searchOfficialCases(query, controller.signal);
        if (request === controller && !controller.signal.aborted) setSnapshot({ query, data });
      } catch (error) {
        if (request === controller)
          setSnapshot({
            query,
            error:
              error instanceof Error && !(error instanceof TypeError) && !controller.signal.aborted
                ? error.message
                : '연결을 확인한 뒤 다시 시도해 주세요.',
          });
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) timer = window.setTimeout(load, 60000);
      }
    };
    const hide = () => {
      cancel();
      setSnapshot(undefined);
    };
    const offline = () => {
      cancel();
      setSnapshot({ query, error: '인터넷 연결이 끊겼습니다. 연결되면 다시 확인합니다.' });
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void load();
    };
    document.addEventListener('visibilitychange', load);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    window.addEventListener('online', load);
    window.addEventListener('offline', offline);
    void load();
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('online', load);
      window.removeEventListener('offline', offline);
    };
  }, [query, revision]);
  const current = snapshot?.query === query ? snapshot : undefined;
  return {
    data: current?.data,
    error: current?.error,
    retry: () => {
      setSnapshot(undefined);
      setRevision((n) => n + 1);
    },
  };
}
