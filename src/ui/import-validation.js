// Import validation (Phase 2). Pure logic, unit-tested.
// Documents are processed locally only; nothing is uploaded anywhere.
import { APP_CONFIG } from '../core/config.js';

export const ACCEPTED_TYPES = Object.freeze({
  'application/pdf': 'pdf',
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'image/bmp': 'image',
});
const EXT_KIND = Object.freeze({
  pdf: 'pdf', png: 'image', jpg: 'image', jpeg: 'image',
  webp: 'image', gif: 'image', bmp: 'image',
});

export function fileKind(file) {
  if (!file) return null;
  if (ACCEPTED_TYPES[file.type]) return ACCEPTED_TYPES[file.type];
  // Some iPadOS pickers report an empty MIME type; fall back to extension.
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  return EXT_KIND[ext] ?? null;
}

/** @returns {{ok:true,kind:string}|{ok:false,error:string,messageMr:string,messageEn:string}} */
export function validateImport(file, limits = APP_CONFIG.limits) {
  if (!file) return fail('no-file', 'फाइल निवडली नाही.', 'No file was selected.');
  const kind = fileKind(file);
  if (!kind) {
    return fail('unsupported-type',
      'हा फाइल प्रकार चालणार नाही. PDF किंवा प्रतिमा (PNG/JPG/WebP) निवडा.',
      'Unsupported file type. Choose a PDF or an image (PNG/JPG/WebP).');
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return fail('empty-file', 'फाइल रिकामी आहे.', 'The file is empty.');
  }
  if (file.size > limits.maxFileBytes) {
    const mb = Math.round(limits.maxFileBytes / (1024 * 1024));
    return fail('too-large',
      `फाइल खूप मोठी आहे. कमाल मर्यादा ${mb} MB आहे.`,
      `File is too large. Maximum size is ${mb} MB.`);
  }
  return { ok: true, kind };
}
function fail(error, messageMr, messageEn) {
  return { ok: false, error, messageMr, messageEn };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
