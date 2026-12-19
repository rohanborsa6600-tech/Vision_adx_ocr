# Changelog

## 0.7.0 — Phase 7 audit + bug fixing (2026-12-20, अप्रकाशित)
- DOCX: edited-table text loss, table silent-loss/span clamp, TOC
  field-result + TOCHeading, OOXML schema child-order, XML
  injection sanitisation, footnote anchor after table, CR/tab/
  lone-surrogate handling, Devanagari/alpha list numbering +
  startOverride, validator char-level completeness + reference
  integrity. Adversarial tests 12 नवीन.
- Viewer/security: pdf.js v6 loadingTask.destroy fix (close/reopen),
  enableScripting/enableXfa false, canvas pixel caps (16MP/12MP),
  download revoke 10s. Security tests 4 नवीन.
- OCR: candidate punctuation-append guard (पयः→पयः॥ नाकारले);
  validation CER 1.92%→1.75%, corpus 3.32% unchanged.
- Full 251-page OCR measured: 23.9 min, peak main heap ~206 MB.
- Tests 77/77. Production verdict NO-GO (iPad/Word/Pages/real scans
  unverified). Live unchanged, no deploy.

## 0.6.0 — Phase 6 DOCX export (2026-12-19, अप्रकाशित)
- OOXML DOCX generator (`src/docx/docx.js` + `validate.js`, self-hosted
  JSZip vendor, fully local): content-types/rels/styles/numbering/
  settings/fontTable/header/footer/footnotes/media parts, Devanagari
  complex-script runs (w:cs, szCs, mr-IN/hi-IN/sa-IN/en-US), TOC field
  + updateFields, PAGE field, native tables with gridSpan/vMerge
  (layout now detects rowSpan from missing horizontal rulings),
  illustration crop embedding or explicit placeholder, unassigned
  section, page breaks between source pages.
- Original/Clean/Publication modes (typography only, text unchanged);
  UI mode/header-footer/TOC controls, progress, cancel, repeat,
  validation summary distinguishing OCR-side vs DOCX-side issues.
- Authoritative edited text: structure / edited-mapped /
  edited-fallback routes, zero silent loss, reported per page.
- Five-pass validation; LibreOffice headless rendering verified on
  the synthetic sample, Word/Pages unverified. No invented
  bold/italic/underline (Tesseract does not report them reliably).
- Tests 60/60; OCR benchmark identical to Phase 5 (corpus CER
  3.32%/WER 9.28%, validation 1.92%/6.32%); layout 20/20.

## 0.5.0 — Phase 5 layout/structure (2026-12-19, अप्रकाशित)
- Structured document model (`src/layout/layout.js`, schema
  `vision-adx-ocr/structure@1`): headings, paragraphs, lists,
  quotations, footnotes, headers/footers/page numbers (marked,
  never deleted), two-column reading order, ruled tables with
  merged cells, whitespace-grid tables, illustration regions,
  word completeness check (no word dropped or duplicated).
- UI: structure outline with type badges + reading order, structure
  JSON export. Editable OCR text unchanged.
- Ruled tables: ruling lines erased for recognition only; layout
  recovered from the original image.
- Regression ledger `docs/REGRESSION_LEDGER.md`; layout benchmark
  `scripts/layout-benchmark.mjs` (synthetic fixtures labelled).

## 0.1.0 — Phase 1 foundation (2026-12-19, अपूर्ण/अप्रकाशित)
- नवीन modular रचना `main` वर (स्थानिक तयार; push backup tags नंतर).
- जुना CDN-आधारित source काढला; corpus/validation/CSV/legacy scripts/
  अहवाल/vendor integrity जपले.
- Strict CSP, local-only invariants, unit tests, CI + manual-only deploy.

## 0.2.0 — Phase 2 UI/import/preview (2026-12-19, अप्रकाशित)
- Premium responsive UI (iPad/desktop), light/dark, accessible controls.
- PDF/प्रतिमा drag-drop + picker आयात, मराठी/English त्रुटी संदेश.
- Self-hosted PDF.js पूर्वावलोकन, lazy thumbnails, zoom/fit, navigation.
- OCR shell फक्त; engine Phase 3. कोणताही बनावट निकाल नाही.

## 0.3.0 — Phase 3 local OCR engine (2026-12-19, अप्रकाशित)
- Self-hosted Tesseract.js OCR: mar/hin/eng, पानागणिक PDF/प्रतिमा,
  progress/cancel/retry, संपादनीय मजकूर, confidence, कमी-आत्मविश्वास
  शब्द, copy/.txt download. संस्कृत model नाही (disabled, प्रामाणिक नोंद).
- Preprocessing: deskew (projection profile), contrast, Otsu, adaptive,
  isolated-pixel denoise (मात्रा जपून), conservative blank detection.
- बाराखडी grid gutter-विस्तार + layout-आधारित PSM निवड (benchmark पुरावा).
- CER/WER metrics + headless benchmark/smoke harness (`scripts/`).
- Corpus auto CER 5.07%/WER 13.19% (baseline 5.62/17.72 पेक्षा चांगले;
  <5% लक्ष्य अजून नाही). Live site/deploy बदललेला नाही.

## 0.4.0 — Phase 4 accuracy + Sanskrit (2026-12-19, अप्रकाशित)
- Root cause: mar unicharset मध्ये ङ/ऋ/ॐ/ॲ नाहीत (hin: ऋ; san: ङ/ऋ/ॐ).
- Selective candidate passes (फक्त संशयित शब्द असलेल्या पानांवर):
  mar+hin, mar+eng (script-garbage), san, adaptive, upscale2 (तक्ता);
  grid साठी mar+hin/hin. Score-margin replacement, सर्व नोंदवलेले;
  dictionary/silent invention नाही. स्वच्छ पाने candidate शिवाय.
- Grid gutter 3.2× row-height + nukta/ZWJ/ZWNJ/stress blacklist.
- संस्कृत enabled: official tessdata_fast san.traineddata self-hosted
  base64 asset (Apache-2.0, SHA-256 pinned), worker wrapper ने
  on-demand decode; runtime CDN/external request नाही.
- Dev/holdout split + per-image CSV (`tests/phase4-accuracy.csv`).
- Corpus CER 5.07%→3.32% (लक्ष्य <2% गाठले नाही, grid मर्यादा),
  validation CER 5.33%→1.92%. Live/deploy बदललेला नाही.
