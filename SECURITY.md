# Security

- Strict CSP: `default-src 'self'`, `connect-src 'self' blob:`,
  `object-src 'none'`, `frame-ancestors 'none'` (meta; GitHub Pages वर
  header मर्यादा नोंदवलेली आहे).
- कोणताही बाह्य fetch नाही; CDN OCR paths काढले. Lint हे तपासतो.
- Secrets नाहीतच (local-only); `.env*` gitignore; `.env.example` फक्त नोंद.
- दस्तऐवज content localStorage/sessionStorage मध्ये कधीही नाही.
- Vendor assets SHA-256 ने पडताळले जातात (`npm run verify:integrity`).
- File type/size validation Phase 2 मध्ये; malicious PDF: corrupt/embedded-JS चाचणी Phase 7 मध्ये (scripting/XFA बंद).
  त्रुटी कधीही यश म्हणून दाखवायची नाही (typed errors).
- OCR (Phase 3): worker/WASM/traineddata फक्त `vendor/ocr/` (त्याच origin);
  `cacheMethod: 'none'`; निकाल/दस्तऐवज web storage मध्ये नाही.
  संस्कृत model self-hosted bundle आहे (tessdata_fast, SHA-256 पडताळलेले, on-demand decode); CDN मार्ग नाही.
