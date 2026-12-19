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
| @fontsource-variable/noto-sans-devanagari 5.3.2 | Latin and Devanagari normal variable WOFF2, prefixed with font- | OFL-1.1, font/font-LICENSE |

Serve .mjs as JavaScript and .traineddata.gz as an opaque gzip file without
an added Content-Encoding that unwraps the original bytes. The worker verifies
the bytes using fetch integrity. Optional tessdata_fast and tessdata_best
4.1.0 weights are requested only when selected. The six permitted CDN URLs
and their SHA-256 pins are in js/model-worker.js. New asset versions need a
review of the upstream artifact, hash changes and reruns of the browser suite.
Check this checkout with `sha256sum -c vendor/SHA256SUMS` from the root.
The manifest must itself come from a trusted revision.
