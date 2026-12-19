# UI module (Phase 2)

- `viewer.js` — DOM wiring: import (drag-drop/picker), PDF.js/image
  preview, lazy thumbnails, zoom/fit, page navigation, progress/errors.
- `viewer-state.js` — pure viewer state (page/zoom/generation guard).
- `import-validation.js` — pure file type/size validation, Marathi +
  English messages.
OCR text panel is an honest empty shell; the engine arrives in Phase 3.
