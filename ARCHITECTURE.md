# Architecture

## निर्णय (Phase 0.1 मंजूर)
- त्याच repo च्या `main` वर पुनर्बांधणी; इतिहास व branches जपले; backup tags
  replacement पूर्वी. Force-push नाही.
- **Strictly local, self-hosted OCR.** Drive/Gemini/cloud/paid OCR नाही.
- GitHub Pages URL तोच; deploy फक्त manual approval ने (workflow_dispatch).
- Sanskrit ऐच्छिक, on-demand (मोठे model); खरे पुस्तक scan Phase 3 पूर्वी.

## Stack (Phase 4 पर्यंत)
- Vanilla ES modules + JSDoc types; zero npm dependencies; Node >= 20 tooling
  (`node --test`, stdlib build/lint scripts). कारण: iPad Safari सुसंगतता,
  कमी dependency धोका, reproducible build, मोफत hosting. TypeScript/Vite
  गरज पडल्यास नंतर मोजमापाने — आत्ता अनावश्यक गुंतागुंत नाही.
- Runtime assets self-hosted: Tesseract.js 5.1.1 + WASM core, PDF.js 6.5.438,
  JSZip 3.10.1, Noto Sans Devanagari (Fontsource 5.3.2) — `vendor/README.md`,
  `vendor/SHA256SUMS` पहा. mar/hin/eng traineddata repo मध्ये; san (tessdata_fast) base64 asset म्हणून, worker wrapper ने on-demand decode.

## रचना
```
index.html            shell (strict CSP)
src/main.js           shell bootstrap
src/core/             config, unicode validation, errors
src/ocr/              preprocess (deskew/Otsu/adaptive/contrast/blank),
                      grid, engine (self-hosted Tesseract.js workers),
                      candidates (Phase 4 दुसरी तपासणी), worker-wrapper
                      (san .b64 decode), result, CER/WER metrics
src/docx/             export contract (Phase 6)
src/ui/               viewer (Phase 2) + OCR panel (Phase 3)
src/workers/          worker wiring नोंद (engine.js मध्ये प्रत्यक्ष)
vendor/               pinned self-hosted assets + licenses + SHA256SUMS
tests/unit/           node:test unit tests
tests/corpus/         preserved benchmark corpus
tests/validation/     preserved validation fixtures
tests/legacy/         preserved legacy scripts (reference/rewrite)
docs/legacy/          preserved Marathi phase reports
scripts/              lint / build / integrity / fixtures / benchmark-ocr
.github/workflows/    ci.yml (every push), deploy.yml (manual only)
```

## OCR pipeline (Phase 3)
पानागणिक: PDF page ~300 dpi (12 MP cap) किंवा प्रतिमा (लहान असल्यास
upscale) → grayscale → preprocessing (auto/raw/contrast/Otsu/adaptive/
deskew; निवड benchmark पुराव्याने, `BENCHMARKS.md`) → self-hosted
Tesseract.js worker (`vendor/ocr/`, CSP `connect-src 'self' blob:`,
`cacheMethod: 'none'` — traineddata web storage मध्ये नाही) →
result normalization (bbox-less मजकूर जपला जातो, रिकामे पान =
confidence `null`, reading order, कमी-आत्मविश्वास शब्द, Unicode
तपासणी — मजकूर कधीही गुपचूप बदलला जात नाही).
भाषा: mar (default) / hin / eng निवडता/एकत्र करता येतात. **संस्कृत:
`vendor/ocr/san.traineddata.gz` हे self-hosted asset अजून नाही, म्हणून
संस्कृत OCR उपलब्ध नाही** (UI मध्ये disabled + स्पष्ट नोंद; CDN fallback
कधीही नाही). ते asset जोडताना SHA-256 `vendor/SHA256SUMS` मध्ये pin
करून config मध्ये `available: true` करावे लागेल.
Cancel = worker terminate (Tesseract ला soft-cancel नाही); retry =
नवीन worker. निकाल फक्त स्मृतीत; web storage मध्ये दस्तऐवज नाही.

## OCR pipeline (Phase 4 candidate passes)
Primary pass नंतर संशयित शब्द असल्यासच selective candidate passes:
mar+hin (ऋ), mar+eng (मिश्र English garbage), san (ङ/ॐ), adaptive
preprocessing, upscale2 (तक्ता-सदृश); grid पानांवर mar+hin/hin.
Replacement फक्त bbox-aligned score-margin पुराव्याने; सर्व
replacements result मध्ये नोंदवलेले. Dictionary/invention नाही.
जास्तीत जास्त 3 workers (primary + 2 candidate LRU cache).
