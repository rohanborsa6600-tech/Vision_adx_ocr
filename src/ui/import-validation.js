// Import validation (Phase 2; magic-byte check Phase 7.1). Pure
// logic, unit-tested. Documents are processed locally only; nothing
// is uploaded anywhere. Declared MIME/extension alone is not trusted:
// the viewer reads the first bytes and verifyImportBytes confirms the
// file really is the PDF/image it claims to be, so a renamed
// ZIP/HTML/executable is rejected before any parser sees it.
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
// HEIC/HEIF (iPhone/iPad camera default) cannot be decoded by the
// viewer; it gets a specific, actionable error instead of a generic
// "unsupported type" (Phase 7.1).
const HEIC_TYPES = Object.freeze(['image/heic', 'image/heif',
  'image/heic-sequence', 'image/heif-sequence']);
const HEIC_EXTS = Object.freeze(['heic', 'heif']);
const HEIC_FAIL = () => fail('heic-unsupported',
  'HEIC/HEIF प्रतिमा चालत नाही. Photos मध्ये प्रतिमा उघडून '
  + 'Share करून JPG म्हणून पाठवा/जतन करा, किंवा PNG/JPG मध्ये '
  + 'रूपांतर करून पुन्हा निवडा.',
  'HEIC/HEIF images are not supported. Share/export the photo as '
  + 'JPG (or convert to PNG/JPG) and select it again.');

function extensionOf(file) {
  return String(file?.name || '').split('.').pop().toLowerCase();
}
export function isHeic(file) {
  return HEIC_TYPES.includes(String(file?.type || '').toLowerCase())
    || HEIC_EXTS.includes(extensionOf(file));
}

export function fileKind(file) {
  if (!file) return null;
  if (ACCEPTED_TYPES[file.type]) return ACCEPTED_TYPES[file.type];
  // Some iPadOS pickers report an empty MIME type; fall back to extension.
  return EXT_KIND[extensionOf(file)] ?? null;
}

/** @returns {{ok:true,kind:string}|{ok:false,error:string,messageMr:string,messageEn:string}} */
export function validateImport(file, limits = APP_CONFIG.limits) {
  if (!file) return fail('no-file', 'फाइल निवडली नाही.', 'No file was selected.');
  if (isHeic(file)) return HEIC_FAIL();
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

const startsWith = (b, sig, off = 0) =>
  sig.every((v, i) => b[off + i] === v);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

/**
 * Sniff the real format from magic bytes.
 * @param {Uint8Array} bytes first bytes of the file (>= 16 ideally)
 * @returns {'pdf'|'png'|'jpeg'|'webp'|'gif'|'bmp'|'heic'|'avif'|null}
 */
export function sniffFormat(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length < 4) return null;
  // PDF header may be preceded by junk; pdf.js searches the first
  // 1024 bytes, so mirror that instead of requiring offset 0.
  const head = b.subarray(0, Math.min(b.length, 1024));
  const pdfSig = ascii('%PDF-');
  for (let i = 0; i + pdfSig.length <= head.length; i++) {
    if (startsWith(head, pdfSig, i)) return 'pdf';
  }
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(b, ascii('GIF87a')) || startsWith(b, ascii('GIF89a'))) return 'gif';
  if (b.length >= 12 && startsWith(b, ascii('RIFF'))
    && startsWith(b, ascii('WEBP'), 8)) return 'webp';
  if (startsWith(b, ascii('BM'))) return 'bmp';
  // ISO-BMFF: bytes 4-7 'ftyp', brand at 8-11.
  if (b.length >= 12 && startsWith(b, ascii('ftyp'), 4)) {
    const brand = String.fromCharCode(...b.subarray(8, 12)).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heim', 'heis']
      .includes(brand)) return 'heic';
    if (brand === 'avif' || brand === 'avis') return 'avif';
  }
  return null;
}

const FORMAT_KIND = Object.freeze({
  pdf: 'pdf', png: 'image', jpeg: 'image', webp: 'image',
  gif: 'image', bmp: 'image',
});

/**
 * Verify magic bytes agree with the declared kind from
 * validateImport. A mismatch (renamed file, corrupt header) is a
 * clean typed error before pdf.js / the image decoder runs.
 */
export function verifyImportBytes(kind, bytes) {
  const format = sniffFormat(bytes);
  if (format === 'heic') return HEIC_FAIL();
  if (format === 'avif') {
    return fail('unsupported-type',
      'AVIF प्रतिमा चालत नाही. PNG/JPG मध्ये रूपांतर करून निवडा.',
      'AVIF images are not supported. Convert to PNG/JPG first.');
  }
  if (!format || FORMAT_KIND[format] !== kind) {
    return fail('type-mismatch',
      'फाइलचा प्रकार तिच्या नावाशी/प्रकाराशी जुळत नाही किंवा फाइल खराब आहे.',
      'The file contents do not match its declared type, or it is corrupt.');
  }
  return { ok: true, kind, format };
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
