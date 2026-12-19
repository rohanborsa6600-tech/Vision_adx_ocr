# Phase Status

- Phase 0 ✅ audit · Phase 0.1 ✅ baseline मंजूर (2026-12-19)
- Phase 1 ✅ पूर्ण verified (2026-12-19): foundation `main` वर, backup
  branches exact SHA वर, CI green (run 50499005674), live site
  बदललेली नाही (`ef2bb65`). 15 obsolete legacy files main वर तसेच
  (मालक निर्णय) — production build allowlist मुळे build मध्ये येत नाहीत.
- Phase 2 ✅ UI/import/preview (2026-12-19): premium responsive UI,
  light/dark, drag-drop + picker आयात (PDF/प्रतिमा, प्रकार/आकार तपासणी),
  PDF.js पूर्वावलोकन, lazy thumbnails, zoom/fit, पान navigation,
  OCR मजकूर shell (engine Phase 3, बनावट निकाल नाही).
  स्थानिक: lint OK, 16/16 unit tests, integrity/fixtures/build OK;
  headless Chromium smoke: प्रतिमा + 251-पानी PDF आयात, navigation, zoom.
  iPad Safari प्रत्यक्ष चाचणी अपडताळलेली.
- Phase 3 ✅ स्थानिक OCR engine (2026-12-19, अप्रकाशित): self-hosted
  Tesseract.js worker (CSP, cache बंद), mar/hin/eng निवड/संयोग,
  preprocessing (deskew/Otsu/adaptive/contrast/blank), बाराखडी grid
  gutter-विस्तार, layout PSM, पानागणिक progress/cancel/retry, संपादनीय
  मजकूर + confidence + कमी-आत्मविश्वास ठळक + copy/.txt. संस्कृत model
  bundle नाही — UI मध्ये disabled, दावा नाही. DOCX Phase 6.
  Benchmark (खरा headless OCR): corpus auto CER 5.07%/WER 13.19%
  (baseline 5.62/17.72; लक्ष्य <5% अजून नाही), validation CER 5.33%.
  Unit tests 33/33, lint/integrity/fixtures/build OK, UI smoke
  (प्रतिमा/blank/251-पानी PDF पहिले पान) OK. iPad Safari अपडताळलेली.
  Live site बदललेली नाही (`ef2bb65`); production deploy नाही.
- Phase 4 ✅ अचूकता + संस्कृत (2026-12-19, अप्रकाशित): root cause —
  mar unicharset मध्ये ङ/ऋ/ॐ/ॲ नाहीत; selective candidate passes
  (mar+hin/mar+eng/san/adaptive/upscale2, grid mar+hin/hin) फक्त
  संशयित शब्दांवर, score-margin ने replacement, सर्व नोंदवलेले,
  dictionary/invention नाही. Grid gutter 3.2× + nukta/ZWJ blacklist.
  संस्कृत: official tessdata_fast san self-hosted (.b64, Apache-2.0,
  SHA-256 pinned), on-demand, UI enabled. Dev/holdout split नोंदवला.
  Benchmark: corpus CER 5.07%→**3.32%**/WER 13.19%→9.28% (लक्ष्य <2%
  **गाठले नाही** — grid पाने model-मर्यादित), validation 5.33%→**1.92%**.
  Unit tests 40/40, lint/integrity/fixtures/build + UI smoke OK.
  Live site बदललेली नाही (`ef2bb65`); production deploy नाही.
- Phase 5 ✅ layout/structure (2026-12-19, अप्रकाशित): structured
  document model (pages→blocks, schema vision-adx-ocr/structure@1),
  headings/paragraphs/lists/quotations/footnotes/headers/footers/
  page numbers, दोन-स्तंभ reading order (gutter), ruled tables
  (merged cells) + whitespace-grid tables, illustration regions,
  completeness check (प्रत्येक शब्द नेमका एकदाच), UI outline +
  structure JSON export. Ruled-table OCR साठी ruling lines फक्त
  recognition पुरत्या पुसल्या जातात; रचना मूळ प्रतिमेवरून.
  Layout fixtures (synthetic, labelled) 20/20; market table 4×3.
  OCR regression नाही: corpus CER 3.32%/WER 9.28%, validation
  1.92%/6.32% (Phase 4 शी identical). Unit tests 47/47.
  Regression ledger: docs/REGRESSION_LEDGER.md.
  Live site बदललेली नाही (`ef2bb65`); production deploy नाही.
