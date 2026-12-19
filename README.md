# VISION ADX OCR

मराठी-प्रथम, पूर्णपणे **local** OCR — scanned PDF / प्रतिमा / जुनी छापील पुस्तके
यांचे editable Unicode DOCX मध्ये रूपांतरण. Hindi, Sanskrit (ऐच्छिक,
on-demand) आणि English समर्थन नियोजित.

> **स्थिती: Phase 6 — DOCX export (अप्रकाशित).** मराठी/हिन्दी/
> English/संस्कृत OCR + रचना ओळख + Unicode DOCX निर्यात पूर्णपणे
> उपकरणावर चालते (Original/Clean/Publication प्रकार, TOC, तळटिपा,
> तक्ते, header/footer). Live site अजून जुनीच आहे; अपूर्ण build
> कधीही auto-deploy होत नाही.

## तत्त्वे
- दस्तऐवज उपकरणाबाहेर जात नाही. Google Drive OCR / Gemini / cloud OCR नाही.
- सर्व dependencies self-hosted (`vendor/`), pinned, SHA-256 पडताळणीसह. CDN नाही.
- मजकूर कधीही शोधून लावला/वगळला जात नाही; अनिश्चित मजकूर नोंदवला जातो.
- अचूकतेचा दावा फक्त मोजमापाने. Phase 4: corpus CER 3.32% / WER 9.28%,
  validation CER 1.92% (लहान कृत्रिम corpus; production certification नाही).

## विकास
```sh
npm run lint            # syntax + CSP + local-only invariants
npm test                # unit tests (node:test, zero dependencies)
npm run verify:integrity
npm run verify:fixtures
npm run build           # dist/ तयार करते
```
Node >= 20. कोणतेही npm dependency नाही.
Headless OCR benchmark/smoke (CI मध्ये नाही, जड आहे):
`CHROME_BIN=<chromium> bun scripts/benchmark-ocr.mjs [--smoke]`
DOCX तपासणी: `bun scripts/docx-check.mjs [out.docx]` (LibreOffice
असल्यास rendering pass), `CHROME_BIN=<chromium> bun scripts/docx-browser-smoke.mjs`

दस्तऐवज: [ARCHITECTURE](ARCHITECTURE.md) · [ROADMAP](ROADMAP.md) ·
[SECURITY](SECURITY.md) · [PRIVACY](PRIVACY.md) · [TESTING](TESTING.md) ·
[BENCHMARKS](BENCHMARKS.md) · [PHASE_STATUS](PHASE_STATUS.md) ·
जुने अहवाल: `docs/legacy/`
