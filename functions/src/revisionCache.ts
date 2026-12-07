// Cache only public projections. A revision change during a cold read must never
// let that older request repopulate the cache or return withdrawn records.
export function revisionCache<T>(load: () => Promise<T>, ttl = 300_000) {
  let cache: {revision: string; until: number; value: Promise<T>} | undefined;
  return async (readRevision: () => Promise<string>) => {
    let revision = await readRevision();
    for (let attempt = 0; attempt < 3; attempt++) {
      const hit = cache?.revision === revision && cache.until > Date.now();
      if (!hit) cache = {revision, until: Date.now() + ttl, value: load()};
      const current = cache!;
      let value: T;
      try { value = await current.value; }
      catch (error) {
        if (cache === current) cache = undefined;
        throw error;
      }
      const latest = await readRevision();
      if (latest === revision) return {value, hit};
      revision = latest;
    }
    throw new Error("Publication changed during read");
  };
}
