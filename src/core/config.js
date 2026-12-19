// Central, immutable application configuration (Phase 1 foundation).
export const APP_CONFIG = Object.freeze({
  name: 'VISION ADX OCR',
  version: '0.5.0',
  phase: 5,
  // Strictly local architecture: documents never leave the device.
  processing: 'local-only',
  externalDocumentTransfer: false,
  // Sensitive document content must never be persisted in web storage.
  persistDocumentContent: false,
  languages: Object.freeze([
    Object.freeze({ code: 'mar', label: 'मराठी', default: true, onDemand: false, available: true }),
    Object.freeze({ code: 'hin', label: 'हिन्दी', default: false, onDemand: false, available: true }),
    Object.freeze({ code: 'eng', label: 'English', default: false, onDemand: false, available: true }),
    // Sanskrit (Phase 4): official tessdata_fast san.traineddata,
    // self-hosted as vendor/ocr/san.traineddata.gz.b64.1-4 (base64 text parts;
    // source/licence/SHA-256 in vendor/README.md + vendor/SHA256SUMS).
    // Loaded on demand inside the worker wrapper; no CDN, ever.
    Object.freeze({
      code: 'san', label: 'संस्कृत', default: false, onDemand: true,
      available: true, asset: 'vendor/ocr/san.traineddata.gz.b64.1-4',
    }),
  ]),
  limits: Object.freeze({
    maxFileBytes: 100 * 1024 * 1024,
    maxQueueFiles: 5,
  }),
});

export function languageByCode(code) {
  return APP_CONFIG.languages.find((l) => l.code === code) ?? null;
}
