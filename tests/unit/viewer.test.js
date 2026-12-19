import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateImport, fileKind, formatBytes } from '../../src/ui/import-validation.js';
import { ViewerState, clampZoom, fitScale, thumbnailScale, ZOOM_MAX } from '../../src/ui/viewer-state.js';

test('import validation accepts PDF/image, rejects others with Marathi+English', () => {
  assert.deepEqual(validateImport({ name: 'a.pdf', type: 'application/pdf', size: 10 }), { ok: true, kind: 'pdf' });
  assert.equal(validateImport({ name: 'a.png', type: 'image/png', size: 10 }).kind, 'image');
  assert.equal(fileKind({ name: 'scan.JPG', type: '' }), 'image'); // iPadOS empty MIME
  const bad = validateImport({ name: 'a.docx', type: 'application/msword', size: 10 });
  assert.equal(bad.ok, false); assert.ok(bad.messageMr.length > 0 && bad.messageEn.length > 0);
  assert.equal(validateImport({ name: 'a.pdf', type: 'application/pdf', size: 0 }).error, 'empty-file');
  assert.equal(validateImport({ name: 'a.pdf', type: 'application/pdf', size: 101 * 1024 * 1024 }).error, 'too-large');
  assert.equal(validateImport(null).ok, false);
});
test('formatBytes', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(3 * 1024 * 1024), '3.0 MB');
});
test('viewer state page navigation clamps', () => {
  const s = new ViewerState();
  s.openDocument({ kind: 'pdf', name: 'x.pdf', sizeBytes: 1, pageCount: 10 });
  assert.equal(s.page, 1);
  assert.equal(s.nextPage(), 2);
  assert.equal(s.goToPage(999), 10);
  assert.equal(s.nextPage(), 10);
  assert.equal(s.goToPage(0), 1);
  assert.equal(s.goToPage('abc'), 1);
  s.closeDocument();
  assert.equal(s.hasDocument, false);
});
test('zoom clamps and fit/thumbnail scales are sane', () => {
  const s = new ViewerState();
  s.openDocument({ kind: 'image', name: 'x.png', sizeBytes: 1, pageCount: 1 });
  for (let i = 0; i < 30; i++) s.zoomIn();
  assert.equal(s.zoom, ZOOM_MAX);
  assert.equal(clampZoom(Number.NaN), 1);
  assert.ok(fitScale(1000, 1400, 500, 700) <= 0.5);
  assert.equal(fitScale(0, 0, 100, 100), 1);
  assert.ok(thumbnailScale(1200) > 0 && thumbnailScale(1200) <= 1);
});
test('generation guard invalidates stale renders', () => {
  const s = new ViewerState();
  const g1 = s.openDocument({ kind: 'pdf', name: 'a', sizeBytes: 1, pageCount: 2 });
  const g2 = s.openDocument({ kind: 'pdf', name: 'b', sizeBytes: 1, pageCount: 2 });
  assert.equal(s.isCurrent(g1), false);
  assert.equal(s.isCurrent(g2), true);
});
