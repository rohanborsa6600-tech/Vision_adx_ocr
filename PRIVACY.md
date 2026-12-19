# Privacy

- सर्व प्रक्रिया वापरकर्त्याच्या उपकरणावर. दस्तऐवज कोणत्याही server वर जात नाही.
- External data flow: फक्त त्याच origin वरून app/vendor assets download.
  OCR worker/WASM/traineddata ही त्याच origin वरून; traineddata cache
  बंद (`cacheMethod: 'none'`), निकाल फक्त स्मृतीत.
  Sanskrit model अजून bundle नाही; भविष्यात तेही त्याच origin वरूनच.
- Retention: दस्तऐवज content साठवला जात नाही; analytics/ads नाहीत.
- भविष्यात external processing आणायची असल्यास आधी स्पष्ट संमती व हा दस्तऐवज
  अद्ययावत करणे बंधनकारक.
