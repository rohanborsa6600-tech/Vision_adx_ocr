# Workers

Phase 3 adds the self-hosted Tesseract.js worker wiring here.
All worker/WASM/traineddata assets are served from `vendor/` on this origin.
No CDN, no external fetch (enforced by CSP `connect-src 'self' blob:`).
