# UI module (Phase 2 + 3)

- `viewer.js` — DOM wiring: import (drag-drop/picker), PDF.js/image
  preview, lazy thumbnails, zoom/fit, page navigation, progress/errors.
- `viewer-state.js` — pure viewer state (page/zoom/generation guard).
- `import-validation.js` — pure file type/size validation, Marathi +
  English messages.
- `ocr-panel.js` — Phase 3 OCR controls: languages (Sanskrit disabled,
  model not bundled), preprocessing/PSM choice, run page/all, cancel,
  retry, progress, editable text, confidence, low-confidence highlight,
  copy, .txt download. DOCX stays Phase 6.
