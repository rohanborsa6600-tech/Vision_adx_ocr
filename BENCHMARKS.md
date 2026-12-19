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

## Phase 4 मोजमाप (2026-12-19, headless Chromium 159, खरा OCR)

### Dev / holdout split (Phase 4 पासून)
Tuning फक्त dev वर; holdout tuning साठी वापरला नाही (Phase 3 आकडे
माहीत होते, हे प्रामाणिकपणे नोंदवले आहे). पूर्ण corpus/validation
Phase 3 शी तुलना करण्यासाठीही दिले आहेत.
- Dev corpus: clean, blur, letters0, letters32, sparse, shree0708, blank.
  Holdout corpus: skew, faint, letters16.
- Dev validation: river, marks, vowels, single, velanti, market, train,
  old_ovi, smoke, lan54. Holdout validation: rain, reph, anusvara,
  library, clinic, old_dasbodh, mill, lan70.

### Root cause (controlled experiments, dev)
- **mar unicharset मध्ये ङ, ऋ, ॐ, ॲ नाहीत** (traineddata तपासणी);
  hin मध्ये ऋ, san मध्ये ङ/ऋ/ॐ आहेत. म्हणून वाङ्मय/ऋतू/ॐ हे mar ने
  अशक्य — model मर्यादा, preprocessing दोष नाही. ॲ कोणत्याही model मध्ये
  नाही (ॲल्युमिनियम → अल्युमिनियम कायम).
- DAWG बंद, dpi 150/600, preserve_interword_spaces=0: काहीही फरक नाही.
- Whole-page upscale 1.5/2×: grid/prose खराब, पण तक्ता market 4→0 edits.
- tessdata_best mar (13.4 MB): अचूकता gain नाही, ~3× मंद — नाकारला.
- Grid: gutter 2.2×→3.2× row-height + nukta/ZWJ/ZWNJ/stress blacklist:
  letters0 54→49, letters32 20→18 edits (single pass).
- Cell/row-strip OCR: मंद (~1s/call) व वाईट (row strips अक्षरे चिकटवतात).

### Candidate passes (Phase 4 धोरण)
संशयित शब्द (confidence <85 trigger; <90 किंवा Unicode/script दोष
असल्यास replacement-योग्य) असतील तेव्हाच दुसरी तपासणी:
mar+hin → mar+eng (फक्त script-garbage असल्यास) → san → adaptive →
upscale2 (फक्त तक्ता-सदृश). Grid: mar+hin → hin. Replacement फक्त
bbox-aligned शब्दाचा score (confidence − validity penalty) margin ने
(गद्य 5, grid 10) जास्त असल्यास; प्रत्येक replacement नोंदवला जातो.
Dictionary/invention नाही. स्वच्छ पाने candidate शिवाय (river/rain/
mill वर 0 passes, वेळ/अचूकता regression नाही).

### निकाल (auto, mar primary)
| Set | Phase 3 CER/WER | Phase 4 single-pass | **Phase 4 multipass** |
|---|---|---|---|
| Corpus (2349/614) | 5.07% / 13.19% | 4.73% (111) / 11.89% | **3.32% (78) / 9.28% (57)** |
| Corpus dev (1328/348) | — | 5.50% / 14.94% | **3.92% (52) / 12.07%** |
| Corpus holdout (1021/266) | — | 3.72% / 7.89% | **2.55% (26) / 5.64%** |
| Validation (1200/190) | 5.33% / 10.53% | 5.33% / 10.53% | **1.92% (23) / 6.32% (12)** |
| Validation dev (753/120) | — | 5.58% / 10.83% | **1.99% (15) / 6.67%** |
| Validation holdout (447/70) | — | 4.92% / 10.00% | **1.79% (8) / 5.71%** |

