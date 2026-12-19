# Benchmarks

## Phase 3 मोजमाप (2026-12-19, headless Chromium 159, खरा OCR)

पद्धत: Phase 0.1 शी identical — NFC + whitespace संक्षेपण, codepoint
Levenshtein CER, शब्द Levenshtein WER. Corpus: `tests/corpus/` (10 प्रतिमा),
validation: `tests/validation/` (18 प्रतिमा). Harness:
`scripts/benchmark-ocr.mjs` (CI मध्ये नाही; `CHROME_BIN` लागतो).
Dataset लहान/कृत्रिम आहे — हे production accuracy certification नाही.

### Corpus (2349 अक्षरे / 614 शब्द)

| Config | CER | WER | वेळ (10 पाने) |
|---|---|---|---|
| ऐतिहासिक baseline (Phase 0.1) | 5.62% (132) | 17.72% (109) | — |
| raw (mar, PSM auto) | 23.54% (553) | 81.76% (502) | ~18s |
| contrast | 23.54% | 81.43% | ~18s |
| Otsu | 24.35% | 81.92% | ~18s |
| adaptive | 23.54% | 81.92% | ~18s |
| deskew-contrast | 23.63% | 81.43% | ~18s |
| raw PSM 6 / PSM 11 | 23.50% / 23.58% | 81.76% | ~17s |
| **auto (Phase 3 धोरण)** | **5.07% (119)** | **13.19% (81)** | ~19s |
| auto mar+eng | 10.47% | 20.03% | ~21s |
| auto mar+hin+eng | 9.79% | 19.22% | ~24s |

**लक्ष्य CER < 5% अजून गाठलेले नाही** (5.07%); baseline पेक्षा CER/WER
दोन्ही चांगले. Raw/Otsu/adaptive वाईट दिसतात कारण बाराखडी grid पाने
(letters*) शब्द म्हणून वाचली जात नाहीत — अक्षरे एकत्र चिकटतात.

### Auto धोरण (पुराव्याने निवडलेले)
- बाराखडी grid ओळख → gutter विस्तार (~2.2× row-height) + PSM 6:
  letters CER 40/33/32% → 9.0/5.3/6.6%.
- तिरकसपणा ≥0.7° → deskew (फक्त भूमिती; contrast सह मोजमापात वाईट).
  skew.png: −3° ओळख, CER 2.42% → 1.93%.
- फिकट शाई (inkMean > 130) → contrast stretch. faint: 1.93% → 1.45%.
  स्वच्छ/blur पानांवर stretch हानिकारक, म्हणून raw.
- विरळ/एक-ओळ/तक्ता-सदृश layout → PSM 6 (PSM 11 वर श्री/क्ष/ळी/र्क
  रिकामे येतात; PSM 6 वर बरोबर). सामान्य मजकूर → PSM 3.
- रिकामे पान: conservative blank detection, engine चालत नाही,
  confidence `null` (100% कधीही नाही).
- भाषा: default फक्त mar. mar+eng एकत्र केल्यास corpus वाईट (grid वर
  English हस्तक्षेप), पण मिश्र मजकुरावर (train/clinic) mar+eng ने
  CER 26/22% → 0%. म्हणून English हा वापरकर्त्याचा पर्याय, default नाही.

### Validation (1200 अक्षरे / 190 शब्द, auto, mar)
**CER 5.33% (64/1200), WER 10.53% (20/190)**, ~22s / 18 प्रतिमा.
- परिच्छेद + degraded + historical-typeset: CER 0.37% (2/546).
- isolated (क्ष/ळी/र्क/कं): सर्व बरोबर.
- तक्ते: market 8.51%, library 4.55% (PSM 6 मुळे; PSM 3 वर market 66%).
- मिश्र English (फक्त mar): train 26.09%, clinic 22.41% — English
  निवडल्यास दोन्ही 0% (मोजलेले).
- संस्कृत scan (lan54/lan70, mar model ने): 2.61% / 8.86%.
  **संस्कृत model bundle नाही** (`vendor/ocr/san.traineddata.gz` आवश्यक);
  संस्कृत OCR उपलब्ध असल्याचा दावा नाही.
- conjuncts: marks 7.94%, vowels 4.72%.

### ज्ञात दोष (लपवलेले नाहीत)
- वाङ्मय → वाद्य, अॅप → अ/प (clean/blur/faint वर कायम; Phase 4 target).
- ऋतू → त्रश्‍तू, वाङ्निश्चय → वाडूनिश्चय, ॲल्युमिनियम → अल्युमिनियम.
- गती: ~1.3–2.9s/पान (headless Chromium, हे यंत्र); iPad Safari गती/
  स्मृती अपडताळलेली. 251-पानी PDF चे पूर्ण OCR मोजलेले नाही.

Dataset कधीही manipulate करायचा नाही; अयशस्वी tests लपवायचे नाहीत.
खऱ्या जुन्या मराठी पुस्तकांचे scan + संदर्भ मजकूर अजून आवश्यक आहेत
(Phase 4 आधी) — कृत्रिम corpus वरचे आकडे खऱ्या पुस्तकांचे प्रतिनिधित्व
करत नाहीत.
