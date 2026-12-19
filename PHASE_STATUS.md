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
- पुढील: Phase 4 (अचूकता) — आधी Rohan कडून खऱ्या मराठी पुस्तकांचे
  scan + संदर्भ मजकूर आवश्यक; संस्कृत asset निर्णयही तेव्हाच.
