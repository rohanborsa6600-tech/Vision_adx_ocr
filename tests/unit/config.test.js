import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG, languageByCode } from '../../src/core/config.js';

test('architecture is strictly local with no document transfer/persistence', () => {
  assert.equal(APP_CONFIG.processing, 'local-only');
  assert.equal(APP_CONFIG.externalDocumentTransfer, false);
  assert.equal(APP_CONFIG.persistDocumentContent, false);
});
test('Marathi is default; Sanskrit is optional on-demand only', () => {
  assert.equal(languageByCode('mar').default, true);
  assert.equal(languageByCode('san').onDemand, true);
  assert.equal(languageByCode('san').available, true);
  assert.equal(languageByCode('san').asset, 'vendor/ocr/san.traineddata.gz.b64.1-4');
  assert.equal(languageByCode('san').default, false);
  assert.equal(languageByCode('hin').label, 'हिन्दी');
  assert.equal(languageByCode('xyz'), null);
});
test('config is immutable', () => {
  assert.throws(() => { APP_CONFIG.phase = 99; }, TypeError);
});
