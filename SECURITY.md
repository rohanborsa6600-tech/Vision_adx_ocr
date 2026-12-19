# Security

- Strict CSP: `default-src 'self'`, `connect-src 'self' blob:`,
  `object-src 'none'`, `frame-ancestors 'none'` (meta; GitHub Pages वर
  header मर्यादा नोंदवलेली आहे).
- कोणताही बाह्य fetch नाही; CDN OCR paths काढले. Lint हे तपासतो.
- Secrets नाहीतच (local-only); `.env*` gitignore; `.env.example` फक्त नोंद.
- दस्तऐवज content localStorage/sessionStorage मध्ये कधीही नाही.
- Vendor assets SHA-256 ने पडताळले जातात (`npm run verify:integrity`).
- File type/size validation, malicious PDF संरक्षण: Phase 2/3/8 मध्ये,
  tests सह. त्रुटी कधीही यश म्हणून दाखवायची नाही (typed errors).
