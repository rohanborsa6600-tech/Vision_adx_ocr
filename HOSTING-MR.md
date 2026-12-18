# Vision ADX OCR • शून्य खर्चात ऑनलाइन सेवा

## मालकासाठी निर्णय

**सर्व अटी एकत्र पूर्ण करणारी, २५१ पाने विश्वासार्हपणे हाताळणारी विनाकार्ड मोफत सर्व्हर सेवा या अभ्यासातून सिद्ध झाली नाही.** कमी पानांसाठी native Tesseract तांत्रिकदृष्ट्या चालू शकतो. कार्ड पडताळणी, उपलब्ध CPU, सेवेतले खंड, एकाच वेळी येणारी कामे आणि दस्तऐवज नष्ट केल्याचा पुरावा या स्वतंत्र अटी आहेत.

**सध्याची शिफारस** सार्वजनिक, अव्यावसायिक वापर आणि स्रोत खुले ठेवण्यास परवानगी असल्यास GitHub Free वर Pages सारखे HTTPS स्थिर संकेतस्थळ आणि उपकरणातच OCR व DOCX ठेवा. सार्वजनिक स्रोत चालत नसल्यास, विनाकार्ड खाते व वापराच्या अटी प्रत्यक्ष पडताळून Cloudflare Pages विचारात घ्या. केवळ आवश्यक स्थिर फाइल्स प्रकाशित कराव्यात. संकेतस्थळ वापरायला प्रत्येकाला GitHub खाते लागत नाही. संकेतस्थळ चालवणाऱ्याच्या खात्याच्या अटी वेगळ्या आहेत. या कामात कोणतेही प्रकाशन केलेले नाही.

ही निवड उपकरणावरील CPU आणि RAM अत्यल्प ठेवण्याची अट पूर्ण करत नाही. ती अट अनिवार्य असेल तर **स्थलांतर थांबवावे**. आधीपासून उपलब्ध, संस्थेच्या नियंत्रणातील संगणकावर स्वतःची सेवा हा पुढे तपासण्याचा पर्याय आहे. त्याचा वीज, नेटवर्क, देखभाल आणि सुरक्षा खर्च शून्य धरलेला नाही.

## पुरावा आणि त्याची मर्यादा

या क्लाउडमध्ये काही मुख्य किंमत व नोंदणी पानांना थेट HTTPS विनंतीवर 403 मिळाला. म्हणून खालील अधिकृत प्रकल्पांच्या उपलब्ध HEAD वरील दस्तऐवज, कोड आणि नोंदणीच्या चाचण्या तपासल्या. दुव्यांत आवृत्ती निश्चित केली आहे. मोफत योजना, कार्डाशिवाय नोंदणी, वापरास अनुमती आणि पर्याप्त संगणनक्षमता यांची स्वतंत्र पडताळणी आवश्यक आहे. प्रत्यक्ष खाते, कार्ड, क्लाउड जॉब किंवा अपलोड वापरलेला नाही. प्रदेशानुसार जोखीम पडताळणी होऊ शकते. अटी बदलू शकतात.

