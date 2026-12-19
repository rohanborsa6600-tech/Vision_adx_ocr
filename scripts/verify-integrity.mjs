// Verify self-hosted vendor assets against vendor/SHA256SUMS.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
let bad = 0, n = 0;
for (const line of readFileSync('vendor/SHA256SUMS', 'utf8').split('\n')) {
  const m = line.trim().match(/^([a-f0-9]{64})\s+\*?(.+)$/);
  if (!m) continue;
  n++;
  const actual = createHash('sha256').update(readFileSync(m[2])).digest('hex');
  if (actual !== m[1]) { console.error('MISMATCH', m[2]); bad++; }
}
if (bad) process.exit(1);
console.log(`vendor integrity OK (${n} files)`);
