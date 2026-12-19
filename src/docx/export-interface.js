// DOCX export contract (Phase 1 interface only — exporter lands in Phase 6).
import { OcrError, ErrorCodes } from '../core/errors.js';

export async function exportDocx() {
  throw new OcrError(ErrorCodes.ENGINE_NOT_READY, 'DOCX export is implemented in Phase 6.');
}