| पर्याय | अधिकृत पुरावा व मर्यादा | ₹० आणि कार्डाबाबत निर्णय |
|---|---|---|
| GitHub Pages | [मोफत खाते](https://github.com/github/docs/blob/a67600ccbde08f43edc6d7b2217b568ae94d8fd2/content/account-and-profile/how-tos/account-management/creating-an-account-on-github.md), [योजना](https://github.com/github/docs/blob/a67600ccbde08f43edc6d7b2217b568ae94d8fd2/content/get-started/learning-about-github/githubs-plans.md), [Pages मर्यादा](https://github.com/github/docs/blob/a67600ccbde08f43edc6d7b2217b568ae94d8fd2/content/pages/getting-started-with-github-pages/github-pages-limits.md). Free वर सार्वजनिक रेपो. प्रकाशित साइट कमाल 1 GB, सॉफ्ट मर्यादा 100 GB/महिना आणि 10 builds/तास, custom Actions builds ला वेगळे नियम. व्यावसायिक SaaS साठी निर्बंध. | सामान्य मोफत नोंदणीत ईमेल पडताळणी, कार्ड पायरी नमूद नाही. विद्यमान खाते आणि विनामूल्य उपडोमेन वापरल्यास योग्य उमेदवार. सार्वजनिक रेपो करण्यास परवानगी गृहीत धरलेली नाही. |
| Cloudflare Pages | [Pages](https://github.com/cloudflare/cloudflare-docs/blob/98a2b7f073cfd125e6e4df8b13283cf64e8b401f/src/content/docs/pages/platform/limits.mdx) Free वर 500 builds/महिना, 20,000 फाइल्स, प्रत्येकी 25 MiB. [स्थिर विनंत्या](https://github.com/cloudflare/cloudflare-docs/blob/98a2b7f073cfd125e6e4df8b13283cf64e8b401f/src/content/docs/pages/functions/pricing.mdx) मोफत व अमर्यादित. [Workers Free](https://github.com/cloudflare/cloudflare-docs/blob/98a2b7f073cfd125e6e4df8b13283cf64e8b401f/src/content/docs/workers/platform/limits.mdx) 100,000 विनंत्या/दिवस, 10 ms CPU/विनंती, 128 MB. | स्थिर आवृत्तीसाठी चांगला पर्याय. उपलब्ध मर्यादा पानांत विनाकार्ड हमी नाही. Workers वर पूर्ण पानाचा OCR या CPU मर्यादेत समर्थित मानता येत नाही. |
| Neocities Free | [नोंदणी चाचणी](https://github.com/neocities/neocities/blob/90478bca9a04e94a718f425b167b3329f4546783/tests/acceptance/signup_tests.rb) नाव, पासवर्ड, ईमेलवर यशस्वी. [योजना व MIME प्रकार](https://github.com/neocities/neocities/blob/90478bca9a04e94a718f425b167b3329f4546783/models/site.rb) 1 GB जागा व 200 GB बँडविड्थ. [तुलना](https://github.com/neocities/neocities/blob/90478bca9a04e94a718f425b167b3329f4546783/views/supporter/_compare.erb) मोफत उपडोमेन व SSL. | कार्ड न मागणाऱ्या सामान्य नोंदणीचा ठोस स्रोत. फाइल प्रकार, WASM, मॉडेल वितरण, बाह्य worker व सुरक्षा धोरणाची तैनात चाचणी उरते. फक्त स्थिर पर्याय. |
| Render Free | [अधिकृत संरचना](https://github.com/render-oss/skills/blob/dd0768afa718cc0b7b49ec93a66fc8a8bf730cbc/skills/render-deploy/references/configuration-guide.md) 512 MB RAM, 0.1 CPU, workspace मिळून 750 तास/महिना. १५ मिनिटे येणारी वाहतूक नसल्यास निष्क्रिय. पुन्हा सुरू होण्यास मार्गदर्शिकेत अंदाजे ३० सेकंद. [Web Service](https://github.com/render-oss/skills/blob/dd0768afa718cc0b7b49ec93a66fc8a8bf730cbc/skills/render-web-services/SKILL.md) एकच instance. [डिस्क](https://github.com/render-oss/skills/blob/dd0768afa718cc0b7b49ec93a66fc8a8bf730cbc/skills/render-web-services/references/persistent-disks.md) पुनःप्रारंभ व redeploy वेळी स्थानिक फाइल्स जातात. | [मुख्य अटी](https://render.com/docs/free) आणि [किंमत](https://render.com/pricing) थेट वाचता आल्या नाहीत. कार्डाशिवाय खाते हमी, प्रत्यक्ष request timeout, bandwidth, build मर्यादा अपुष्ट. विनाकार्ड सेवेसाठी मंजूर पर्याय समजू नये. |
| Hugging Face Spaces | [Overview](https://github.com/huggingface/hub-docs/blob/2bf36aac34c7e200ebc47e50114a6d2ef256c7f0/docs/hub/spaces-overview.md), [hardware](https://github.com/huggingface/hub-docs/blob/2bf36aac34c7e200ebc47e50114a6d2ef256c7f0/docs/hub/spaces-gpus.md). CPU Basic 2 vCPU, 16 GB, 50 GB तात्पुरती जागा, तासाचे शुल्क शून्य. नवीन Docker किंवा Gradio compute Space तयार करायला सशुल्क योजना लागते. पात्र वैयक्तिक खात्यांना दोन ZeroGPU Gradio Spaces चा अपवाद. | Static Space मोफत. सर्वसाधारण Docker CPU सर्व्हरला मोफत समजू नये. ZeroGPU च्या विशेष अटींवर CPU सेवेचा आधार ठेवलेला नाही. |
| PythonAnywhere | [Free](https://github.com/pythonanywhere/help_pages/blob/f425d4329cff3c43c767c092b769058aaed5b192/articles/FreeAccountsFeatures.md) 512 MiB डिस्क, एक web worker, एका महिन्याची मुदत. [CPU](https://github.com/pythonanywhere/help_pages/blob/f425d4329cff3c43c767c092b769058aaed5b192/articles/WhatAreCPUSeconds.md) 100 CPU सेकंद/दिवस console व scheduled tasks साठी. हे web app चे CPU बजेट मानणे चुकीचे. | कार्ड, native मराठी मॉडेल, प्रक्रिया विलगीकरण आणि दीर्घ जॉबची हमी अपुष्ट. एका worker वर अडकलेला जॉब पुढील विनंत्या रोखू शकतो. |
| Deno Deploy | [मर्यादा](https://github.com/denoland/docs/blob/3ded386c530356ac203dafe5cc50e3ca50854377/deploy/pricing_and_limits.md) 512 MB RAM, deployment साठी एकत्र 1 GB मार्गदर्शन. | या पुराव्यात विनाकार्ड किंमत व OCR CPU मंजुरी सिद्ध नाही. Netlify व Firebase ची किंमत पानेही उपलब्ध नव्हती. पडताळणीविना कोणतीही trial किंवा credit योजना कायम मोफत धरलेली नाही. |

## प्रत्यक्ष संगणन मोजमाप

Linux क्लाउडमध्ये ४ CPU इतका cgroup कोटा, 32 GiB कमाल RAM. चाचणीत केवळ रेपोतील कृत्रिम किंवा सार्वजनिक नमुने. Render वर कोणतेही काम चालवले नाही. खालील फरकांत runtime, प्रक्रिया सुरू करणे, प्रतिमा रूपांतरण, इतर चालू चाचण्या आणि आवृत्ती यांचा भाग आहे.

* `tests/compare_engines.py` मध्ये तेच दहा PNG, मराठी integer weights, LSTM, PSM 6 आणि एकच वाचन. Native Tesseract 5.5.0 प्रत्येक चित्राला नवी CLI प्रक्रिया, एक thread, **3.935 s, CER 26.22%**. Chromium Tesseract.js 5.1.1 चा आधी तयार worker **6.108 s, CER 23.50%**, सुरुवातीला आणखी 1.299 s. या धावेत native वेळ सुमारे 36% कमी होता पण CER 2.72 टक्केबिंदू जास्त होता. दोन्हींच्या अचूकतेत फरक आहे. ही निव्वळ WASM ची किंमत नाही.
* `tests/profile_native.py` मध्ये स्थानिक `tests/corpus/stress-251.pdf`, प्रत्येक पान स्वतंत्र Poppler pdftoppm grayscale, 220 DPI, native PSM 6, एक thread. आधीची तात्पुरती PGM पुढच्या पानाने बदलली. २५ अपेक्षित रिकामी पाने तपासली. अपलोड, HTTP, सुरक्षा तपासणी, DOCX, UI किंवा अनेक OCR फेऱ्या यात नाहीत. शिखर PSS मध्ये Python आणि त्याच्या subprocess चा दर ६० ms चा नमुना आहे. न दिसलेली शिखरे शक्य आहेत.
* एका सलग जॉबमधील पहिली N पाने मोजली. प्रत्येक ओळ स्वतंत्र cold start नाही. 0.1 CPU च्या स्तंभासाठी स्थानिक child CPU seconds ÷ 0.1 वापरले. समान core वेग आणि अखंड हिस्सा ही सोपी गृहीतके आहेत. प्रत्यक्ष cloud वेग, throttling, restart व queue मोजलेली नाहीत.

| पाने | स्थानिक native वेळ s | CPU s | शिखर MiB | 0.1 CPU वर गणिती वेळ | ब्राउझरमधील प्रत्यक्ष संचयी s |
|---:|---:|---:|---:|---:|---:|
| 1 | 0.66 | 0.61 | 40.8 | 6.1 s | 2.26 |
| 5 | 3.35 | 3.16 | 41.1 | 31.6 s | 7.07 |
| 10 | 7.33 | 6.88 | 41.1 | 68.8 s | 16.29 |
| 50 | 34.89 | 32.86 | 41.1 | 5 मि 29 s | 79.90 |
| 251 | 171.73 | 159.97 | 41.4 | 26 मि 40 s | 381.37 |

ब्राउझर स्तंभात फाइल निवडीपासून पान पूर्ण होईपर्यंत PDF.js, मांडणी, पर्यायी वाचने आणि आकृत्या आहेत. अंतिम DOCX सह एकूण 385.1 s, संपूर्ण Chromium चे शिखर 1356.0 MiB. ही PSS मोजणी सर्व्हरची गरज दाखवत नाही. सविस्तर निकाल [अंमलबजावणी अहवालात](PHASE2.1-MR.md) आहेत.

एकाच वेळी दोन दहा-पानी स्थानिक native जॉब 6.05 व 6.13 s मध्ये पूर्ण झाले. एकत्रित शिखर 67.2 MiB व child CPU 11.33 s. स्वतंत्र धावांतील वेळ बदलतो. 0.1 CPU वाटल्यावर हे दोन्ही जॉब सहा सेकंदांत होतील असा निष्कर्ष चुकीचा आहे. समान वाटणीत एकेकाला साधारण 0.05 CPU मिळेल. केवळ 512 MB मधून 41.4 वजा करून समांतर जॉब ठरवता येत नाहीत. 14 MP RGBA ची एकच प्रत जवळपास 53.4 MiB घेते. decompression, मॉडेल, runtime, XML, ZIP व native allocations यांचा स्वतंत्र भार असतो.

**१ ते ५ पाने** नियंत्रित चाचणीसाठी शक्य. **१० पाने** बाह्य टाइमआउट, रांग आणि पुनःप्रारंभाचा धोका तपासावा. **५० व २५१** विनाअडथळा पूर्ण होण्याची हमी नाही. येणारी विनंती थांबली असताना सक्रिय OCR मुळे सेवा जागी राहील असे गृहीत धरता येत नाही. 750 तास ही कार्यरत instance ची मर्यादा आहे. ही 750 पूर्ण CPU तासांची हमी नाही.

## प्रस्तावित सुरक्षा मर्यादा

हे निकष संभाव्य पुढील प्रयोगासाठी आहेत. सध्याच्या अॅपमध्ये upload endpoint किंवा server worker जोडलेला नाही.

1. **प्रवेश व संमती** प्रत्येक दस्तऐवजासाठी स्पष्ट संमती, उद्देश व पुसण्याची मुदत दाखवावी. HTTPS, HSTS, same-origin, CSRF संरक्षण, ओळख पडताळणी आणि वापरकर्त्यानुसार अधिकार. Render मध्ये edge वर TLS संपते. प्रदाता तांत्रिकदृष्ट्या स्पष्ट दस्तऐवज पाहू शकतो. वाहतुकीतील कूटबद्धता म्हणजे प्रदात्यापासून गोपनीयता नव्हे. डाउनलोडला अल्पकालीन एकदाच वापरता येणारा अधिकार, `Cache-Control: no-store`. URL, logs, analytics, त्रुटी अहवालात मजकूर, नाव किंवा access token नको.
2. **अपलोड आणि विलगीकरण** सुरुवातीचा प्रयोग जास्तीत जास्त 5 पाने, 10 MiB इनपुट आणि 5 MP प्रतिपान. ही प्रस्तावित मर्यादा आहे. stream वर byte cap, MIME व signature सोबत स्वतंत्र पूर्ण parser तपासणी. URL वरून आयात टाळावी. encrypted, अपूर्ण, जोडफाइल किंवा सक्रिय सामग्री असलेले PDF पहिल्या प्रयोगात नाकारावेत. पृष्ठफळ, pixels, decoded bytes, object व recursion मर्यादा लागू कराव्यात. वापरकर्त्याचे फाइलनाव path म्हणून वापरू नये.
3. **कामगार प्रक्रिया** अद्ययावत parser व Tesseract, निश्चित binary व traineddata hash. वेगळा unprivileged worker, बंद बाह्य नेटवर्क, read-only root, private 0700 scratch, shell शिवाय arguments. memory, CPU, process count, disk आणि wall-clock यांना कडक मर्यादा, प्रत्येक पानानंतर संसाधने मोकळी. या नियंत्रकांची उपलब्धता provider वर तपासल्याशिवाय सार्वजनिक PDF स्वीकारू नयेत.
4. **रांग** एका instance ला एक सक्रिय जॉब आणि जास्तीत जास्त एक प्रतीक्षेत. प्रतीक्षा क्रमांक देईपर्यंत फाइल स्वीकारू नये. प्रति वापरकर्ता व IP मर्यादा, जास्त भाराला 429 व Retry-After. बनावट keep-alive टाळावे. प्रत्येक पानाचा क्रमांक, अपेक्षित संख्या, रिकामे/अयशस्वी स्थिती पडताळूनच संपादनयोग्य DOCX. अपयशात अर्धवट फाइलला पूर्ण म्हणू नये.
5. **रद्द करणे व पुनर्प्रयत्न** रद्द विनंतीला मालक तपासा, पुढील पान थांबवा, worker process group ला TERM व मुदतीनंतर KILL, output बंद करा. तात्पुरत्या त्रुटीला मर्यादेत एकच प्रयत्न. अवैध PDF पुन्हा चालवू नये. RAM मधील जॉब क्रमांक restart नंतर हरवल्यास स्थिती संपलेली म्हणून कळवावी आणि नव्याने संमती घ्यावी. कायम संचय टाळल्यास restart नंतर आपोआप continuation देता येणार नाही.
6. **पुसणे** यशस्वी डाउनलोडनंतर, अपयश, timeout किंवा cancel वर `finally` मध्ये मूळ फाइल, प्रत्येक पान, OCR, DOCX आणि अपूर्ण ZIP मिटवावे. डाउनलोड न झाल्यास उदा. ५ मिनिटांत पुसावे. startup आणि चालू सेवेत कालबाह्य फोल्डरची सफाई करावी. proxy buffering, crash dumps, snapshots, swap व backups तपासावेत. ephemeral disk एकटी त्वरित किंवा फॉरेन्सिक पुसण्याचा पुरावा देत नाही.

स्थानिक लहान प्रयोगात पहिल्या पानाची OCR subprocess सुरू करून 60 ms नंतर रद्द केली, स्वतंत्र पुन्हा प्रयत्न यशस्वी झाला आणि केवळ PDF header असलेली कृत्रिम फाइल parser ने नाकारली. तिन्ही वेळा तात्पुरते फोल्डर शिल्लक नव्हते. हे HTTP cancellation, VM crash, provider deletion किंवा सर्व प्रकारच्या घातक PDF विरुद्ध संरक्षणाचे प्रमाणपत्र नाही.

## Hybrid आणि उपकरणांवरील परिणाम

फक्त HTML, worker, fonts व मॉडेल cache केल्यास पुन्हा डाउनलोड कमी होऊ शकते. प्रतिमेचे OCR अजूनही उपकरणावरच होते. काही पाने सर्व्हरकडे पाठवल्यास त्या पानांची गोपनीयता बदलते. उदाहरणार्थ २५१ पैकी ५ पाने पाठवली तरी समान खर्च गृहीत धरल्यास जास्तीत जास्त सुमारे २% पानांचे OCR काम हलते. प्रत्यक्ष device बचत मोजलेली नाही. दस्तऐवजाचे तुकडे पाठवले तरी त्यात संवेदनशील मजकूर असू शकतो. **मोजलेला एकूण फायदा नसल्याने hybrid सुचवलेले नाही.**

iPad Safari, Android Chrome आणि Windows Edge वर HTTPS, WASM, module worker, मराठी फॉन्ट व DOCX download प्रत्यक्ष पडताळणे आवश्यक आहे. लांब कामात Safari background suspension, memory eviction आणि पुन्हा लोड झाल्यावर डेटा हरवण्याची शक्यता आहे. 220 DPI पासून सुरुवात, लहान संच, आवश्यकतेनुसार आकृत्या बंद आणि मूळ PDF राखणे हे व्यवहार्य पर्याय. Chromium Linux वरील वेळ iPad चा अंदाज मानू नये.

सध्याचे बाह्य CDN script privileged आहेत. पुढील सुरक्षा प्राधान्य म्हणजे आवृत्ती आणि hash तपासून PDF.js, Tesseract core, worker, JSZip, भाषा फाइल्स आणि fonts प्रथम-पक्षीय HTTPS वर उपलब्ध करणे. CSP आणि अनावश्यक बाह्य जोडण्या बंद करण्याची स्वतंत्र चाचणी करावी. यामुळे OCR CPU कमी होत नाही. सध्याच्या चाचणीत बाह्य asset GET दिसले, दस्तऐवज अपलोड दिसला नाही.
