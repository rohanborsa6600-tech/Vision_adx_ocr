# Workers

Phase 3 worker wiring lives in `src/ocr/engine.js`: it loads
`vendor/ocr/tesseract.min.js`, then creates the worker with
`workerPath`/`corePath`/`langPath` all under `vendor/ocr/` on this
origin, `gzip: true`, `cacheMethod: 'none'`. No CDN, no external fetch
(enforced by CSP `connect-src 'self' blob:`). Sanskrit needs
`vendor/ocr/san.traineddata.gz` self-hosted first; it is absent.
