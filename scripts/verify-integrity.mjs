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
// Sanskrit asset: base64 text in repo; decoded gzip must match pin.
const sanB64 = [1, 2, 3, 4]
  .map((n) => readFileSync('vendor/ocr/san.traineddata.gz.b64.' + n, 'utf8'))
  .join('');
const sanGz = Buffer.from(sanB64.replace(/\s+/g, ''), 'base64');
const sanHash = createHash('sha256').update(sanGz).digest('hex');
if (sanHash !== '3472ab4542a28397139a1b26ee49d082d242a83f062992a4c33a31f9986a2ab4') {
  console.error('MISMATCH decoded vendor/ocr/san.traineddata.gz', sanHash);
  bad++;
} else n++;
if (bad) process.exit(1);
console.log(`vendor integrity OK (${n} files)`);
