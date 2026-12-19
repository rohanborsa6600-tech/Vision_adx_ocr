# Roadmap (Phase 0–10)

प्रत्येक phase: plan → implementation → tests → regression → docs →
commit/push → remote/CI पडताळणी → मराठी अहवाल → **मंजुरीची प्रतीक्षा**.

- Phase 0: audit ✅ · Phase 0.1: baseline (CER 5.62/WER 17.72 ऐतिहासिक) ✅
- Phase 1: foundation, CI, manual deploy, security defaults ✅
- Phase 2: premium UI, import, preview, thumbnails, zoom ✅
- Phase 3: local OCR engine (Tesseract.js), model निवड मोजमाप ✅
  (खरे पुस्तक scan अजून मिळालेले नाहीत — Phase 4 पूर्वअट)
- Phase 4: Marathi/Hindi/Sanskrit/English अचूकता; Sanskrit on-demand ✅
  (corpus CER 3.32%; <2% लक्ष्य grid मर्यादेमुळे गाठले नाही)
- Phase 5: layout, tables, columns, reading order
- Phase 6: Unicode DOCX export + ५-पट पडताळणी ✅ (2026-12-19, अप्रकाशित)
- Phase 7: accuracy optimization, benchmarking, regression
- Phase 8: privacy/security/performance, मोठे दस्तऐवज
- Phase 9: PWA, deployment, iPad Safari व cross-browser चाचणी
- Phase 10: स्वतंत्र audit, release verification, production deployment

लक्ष्य: प्रारंभी CER < 5%; प्रगत CER < 1% स्वच्छ दस्तऐवजांवर.
100% दावा पुराव्याशिवाय कधीही नाही.
