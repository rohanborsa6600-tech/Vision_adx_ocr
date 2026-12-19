# Testing

- `npm test` — `tests/unit/` (node:test): config invariants, Devanagari
  Unicode validation, empty-OCR confidence regression.
- `npm run lint` — syntax, CSP, no-external-URL, no-web-storage invariants.
- `npm run verify:integrity` — vendor SHA-256. `verify:fixtures` — preserved
  corpus/validation/CSV अस्तित्व + JSON parse.
- Legacy browser/benchmark scripts: `tests/legacy/` (संदर्भ; नवीन harness
  Phase 3/7 मध्ये corpus वर पुन्हा बांधला जाईल — जड OCR CI मध्ये नाही).
- iPad Safari प्रत्यक्ष चाचणी अपडताळलेली आहे; Phase 9 पूर्वी smoke test आवश्यक.
