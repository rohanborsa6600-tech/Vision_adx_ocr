# Benchmarks

ऐतिहासिक baseline (Phase 0.1, पुन्हा चालवलेला): **CER 5.62% (132/2349),
WER 17.72% (109/615)** — लहान कृत्रिम corpus वर. हा production accuracy
certification नाही. जुने आकडे: CER 25.20 → 23.50 → 5.49, बाराखडी 7.67
(`tests/*.csv`, `docs/legacy/` पहा).

ज्ञात दोष: वाङ्मय → वाद्य, अॅप → अ/प (Phase 4 regression targets).
खरे जुन्या मराठी पुस्तकांचे scan + संदर्भ मजकूर Phase 3 पूर्वी मिळणार आहेत;
तेव्हा स्वतंत्र dataset वर CER/WER/गती/स्मृती मोजली जाईल. Dataset कधीही
manipulate करायचा नाही; अयशस्वी tests लपवायचे नाहीत.
