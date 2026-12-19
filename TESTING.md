# Testing

- `npm test` — `tests/unit/` (node:test): config invariants, Devanagari
  Unicode validation, empty-OCR confidence regression, preprocessing
  (blank/Otsu/adaptive/deskew/matra-preservation), result normalization
  (bbox-less text, reading order, low-confidence), CER/WER metrics,
  language availability (Sanskrit self-hosted), candidate-pass merge rules (Phase 4).
- `npm run lint` — syntax, CSP, no-external-URL, no-web-storage invariants.
- `npm run verify:integrity` — vendor SHA-256. `verify:fixtures` — preserved
  corpus/validation/CSV अस्तित्व + JSON parse.
- `scripts/benchmark-ocr.mjs` — headless Chromium मध्ये खरा OCR:
  corpus/validation auto multipass विरुद्ध single-pass, dev/holdout
  split, संस्कृत scan + synthetic श्लोक; `--smoke` = UI OCR.
  जड असल्याने CI मध्ये नाही; स्थानिक चालवावे (`CHROME_BIN` लागतो).
- `tests/unit/docx.test.js` (Phase 6) — synthetic structure fixtures:
  मराठी पुस्तक/संस्कृत श्लोक/mixed, merged+vertical tables, lists,
  multi-column order, footnotes, header/footer, TOC, 3 modes
  (मजकूर तसाच), edited-text routes, unassigned, illustration
  embed/placeholder, vendor JSZip round-trip, 251-पानी
  timing/cancel/repeat.
- `scripts/docx-check.mjs` — synthetic sample DOCX + पाच-पट पडताळणी;
  LibreOffice असल्यास PDF/TXT rendering तुलना (Word/Pages दावा नाही).
- `scripts/docx-browser-smoke.mjs` — headless Chromium: खरा UI
  OCR→DOCX download + reparse (corpus clean, validation market).
- Legacy browser/benchmark scripts: `tests/legacy/` (संदर्भ फक्त).
- iPad Safari प्रत्यक्ष चाचणी अपडताळलेली आहे; Phase 9 पूर्वी smoke test आवश्यक.

## Obsolete legacy files

Main वर ठेवलेले 15 obsolete legacy files production build मध्ये नाहीत:
build allowlist फक्त `index.html`, `src/`, `vendor/`; `scripts/build.mjs`
output मध्ये obsolete path आढळल्यास fail होतो आणि
`tests/unit/build-manifest.test.js` हेच invariant तपासतो.
