import { useCallback, useEffect, useRef, useState } from 'react';
import { useEmergencyStore } from '../stores/emergencyStore';
import { fetchMissingPersonsSnapshot } from '../services/apiService';
import type { MissingPerson } from '../types';

const REFRESH_INTERVAL_MS = 10 * 60 * 1000;
const VISIBILITY_REFRESH_AGE_MS = 5 * 60 * 1000;

export function useApiData() {
  const setMissingPersons = useEmergencyStore(state => state.setMissingPersons);
  const setConnectionStatus = useEmergencyStore(state => state.setConnectionStatus);
  const isConnected = useEmergencyStore(state => state.isConnected);
  const enqueueNewPersonAlert = useEmergencyStore(state => state.enqueueNewPersonAlert);
  const mountedRef = useRef(false);
  const loadingRef = useRef(false);
  const generation = useRef(0);
  const initialLoadRef = useRef(true);
  const previousIdsRef = useRef<Set<string>>(new Set());
  const lastLoadedAtRef = useRef(0);
  const [hasLoadedPersons, setHasLoadedPersons] = useState(false);
  const [snapshotMeta, setSnapshotMeta] = useState({totalCount: 0, capped: false});

  const invalidate = useCallback(() => {
    // Ignore any in-flight response from before disconnect or bfcache restore.
    generation.current += 1;
    loadingRef.current = false;
    lastLoadedAtRef.current = 0;
    setMissingPersons([]);
    setSnapshotMeta({totalCount: 0, capped: false});
    setConnectionStatus(false);
    setHasLoadedPersons(true);
  }, [setConnectionStatus, setMissingPersons]);

  const loadPersons = useCallback(async () => {
    if (navigator.onLine === false) {
      invalidate();
      return;
    }
    if (document.hidden || loadingRef.current) return;
    loadingRef.current = true;
    const requestGeneration = generation.current;

    try {
      const snapshot = await fetchMissingPersonsSnapshot();
      const persons = snapshot.persons;
      if (!mountedRef.current || requestGeneration !== generation.current) return;

      if (!initialLoadRef.current) {
        const newPersons: MissingPerson[] = persons.filter(person => !previousIdsRef.current.has(person.id));
        if (newPersons.length > 0) enqueueNewPersonAlert(newPersons);
      }

      previousIdsRef.current = new Set(persons.map(person => person.id));
      initialLoadRef.current = false;
      lastLoadedAtRef.current = Date.now();
      setMissingPersons(persons);
      setSnapshotMeta({totalCount: snapshot.totalCount, capped: snapshot.capped});
      setConnectionStatus(true);
      setHasLoadedPersons(true);
    } catch {
      if (mountedRef.current && requestGeneration === generation.current) invalidate();
    } finally {
      if (requestGeneration === generation.current) loadingRef.current = false;
    }
  }, [enqueueNewPersonAlert, invalidate, setConnectionStatus, setMissingPersons]);

  useEffect(() => {
    mountedRef.current = true;
    let timer: number | undefined;
    const poll = () => {
      void loadPersons();
      timer = window.setTimeout(poll, REFRESH_INTERVAL_MS);
    };
    const syncPolling = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const lastLoad = lastLoadedAtRef.current;
      const age = Date.now() - lastLoad;
      if (!lastLoad || age >= VISIBILITY_REFRESH_AGE_MS) poll();
      else timer = window.setTimeout(poll, REFRESH_INTERVAL_MS - age);
    };
    syncPolling();
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      invalidate();
      syncPolling();
    };
    window.addEventListener('pageshow', restore);
    window.addEventListener('offline', invalidate);
    window.addEventListener('online', syncPolling);
    document.addEventListener('visibilitychange', syncPolling);

    return () => {
      mountedRef.current = false;
      generation.current += 1;
      loadingRef.current = false;
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('offline', invalidate);
      window.removeEventListener('online', syncPolling);
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', syncPolling);
    };
  }, [invalidate, loadPersons]);

  return {
    isConnected,
    hasLoadedPersons,
    totalCount: snapshotMeta.totalCount,
    capped: snapshotMeta.capped,
    refresh: loadPersons
  };
}
