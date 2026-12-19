// Preserved benchmark/regression fixtures must exist and parse.
import { readFileSync, existsSync, statSync } from 'node:fs';
const required = [
  'tests/corpus/cases.json', 'tests/corpus/clean.png', 'tests/corpus/blank.png',
  'tests/corpus/stress-251.pdf', 'tests/validation/cases.json',
  'tests/validation/SHA256SUMS', 'tests/phase3-accuracy.csv',
  'tests/phase3-performance.csv', 'tests/stabilization-results.csv',
  'docs/legacy/PHASE3-MR.md', 'vendor/SHA256SUMS', 'vendor/README.md',
  'vendor/ocr/san.traineddata.gz.b64.1', 'vendor/ocr/san.traineddata.gz.b64.4',
  'tests/phase4-accuracy.csv',
];
let bad = 0;
for (const p of required) {
  if (!existsSync(p) || statSync(p).size === 0) { console.error('MISSING', p); bad++; }
}
for (const p of ['tests/corpus/cases.json', 'tests/validation/cases.json']) {
  try { JSON.parse(readFileSync(p, 'utf8')); }
  catch (e) { console.error('BAD JSON', p, e.message); bad++; }
}
if (bad) process.exit(1);
console.log(`fixtures OK (${required.length} required paths)`);
