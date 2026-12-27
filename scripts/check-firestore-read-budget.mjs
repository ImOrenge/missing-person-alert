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

const snapshot = await read('functions/src/publicSnapshot.ts');
assert.match(functionsIndex, /loadPublicSnapshot = \(\) => getPublicSnapshot\(db\)/);
assert.match(snapshot, /revisionCache\(\(\) => loadPublication\(db\)\)/);
assert.match(snapshot, /where\("seoVisible", "==", true\)/);
assert.match(snapshot, /publicationChangedAt/);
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
const finder = await read('functions/src/search/official-cases.ts');
assert.match(finder, /getPublicSnapshot\(db\)\)\.finder/);
assert.doesNotMatch(finder, /where\("seoVisible"/);
assert.match(finder, /const live = await read\(ids\)/);

console.log('Firestore read-budget contracts passed');
