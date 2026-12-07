import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => readFile(path.join(repoRoot, relativePath), 'utf8');

const [apiHook, apiService, functionsIndex, searchService] = await Promise.all([
  read('frontend/src/hooks/useApiData.ts'),
  read('frontend/src/services/apiService.ts'),
  read('functions/src/index.ts'),
  read('functions/src/search/search-service.ts'),
]);

assert.doesNotMatch(apiHook, /onSnapshot|collection\(firestore,\s*['"]missingPersons['"]\)/);
assert.match(apiHook, /fetchMissingPersonsSnapshot\(\)/);
assert.match(apiHook, /REFRESH_INTERVAL_MS = 10 \* 60 \* 1000/);
assert.match(apiService, /\/api\/safe182\/missing-persons/);
assert.doesNotMatch(apiService, /missing-persons\?limit=/);

assert.match(functionsIndex, /cachedPublication = revisionCache/);
assert.match(functionsIndex, /where\("seoVisible", "==", true\)\.get\(\)/);
assert.match(functionsIndex, /publicationChangedAt/);
assert.match(functionsIndex, /totalCount: persons\.length,\s+capped: false/);
assert.doesNotMatch(functionsIndex, /stale-while-revalidate=600/);
const revisionCache = await read('functions/src/revisionCache.ts');
assert.match(revisionCache, /ttl = 300_000/);
assert.match(revisionCache, /latest === revision/);
assert.match(functionsIndex, /previousSnapshotFingerprint === snapshotFingerprint/);
assert.match(functionsIndex, /if \(change === "unchanged"\) continue/);
assert.match(functionsIndex, /shouldRefreshRegionStatistics\(\)/);

assert.match(searchService, /getFinderIndex\(db\)/);
assert.match(searchService, /liveSearchResults\(db, selected/);
assert.match(searchService, /previous && previous.until > Date.now\(\)/);
assert.match(await read('functions/src/search/official-cases.ts'), /revisionCache\(\(\) => loadIndex\(db\)\)/);

console.log('Firestore read-budget contracts passed');
