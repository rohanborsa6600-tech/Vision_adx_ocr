# Runtime sources

These files are deployed with the static website and served over HTTPS. No npm
installation, background service or offline application manifest is required.
The original npm distribution archives were checked against the registry's
SHA-512 integrity fields before copying. See npm-integrity.txt. This confirms
the package bytes supplied by the registry, not the safety of upstream code.

| Source | Copied resources | License |
|---|---|---|
| pdfjs-dist 6.5.438 | legacy/build/pdf.min.mjs and matching pdf.worker.min.mjs | Apache-2.0, pdf/LICENSE |
| jszip 3.10.1 | dist/jszip.min.js | MIT option, zip/LICENSE.markdown |
| tesseract.js 5.1.1 | dist/tesseract.min.js and worker.min.js with notices | Apache-2.0, ocr/LICENSE.md |
| tesseract.js-core 5.1.1 | SIMD and non-SIMD LSTM JS with embedded WASM | Apache-2.0, ocr/LICENSE |
| @tesseract.js-data/{mar,hin,eng} 1.0.0 | 4.0.0_best_int/*.traineddata.gz | [Tesseract data](https://github.com/tesseract-ocr/tessdata), Apache-2.0 |
| tesseract-ocr/tessdata_fast (official) | san.traineddata, stored as ocr/san.traineddata.gz.b64.1-4 | Apache-2.0 |
| @fontsource-variable/noto-sans-devanagari 5.3.2 | Latin and Devanagari normal variable WOFF2, prefixed with font- | OFL-1.1, font/font-LICENSE |

Serve .mjs as JavaScript and .traineddata.gz as an opaque gzip file without
an added Content-Encoding that unwraps the original bytes. The worker verifies
the bytes using fetch integrity. Optional tessdata_fast and tessdata_best
4.1.0 weights are requested only when selected. The six permitted CDN URLs
and their SHA-256 pins are in js/model-worker.js. New asset versions need a
review of the upstream artifact, hash changes and reruns of the browser suite.
Check this checkout with `sha256sum -c vendor/SHA256SUMS` from the root.
The manifest must itself come from a trusted revision.

## Sanskrit model (Phase 4)

- Source: official `tesseract-ocr/tessdata_fast` repository,
  `san.traineddata` (12,404,677 bytes), downloaded at development
  time only. Licence: Apache-2.0 (tessdata_fast LICENSE).
- SHA-256 of upstream `san.traineddata`:
  `a399958921c64e7d2319369ade1e74b4db2577744ac5bfeabd16663cf743b91c`
- Stored gzip-compressed then base64-encoded as
  `ocr/san.traineddata.gz.b64.1-4` (4 parts, 7,598,733 bytes total)
  because the repository push path accepts UTF-8 text only and
  rejects multi-megabyte single files. Decoded gzip is
  5,625,034 bytes, SHA-256
  `3472ab4542a28397139a1b26ee49d082d242a83f062992a4c33a31f9986a2ab4`
  (verified by scripts/verify-integrity.mjs).
- Runtime: `src/ocr/worker-wrapper.js` fetches the same-origin
  .b64 parts only when Sanskrit is loaded (on demand), decodes it
  inside the worker, and hands Tesseract the identical gzip bytes.
  No CDN or external request at runtime, ever.
