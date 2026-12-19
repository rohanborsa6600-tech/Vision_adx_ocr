// Phase 7.1 stabilization tests: device profile, ETA/warnings,
// magic-byte import verification, HEIC error, worker LRU/recycling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectDeviceProfile, PROFILES }
  from '../../src/core/device-profile.js';
import {
  EtaTracker, formatDuration, estimateSeconds, largeDocWarning,
  REFERENCE_SECONDS_PER_PAGE,
} from '../../src/ui/ocr-eta.js';
import { validateImport, verifyImportBytes, sniffFormat }
  from '../../src/ui/import-validation.js';
import { TesseractOcrEngine } from '../../src/ocr/engine.js';

test('iPad (explicit UA) is constrained: 1 cached candidate, total <= 2', () => {
  const d = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    platform: 'iPad', maxTouchPoints: 5, hardwareConcurrency: 8,
  });
  assert.equal(d.isIPad, true);
  assert.equal(d.profile.name, 'constrained');
  assert.equal(d.profile.maxCachedCandidateWorkers, 1);
  assert.ok(d.profile.maxTotalWorkers <= 2);
  assert.ok(d.profile.recycleCandidateEveryPages > 0);
  assert.ok(d.profile.recyclePrimaryEveryPages > 0);
});

test('iPadOS desktop UA (MacIntel + touch) is constrained; real Mac is not', () => {
  const ipad = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    platform: 'MacIntel', maxTouchPoints: 5, hardwareConcurrency: 8,
  });
  assert.equal(ipad.isIPad, true);
  assert.equal(ipad.profile.name, 'constrained');
  const mac = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    platform: 'MacIntel', maxTouchPoints: 0, hardwareConcurrency: 8,
  });
  assert.equal(mac.isIPad, false);
  assert.equal(mac.profile.name, 'standard');
});

test('low memory / few cores constrained; desktop standard keeps Phase 7 caps', () => {
  assert.equal(detectDeviceProfile({ deviceMemory: 2 }).profile.name,
    'constrained');
  assert.equal(detectDeviceProfile({ hardwareConcurrency: 2 }).profile.name,
    'constrained');
  const std = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64',
    deviceMemory: 8, hardwareConcurrency: 8,
  });
  assert.equal(std.profile, PROFILES.standard);
  assert.equal(std.profile.maxCachedCandidateWorkers, 2);
  assert.equal(std.profile.previewMaxPixels, 16 * 1024 * 1024);
  assert.equal(std.profile.ocrMaxPixels, 12 * 1024 * 1024);
  // Constrained OCR cap still fits A4 at 300 dpi (~8.7 MP).
  assert.ok(PROFILES.constrained.ocrMaxPixels >= 2480 * 3508);
  assert.ok(PROFILES.constrained.ocrMaxPixels
    < PROFILES.standard.ocrMaxPixels);
});

test('formatDuration mm:ss and h:mm:ss, ceil, invalid', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(61), '1:01');
  assert.equal(formatDuration(59.2), '1:00');
  assert.equal(formatDuration(3600), '1:00:00');
  assert.equal(formatDuration(23.9 * 60), '23:54');
  assert.equal(formatDuration(-1), '—');
  assert.equal(formatDuration(NaN), '—');
});

test('reference estimate: 251 pages ~= 23.9 min', () => {
  assert.ok(Math.abs(estimateSeconds(251) - 23.9 * 60) < 1);
  assert.ok(Math.abs(REFERENCE_SECONDS_PER_PAGE - 5.71) < 0.01);
  assert.equal(estimateSeconds(0), 0);
});

test('large-doc warning thresholds 50/100 with estimate + resume text', () => {
  assert.equal(largeDocWarning(50), null);
  const large = largeDocWarning(51);
  assert.equal(large.level, 'large');
  assert.match(large.messageMr, /अंदाज/);
  assert.match(large.messageEn, /estimate/i);
  assert.match(large.messageEn, /resumes/);
  const very = largeDocWarning(251);
  assert.equal(very.level, 'very-large');
  assert.match(very.messageMr, /23:54/);
});

