/**
 * marathi-audit.js
 * Devanagari Matra, Velanti, Kana, Danda, Visarga, and Post-OCR Cleanup Audit
 */

window.MarathiAudit = {
  clean(rawText) {
    if (!rawText) return "";

    let text = rawText
      .normalize("NFC")
      // Remove zero-width non-printing artifacts
      .replace(/[\u200B\uFEFF]/g, "")
      // Split vowel / matra reconstructions common in Tesseract Devanagari OCR
      .replace(/अाे/g, "ओ")
      .replace(/आे/g, "ओ")
      .replace(/अाै/g, "औ")
      .replace(/आै/g, "औ")
      .replace(/अाॅ/g, "ऑ")
      .replace(/अॅ/g, "ॲ")
      .replace(/अा/g, "आ")
      .replace(/इा/g, "ई")
      .replace(/एे/g, "ऐ")
      .replace(/ओा/g, "औ")
      .replace(/ाे/g, "ो")
      .replace(/ाै/g, "ौ")
      .replace(/ाॅ/g, "ॉ")
      // Collapse accidental duplicate matras / signs
      .replace(/([ािीुूेैोौृॅॉ])\1+/g, "$1")
      .replace(/([ंःँ])\1+/g, "$1")
      // Remove stray spaces before matras, halant, anusvara, visarga, and punctuation
      .replace(/\s+([ािीुूेैोौृॅॉ्ंःँ,।॥?!])/g, "$1")
      // Fix pipe characters misread for Devanagari Danda after Devanagari text
      .replace(/([\u0900-\u097F])\s*\|\|/g, "$1॥")
      .replace(/([\u0900-\u097F])\s*\|/g, "$1।")
      // Common Marathi Visarga (ः) repairs where OCR outputs ':'
      .replace(/दु\s*:\s*ख/g, "दुःख")
      .replace(/स्व\s*:\s*ता/g, "स्वतः")
      .replace(/स्वत\s*:/g, "स्वतः")
      .replace(/नि\s*:\s*शुल्क/g, "निःशुल्क")
      .replace(/नि\s*:\s*संशय/g, "निःसंशय")
      .replace(/नि\s*:\s*संदेह/g, "निःसंदेह")
      .replace(/नि\s*:\s*स्वार्थ/g, "निःस्वार्थ")
      .replace(/मन\s*:\s*पूर्वक/g, "मनःपूर्वक")
      .replace(/अंत\s*:\s*करण/g, "अंतःकरण")
      .replace(/पुन\s*:\s*पुन्हा/g, "पुनःपुन्हा")
      .replace(/प्राय\s*:\s*/g, "प्रायः ")
      .replace(/अक्षरश\s*:/g, "अक्षरशः")
      .replace(/क्रमश\s*:/g, "क्रमशः")
      .replace(/विशेषत\s*:/g, "विशेषतः")
      .replace(/सामान्यत\s*:/g, "सामान्यतः")
      .replace(/मूलत\s*:/g, "मूलतः")
      .replace(/अंतत\s*:/g, "अंततः")
      .replace(/प्रथमत\s*:/g, "प्रथमतः")
      .replace(/पूर्णत\s*:/g, "पूर्णतः")
      .replace(/अंशत\s*:/g, "अंशतः")
      .replace(/वस्तुत\s*:/g, "वस्तुतः")
      .replace(/संभवत\s*:/g, "संभवतः")
      // Clean horizontal & vertical whitespace
      .replace(/[ \t]{2,}/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return text;
  }
};