- Phase 6 ✅ DOCX export (2026-12-19, अप्रकाशित): OOXML generator
  (`src/docx/docx.js`, vendor JSZip, पूर्णपणे local), styles
  (Title/Subtitle/H1–H6/Normal/Quote/List/Footnote/Header/Footer/TOC),
  Devanagari complex-script fonts + mr/hi/sa/en lang, numbering,
  footnotes, header/footer + PAGE field, TOC field + updateFields,
  native tables (gridSpan + vMerge/rowSpan), illustration crop embed
  किंवा explicit placeholder, unassigned section, page breaks.
  तीन प्रकार: Original/Clean/Publication (फक्त typography, मजकूर
  तसाच). संपादित मजकूर authoritative: unchanged→structure,
  mapped→block मध्ये, diverged→पूर्ण मजकूर fallback paragraphs
  (शून्य गळती). पाच-पट पडताळणी (`src/docx/validate.js`):
  completeness/Unicode/structure/package + rendering
  (LibreOffice headless सिद्ध; Word/Pages अपडताळलेले).
  Bold/italic/underline: Tesseract विश्वसनीयपणे देत नाही — शोधून
  लावले नाहीत (explicit runs असल्यासच). Unit tests 60/60,
  headless OCR→DOCX (clean 30/30, market table 13/13 शब्द),
  251-पानी synthetic DOCX ~0.2s + cancel/repeat.
  OCR regression नाही: corpus CER 3.32%/WER 9.28%, validation
  1.92%/6.32% (Phase 5 शी identical); layout fixtures 20/20.
  Live site बदललेली नाही (`ef2bb65`); production deploy नाही.
- Phase 7 ✅ संपूर्ण audit + bug fixing (2026-12-19/20, अप्रकाशित):
  DOCX adversarial audit (edited-table मजकूर गळती, table silent-loss,
  TOC duplication, OOXML child-order, XML injection, footnote anchor,
  Devanagari numbering hindiNumbers/hindiVowels/hindiConsonants) दुरुस्त;
  character-level completeness 223/223 (3 modes), sample 479/479.
  Performance: पूर्ण 251-पानी OCR 23.9 मि, peak main heap ~206MB,
  DOCX ~0.65s, cancel/retry/leak cycles स्थिर. Security: pdf.js v6
  destroy bug (HIGH) दुरुस्त, canvas pixel caps, XSS/malicious PDF/
  network audit पास (0 external). OCR: punctuation-append candidate
  guard — validation CER 1.92%→1.75%, lan54 7→6, lan70 6→5 edits;
  corpus CER 3.32% unchanged; margin-12 प्रयोग नाकारला (वाईट).
  Tests 77/77. **Production verdict: NO-GO** — iPad Safari प्रत्यक्ष,
  Word/Pages, खऱ्या पुस्तकांचे scan अजून अपडताळलेले.
  Live site बदललेली नाही (`ef2bb65`); production deploy नाही.
- Phase 7.1 ✅ code stabilization (2026-12-20, अप्रकाशित, v0.7.1):
  adaptive device profile (iPad/constrained: primary+1 candidate
  worker, preview 8 MP, OCR 9 MP cap, worker recycling 25/50 पाने;
  standard: Phase 7 वर्तन), memory release (gray/canvas), ETA +
  सरासरी/पान + 50/100-पान इशारा व cancel/resume, import magic-byte
  तपासणी + HEIC स्पष्ट त्रुटी. Tests 92/92.
  Benchmark rerun identical: corpus CER 3.32%/WER 9.28%, validation CER 1.75%/WER 5.26% (Phase 7 शी तंतोतंत).
  Production verdict अजून **NO-GO** — iPad Safari प्रत्यक्ष,
  Word/Pages, खऱ्या पुस्तकांचे scan अपडताळलेले.
  Live site बदललेली नाही (`ef2bb65`); production deploy नाही.
