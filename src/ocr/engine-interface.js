// OCR engine contract (Phase 1 interface only — engine lands in Phase 3).
// Implementations must be fully local/self-hosted. No cloud OCR, no Drive OCR,
// no Gemini, no external document transfer of any kind.
import { OcrError, ErrorCodes } from '../core/errors.js';

/**
 * @typedef {Object} OcrPageResult
 * @property {string} text        Recognized Unicode text (never invented).
 * @property {number|null} confidence  0-100, or null when unknown.
 *                                    Empty text must NOT report 100.
 * @property {Array} words        Word boxes when the engine provides them.
 */

export class OcrEngine {
  async init() {
    throw new OcrError(ErrorCodes.ENGINE_NOT_READY, 'OCR engine is implemented in Phase 3.');
  }
  async recognizePage() {
    throw new OcrError(ErrorCodes.ENGINE_NOT_READY, 'OCR engine is implemented in Phase 3.');
  }
  async terminate() {}
}

/** Guard against the historical bug: empty OCR reporting 100% confidence. */
export function assertHonestResult(result) {
  if (!result || typeof result.text !== 'string') {
    throw new OcrError(ErrorCodes.EMPTY_RESULT, 'OCR result has no text field.');
  }
  if (result.text.trim() === '' && result.confidence === 100) {
    throw new OcrError(
      ErrorCodes.EMPTY_RESULT,
      'Empty OCR output must not report 100% confidence.',
    );
  }
  return result;
}
