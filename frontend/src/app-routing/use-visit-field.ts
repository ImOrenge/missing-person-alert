import { useCallback, useEffect, useState } from 'react';

// Keep free text in this tab's memory. History contains only an opaque visit key.
const visits = new Map<string, Map<string, string>>();
let sequence = 0;

function currentVisit(create: boolean) {
  if (typeof window === 'undefined') return undefined;
  const existing = visits.get(window.history.state?.portalVisit);
  if (existing || !create) return existing;
  const id = Date.now().toString(36) + '-' + (++sequence);
  window.history.replaceState({ ...window.history.state, portalVisit: id }, '');
  const fields = new Map<string, string>();
  visits.set(id, fields);
  if (visits.size > 64) visits.delete(visits.keys().next().value!);
  return fields;
}

export function useVisitField<T extends string = string>(key: string, initial: T) {
  const read = useCallback(() => (currentVisit(false)?.get(key) as T | undefined) ?? initial, [key, initial]);
  const [value, setValue] = useState(read);
  useEffect(() => {
    const restore = () => setValue(read());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [read]);
  const change = useCallback((next: T) => {
    currentVisit(true)?.set(key, next);
    setValue(next);
  }, [key]);
  return [value, change] as const;
}
