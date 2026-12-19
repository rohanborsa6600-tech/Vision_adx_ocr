# Architecture

## निर्णय (Phase 0.1 मंजूर)
- त्याच repo च्या `main` वर पुनर्बांधणी; इतिहास व branches जपले; backup tags
  replacement पूर्वी. Force-push नाही.
- **Strictly local, self-hosted OCR.** Drive/Gemini/cloud/paid OCR नाही.
- GitHub Pages URL तोच; deploy फक्त manual approval ने (workflow_dispatch).
- Sanskrit ऐच्छिक, on-demand (मोठे model); खरे पुस्तक scan Phase 3 पूर्वी.

## Stack (Phase 1)
- Vanilla ES modules + JSDoc types; zero npm dependencies; Node >= 20 tooling
  (`node --test`, stdlib build/lint scripts). कारण: iPad Safari सुसंगतता,
  कमी dependency धोका, reproducible build, मोफत hosting. TypeScript/Vite
  गरज पडल्यास नंतर मोजमापाने — आत्ता अनावश्यक गुंतागुंत नाही.
- Runtime assets self-hosted: Tesseract.js 5.1.1 + WASM core, PDF.js 6.5.438,
  JSZip 3.10.1, Noto Sans Devanagari (Fontsource 5.3.2) — `vendor/README.md`,
  `vendor/SHA256SUMS` पहा. mar/hin/eng traineddata repo मध्ये; san नाही.

## रचना
```
index.html            shell (strict CSP)
src/main.js           shell bootstrap
src/core/             config, unicode validation, errors
src/ocr/              engine contract (Phase 3 implementation)
src/docx/             export contract (Phase 6)
src/ui/               Phase 2
src/workers/          Phase 3 worker wiring
vendor/               pinned self-hosted assets + licenses + SHA256SUMS
tests/unit/           node:test unit tests
tests/corpus/         preserved benchmark corpus
tests/validation/     preserved validation fixtures
tests/legacy/         preserved legacy scripts (reference/rewrite)
docs/legacy/          preserved Marathi phase reports
scripts/              lint / build / integrity / fixtures
.github/workflows/    ci.yml (every push), deploy.yml (manual only)
```
