// Central, immutable application configuration (Phase 1 foundation).
export const APP_CONFIG = Object.freeze({
  name: 'VISION ADX OCR',
  version: '0.3.0',
  phase: 3,
  // Strictly local architecture: documents never leave the device.
  processing: 'local-only',
  externalDocumentTransfer: false,
  // Sensitive document content must never be persisted in web storage.
  persistDocumentContent: false,
  languages: Object.freeze([
    Object.freeze({ code: 'mar', label: 'मराठी', default: true, onDemand: false, available: true }),
    Object.freeze({ code: 'hin', label: 'हिन्दी', default: false, onDemand: false, available: true }),
    Object.freeze({ code: 'eng', label: 'English', default: false, onDemand: false, available: true }),
    // Sanskrit: san.traineddata is NOT in vendor/ (Phase 3, verified).
    // It must be self-hosted at vendor/ocr/san.traineddata.gz (same-origin,
    // SHA-256 pinned in vendor/SHA256SUMS) before this can be enabled.
    // No CDN fallback, ever. Until then Sanskrit OCR does not work and
    // the UI says so; mar/hin/eng are the available languages.
    Object.freeze({
      code: 'san', label: 'संस्कृत', default: false, onDemand: true,
      available: false, asset: 'vendor/ocr/san.traineddata.gz',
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
