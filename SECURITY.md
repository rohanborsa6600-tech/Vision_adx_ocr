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

## Phase 7.1 नोंदी (2026-12-20)

- Import magic-byte तपासणी: घोषित MIME/extension वर विश्वास नाही;
  पहिले bytes तपासून PDF/PNG/JPEG/WebP/GIF/BMP खात्री केली जाते,
  renamed ZIP/HTML नाकारले जाते. HEIC/HEIF/AVIF ला स्पष्ट,
  कृतीयोग्य त्रुटी संदेश (JPG/PNG मध्ये रूपांतर करा).
- `frame-ancestors`: meta CSP मध्ये हा directive browser दुर्लक्षित
  करतात; तो फक्त HTTP response header म्हणून चालतो. GitHub Pages
  वर custom header देता येत नाही, त्यामुळे live वर हा header नाही
  (कमी धोका: clickjacking surface नाही — कोणताही संवेदनशील
  action/credential UI नाही). Staging/custom host वर खालील header
  लावावा (उदा. `_headers` फाइल किंवा nginx `add_header`):
  `Content-Security-Policy: frame-ancestors 'none'` आणि शक्य असल्यास
  संपूर्ण CSP header म्हणून. हे staging config वरच लागू करावे;
  live/production deploy Rohan च्या मंजुरीशिवाय नाही.
- GitHub Actions SHA pinning: `.github/workflows/` push Muse GitHub
  App ला 403 (workflows permission नाही), त्यामुळे हे Rohan ने स्वतः
  करायचे आहे. सध्याचे `@v4` tags खालील SHA वर pin करता येतील
  (2026-12-20 रोजी public API ने तपासलेले tag targets):
  `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (v4),
  `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020` (v4).
  Pin केल्यावर Dependabot/manual update ने SHA अद्ययावत ठेवावा.
