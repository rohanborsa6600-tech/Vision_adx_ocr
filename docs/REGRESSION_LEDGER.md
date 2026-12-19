# Regression Ledger — ज्ञात OCR चुका (Phase 5 पासून देखभाल)

प्रत्येक नोंद: संदर्भ मजकूर, प्रत्यक्ष output, स्थिती
(verified = benchmark ने मोजलेले, suspected = अंदाज).
Hardcoded word substitution किंवा benchmark-specific fix **निषिद्ध** —
fix फक्त engine/preprocessing/candidate पुराव्यावर.

| शब्द / प्रकरण | संदर्भ | प्रत्यक्ष output (Phase 4) | स्थिती | Root cause |
|---|---|---|---|---|
| वाङ्मय | वाङ्मय | clean: वाद्य · blur: वाङ्गय · PDF पान १: वाङ्कय | verified, unresolved | mar unicharset मध्ये ङ नाही; san candidate जवळ येतो पण exact नाही |
| वाङ्निश्चय | वाङ्निश्चय | (Phase 5 benchmark मध्ये तपासणी) | suspected, unresolved | ङ + निश्चय जोडाक्षर |
| अॅप | अॅप | अप (आधी अ/प) | verified, unresolved | ॲ कोणत्याही model मध्ये नाही |
| ॲल्युमिनियम | ॲल्युमिनियम | अंल्युमिनियम | verified, unresolved | ॲ नाही; anusvara अंदाज |
| ऋतू | ऋतू | ऋतू ✓ | verified, fixed Phase 4 | mar+hin candidate (hin मध्ये ऋ) |
| ॐ | ॐ | ॐ ✓ | verified, fixed Phase 4 | san candidate |
| Isolated grids (letters0/16/32) | बाराखडी अक्षरे | corpus 78 edits पैकी 67 grid पानांवर (Phase 7 rerun identical) | verified, model मर्यादा | isolated अक्षर segmentation/model |
| lan54 (संस्कृत scan) | — | 3 → 7 edits (Phase 4); Phase 7: 6 edits | verified, partially mitigated | एवात्र→एवाच (mar+hin, conf 61→92) अजून हानिकारक; पयः→पयः॥ punctuation-append guard ने थांबवले. Margin 12 प्रयोग वाईट (validation 29 edits) नाकारला |
| ऋणानुबंध | ऋणानुबंध | बरोबर ✓ | verified, fixed Phase 4 | mar+hin candidate |

## नियम
- नवीन fix नंतर ही सारणी प्रत्यक्ष benchmark output ने अद्ययावत करा.
- एखादा शब्द बरोबर आला म्हणजे सामान्य fix नाही — dev/holdout दोन्हीवर
  regression नाही हे दाखवा.
- खऱ्या जुन्या पुस्तकांचे scan मिळाल्यावर त्याच शब्दांची पुन्हा तपासणी करा;
  synthetic corpus वरील निकाल production certification नाही.

## Phase 7.1 rerun (2026-12-20)
Benchmark rerun identical to Phase 7: corpus CER 3.32% (78/2349)
WER 9.28%, validation CER 1.75% (21/1200) WER 5.26%; lan54 6 edits,
lan70 5 edits. वाङ्मय→वाद्य (clean), अॅप→अप, ॲल्युमिनियम→अंल्युमिनियम
अजून तसेच — नवीन पुरावा नाही, hardcoded substitution केले नाही.
