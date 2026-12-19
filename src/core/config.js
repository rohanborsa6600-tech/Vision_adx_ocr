// Central, immutable application configuration (Phase 1 foundation).
export const APP_CONFIG = Object.freeze({
  name: 'VISION ADX OCR',
  version: '0.1.0',
  phase: 1,
  // Strictly local architecture: documents never leave the device.
  processing: 'local-only',
  externalDocumentTransfer: false,
  // Sensitive document content must never be persisted in web storage.
  persistDocumentContent: false,
  languages: Object.freeze([
    Object.freeze({ code: 'mar', label: 'मराठी', default: true, onDemand: false }),
    Object.freeze({ code: 'hin', label: 'हिन्दी', default: false, onDemand: false }),
    Object.freeze({ code: 'eng', label: 'English', default: false, onDemand: false }),
    // Sanskrit model is large (~12.4 MB fast); optional, downloaded on demand
    // from this same origin only, after explicit user choice (Phase 4 decision).
    Object.freeze({ code: 'san', label: 'संस्कृत', default: false, onDemand: true }),
  ]),
  limits: Object.freeze({
    maxFileBytes: 100 * 1024 * 1024,
    maxQueueFiles: 5,
  }),
});

export function languageByCode(code) {
  return APP_CONFIG.languages.find((l) => l.code === code) ?? null;
}
