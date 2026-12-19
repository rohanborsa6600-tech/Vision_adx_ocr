// Typed errors so failures are never disguised as successful output.
export class OcrError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'OcrError';
    this.code = code;
  }
}
export const ErrorCodes = Object.freeze({
  ENGINE_NOT_READY: 'ENGINE_NOT_READY',
  EMPTY_RESULT: 'EMPTY_RESULT',
  UNSUPPORTED_FILE: 'UNSUPPORTED_FILE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  LANGUAGE_UNAVAILABLE: 'LANGUAGE_UNAVAILABLE',
  OCR_CANCELLED: 'OCR_CANCELLED',
  OCR_FAILED: 'OCR_FAILED',
});
