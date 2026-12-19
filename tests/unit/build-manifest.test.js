import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUILD_INPUTS, OBSOLETE_PATHS, isObsoletePath } from '../../scripts/build-manifest.mjs';

test('production build allowlist excludes tests and obsolete files', () => {
  assert.deepEqual([...BUILD_INPUTS], ['index.html', 'src', 'vendor']);
  for (const p of OBSOLETE_PATHS) {
    assert.equal(isObsoletePath(p), true, p);
    assert.ok(!BUILD_INPUTS.some((i) => p === i || p.startsWith(`${i}/`)), p);
  }
});

test('new app source does not reference obsolete legacy paths', () => {
  const html = readFileSync('index.html', 'utf8');
  for (const p of OBSOLETE_PATHS) assert.ok(!html.includes(p), p);
});
