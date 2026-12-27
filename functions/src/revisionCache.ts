// Cache only public projections. A revision change during a cold read must never
// let that older request repopulate the cache or return withdrawn records.
export function revisionCache<T>(load: () => Promise<T>, ttl = 300_000) {
  let cache: {revision: string; until: number; value: Promise<T>; verified: boolean} | undefined;
  return async (readRevision: () => Promise<string>) => {
    let observed = cache;
    let revision = await readRevision();
    for (let attempt = 0; attempt < 3; attempt++) {
      // A delayed metadata read must not replace a newer in-flight scan.
      if (cache && cache !== observed && cache.revision !== revision) {
        observed = cache;
        revision = await readRevision();
        continue;
      }
      const hit = cache?.revision === revision && cache.until > Date.now();
      if (!hit) cache = {revision, until: Date.now() + ttl, value: load(), verified: false};
      const current = cache!;
      // A verified hit needs only the fresh revision above. A caller that
      // waited for a scan must still check for withdrawals after the wait.
      if (current.verified) return {value: await current.value, hit: true};
      try {
        const value = await current.value;
        observed = current;
        const latest = await readRevision();
        if (latest === revision && cache === current) {
          current.verified = true;
          return {value, hit};
        }
        if (cache === current) cache = undefined;
        revision = latest;
      } catch (error) {
        if (cache === current) cache = undefined;
        throw error;
      }
    }
    throw new Error("Publication changed during read");
  };
}
