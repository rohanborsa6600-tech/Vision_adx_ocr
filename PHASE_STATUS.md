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
- पुढील: Phase 3 (स्थानिक OCR engine) — आधी Rohan कडून खऱ्या मराठी
  पुस्तकांचे scan + संदर्भ मजकूर आवश्यक.