test('EtaTracker: reference before first page, measured average after', () => {
  const t = new EtaTracker(10, 0);
  let snap = t.snapshot(0);
  assert.equal(snap.estimated, true);
  assert.equal(snap.avgPerPage, null);
  assert.ok(Math.abs(snap.etaMs - 10 * REFERENCE_SECONDS_PER_PAGE * 1000) < 1);
  snap = t.pageDone(10000); // first page took 10 s
  assert.equal(snap.done, 1);
  assert.equal(snap.avgMsPerPage, 10000);
  assert.equal(snap.etaMs, 90000);
  assert.equal(snap.eta, '1:30');
  snap = t.snapshot(15000);
  assert.equal(snap.elapsed, '0:15');
  for (let i = 0; i < 9; i++) snap = t.pageDone(20000 + i * 1000);
  assert.equal(snap.remaining, 0);
  assert.equal(snap.etaMs, 0);
});

const bytes = (...vals) => new Uint8Array(vals);
const asciiBytes = (s) => bytes(...[...s].map((c) => c.charCodeAt(0)));

test('sniffFormat recognises PDF/PNG/JPEG/WebP/GIF/BMP/HEIC/AVIF', () => {
  assert.equal(sniffFormat(asciiBytes('%PDF-1.7\n')), 'pdf');
  // PDF header after junk within 1024 bytes (pdf.js behaviour).
  const junk = new Uint8Array(100);
  junk.set(asciiBytes('%PDF-1.4'), 50);
  assert.equal(sniffFormat(junk), 'pdf');
  assert.equal(sniffFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
    'png');
  assert.equal(sniffFormat(bytes(0xff, 0xd8, 0xff, 0xe0)), 'jpeg');
  const webp = new Uint8Array(16);
  webp.set(asciiBytes('RIFF')); webp.set(asciiBytes('WEBP'), 8);
  assert.equal(sniffFormat(webp), 'webp');
  assert.equal(sniffFormat(asciiBytes('GIF89a')), 'gif');
  assert.equal(sniffFormat(asciiBytes('BMxxxx')), 'bmp');
  const heic = new Uint8Array(16);
  heic.set(asciiBytes('ftyp'), 4); heic.set(asciiBytes('heic'), 8);
  assert.equal(sniffFormat(heic), 'heic');
  const avif = new Uint8Array(16);
  avif.set(asciiBytes('ftyp'), 4); avif.set(asciiBytes('avif'), 8);
  assert.equal(sniffFormat(avif), 'avif');
  assert.equal(sniffFormat(asciiBytes('PK\x03\x04zip')), null);
  assert.equal(sniffFormat(bytes(1, 2)), null);
});

test('verifyImportBytes rejects renamed/mismatched files', () => {
  assert.equal(verifyImportBytes('pdf', asciiBytes('%PDF-1.7')).ok, true);
  assert.equal(verifyImportBytes('image',
    bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).format, 'png');
  // ZIP renamed to .pdf, HTML renamed to .png, PDF declared as image.
  assert.equal(verifyImportBytes('pdf', asciiBytes('PK\x03\x04....')).error,
    'type-mismatch');
  assert.equal(verifyImportBytes('image', asciiBytes('<html>....')).error,
    'type-mismatch');
  assert.equal(verifyImportBytes('image', asciiBytes('%PDF-1.7')).error,
    'type-mismatch');
  assert.equal(verifyImportBytes('pdf',
    bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).error,
    'type-mismatch');
});

test('HEIC gets a clear actionable error by type, extension and bytes', () => {
  const byType = validateImport({ name: 'IMG_1.HEIC', type: 'image/heic',
    size: 1000 });
  assert.equal(byType.error, 'heic-unsupported');
  assert.match(byType.messageEn, /JPG/);
  assert.equal(validateImport({ name: 'photo.heif', type: '', size: 1000 })
    .error, 'heic-unsupported');
  const heic = new Uint8Array(16);
  heic.set(asciiBytes('ftyp'), 4); heic.set(asciiBytes('mif1'), 8);
  // HEIC renamed to .jpg is still caught by magic bytes.
  assert.equal(verifyImportBytes('image', heic).error, 'heic-unsupported');
});