**Corpus CER < 2% लक्ष्य गाठलेले नाही** (3.32%): उरलेल्या 78 edits
पैकी 67 बाराखडी grid पानांवर (letters0 32, letters16 20, letters32 15)
— isolated अक्षरांची model मर्यादा. गद्य/तक्ता/मिश्र मजकूर जवळपास स्वच्छ:
train/clinic/market/old_ovi 0 edits; marks 10→6, vowels 5→2.
ज्ञात regression: lan54 (संस्कृत scan) 3→7 edits — candidate passes
तिथे हानिकारक ठरले, लपवलेले नाही. वाङ्मय अजून exact नाही
(clean: वाद्य कायम, blur: वाङ्गय, PDF पहिले पान: वाङ्कय); अॅप → अप;
ऋतू/ऋणानुबंध/ॐ बरोबर (hin/san candidate). Per-image तपशील:
`tests/phase4-accuracy.csv`.

### संस्कृत
- Official tessdata_fast `san.traineddata` self-hosted
  (`vendor/ocr/san.traineddata.gz.b64.1-4`, Apache-2.0, SHA-256
  vendor/README.md मध्ये), on-demand load, runtime CDN नाही.
- Scan-sa primary san: lan54 10, lan70 9 edits (mar multipass पेक्षा
  वाईट — tessdata_fast san हे best_int mar पेक्षा या scan वर कमकुवत);
  san+mar: 7/9. Synthetic श्लोक (vendor Noto font ने render, synthetic
  म्हणून labelled): san/mar/san+mar तिन्ही 0 edits — सोपा font, पुरावा
  मर्यादित.
- गती: corpus multipass ~40s/10 पाने, validation ~23s/18 (हे यंत्र,
  CPU-मर्यादित); single-pass ~10s/~5s. iPad Safari अपडताळलेली.


## Phase 5 layout मोजमाप (2026-12-19, headless Chromium, खरा OCR)

Harness: `scripts/layout-benchmark.mjs` (+ `--smoke`). Synthetic
fixtures vendor font ने render केलेले, labelled synthetic — खऱ्या
पुस्तकांची अचूकता नाही.

- Layout fixtures: **20/20 checks pass** — दोन-स्तंभ (heading आधी,
  डावा स्तंभ पूर्ण मग उजवा), heading/paragraph/list(3 items)/
  footnote/page-number/header, ruled table 3×3 merged header
  (colSpan 2, cell मजकूर बरोबर), quotation, repeated header.
- Preserved market.png: whitespace table 4×3 ओळखला, completeness ✓.
- प्रत्येक fixture वर completeness: सर्व शब्द नेमके एकदाच assigned.
- OCR regression तपासणी (identical dataset/नियम, multipass):
  corpus CER **3.32%**/WER 9.28%, validation CER **1.92%**/WER 6.32%
  — Phase 4 शी identical, regression नाही.
- Ruled-table recognition: ruling lines पुसल्याशिवाय cell मजकूर
  जवळपास वाचला जात नव्हता (confidence ~42%); पुसल्यानंतर
  confidence ~87% व cell मजकूर बरोबर (synthetic fixture).

## Phase 7 rerun (2026-12-20, headless Chromium, identical पद्धत)

- Baseline rerun Phase 6 शी identical: corpus CER 3.32% (78/2349)
  WER 9.28%; validation CER 1.92% (23/1200) WER 6.32%.
- Prose margin 5→12 प्रयोग: corpus 79, validation 29 edits — वाईट,
  नाकारला (lan54 हानिकारक replacement margin पेक्षा मोठे होते).
- Punctuation-append candidate guard नंतर: corpus CER **3.32%**
  (78/2349, unchanged), validation CER **1.75% (21/1200)**
  WER **5.26% (10/190)**; dev 1.86%, holdout 1.57%.
  lan54 7→6, lan70 6→5 edits.
- पूर्ण 251-पानी PDF OCR: 23.9 मि (mean 5.4s/पान), peak main-thread
  heap ~206 MB (worker heap वगळून), DOCX export ~0.65s.