function fakeEngine(profile) {
  const created = [];
  const engine = new TesseractOcrEngine({
    profile,
    workerFactory: async (langs) => {
      const w = {
        langs, terminated: false,
        async terminate() { this.terminated = true; },
        async setParameters() {},
        async recognize() {
          return { data: { text: '', confidence: null, words: [], lines: [] } };
        },
      };
      created.push(w);
      return w;
    },
  });
  return { engine, created };
}

test('constrained LRU keeps at most 1 cached candidate worker', async () => {
  const { engine, created } = fakeEngine(PROFILES.constrained);
  await engine.init(['mar']);
  await engine.workerFor(['mar', 'hin']);
  await engine.workerFor(['san']);
  assert.equal(engine.candidates.size, 1);
  assert.ok(engine.candidates.has('san'));
  assert.equal(created[1].terminated, true); // mar+hin evicted
  assert.equal(created[0].terminated, false); // primary untouched
  await engine.terminate();
});

test('standard LRU keeps 2 cached candidate workers (Phase 7 behaviour)',
  async () => {
    const { engine } = fakeEngine(PROFILES.standard);
    await engine.init(['mar']);
    await engine.workerFor(['mar', 'hin']);
    await engine.workerFor(['san']);
    assert.equal(engine.candidates.size, 2);
    await engine.workerFor(['mar', 'eng']);
    assert.equal(engine.candidates.size, 2);
    await engine.terminate();
  });

test('constrained recycling terminates candidates + recreates primary',
  async () => {
    const profile = { ...PROFILES.constrained,
      recycleCandidateEveryPages: 2, recyclePrimaryEveryPages: 3 };
    const { engine, created } = fakeEngine(profile);
    await engine.init(['mar']);
    await engine.workerFor(['san']);
    const primary = engine.worker;
    const candidate = engine.candidates.get('san');
    engine.pagesSinceCandidateRecycle = 2;
    engine.pagesSincePrimaryRecycle = 3;
    await engine.maybeRecycleWorkers();
    assert.equal(candidate.terminated, true);
    assert.equal(engine.candidates.size, 0);
    assert.equal(primary.terminated, true);
    assert.notEqual(engine.worker, primary);
    assert.deepEqual(engine.worker.langs, ['mar']);
    assert.equal(engine.pagesSinceCandidateRecycle, 0);
    assert.equal(engine.pagesSincePrimaryRecycle, 0);
    assert.equal(created.length, 3);
    await engine.terminate();
  });

test('standard profile never force-recycles', async () => {
  const { engine } = fakeEngine(PROFILES.standard);
  await engine.init(['mar']);
  await engine.workerFor(['san']);
  engine.pagesSinceCandidateRecycle = 1000;
  engine.pagesSincePrimaryRecycle = 1000;
  await engine.maybeRecycleWorkers();
  assert.equal(engine.candidates.size, 1);
  assert.equal(engine.worker.terminated, false);
  await engine.terminate();
});

test('cancel during setParameters settles instead of hanging (7.1 smoke)',
  async () => {
    const engine = new TesseractOcrEngine({
      profile: PROFILES.constrained,
      workerFactory: async () => ({
        async terminate() {},
        setParameters: () => new Promise(() => {}), // never settles
        async recognize() { throw new Error('unreachable'); },
      }),
    });
    await engine.init(['mar']);
    const gray = new Uint8ClampedArray(100 * 100).fill(255);
    for (let i = 0; i < gray.length; i += 2) gray[i] = 0; // non-blank
    const pending = engine.recognizeGray({
      gray, width: 100, height: 100, page: 1, mode: 'raw', psm: '6',
      canvasFactory: () => ({}),
    });
    await new Promise((r) => setTimeout(r, 20));
    await engine.cancel();
    await assert.rejects(pending, (err) => err.code === 'OCR_CANCELLED');
    assert.equal(engine.busy, false);
  });
