/**
 * marathi-audit.js
 * Devanagari Matra, Velanti, Kana, Duplicate Matra, and Visarga vs Mahanubhav Pause Audit
 */

window.MarathiAudit = {
  clean(rawText) {
    if (!rawText) return "";

    let text = rawText
      .normalize("NFC")
      .replace(/[\u200B\uFEFF]/g, "")
      .replace(/ाे/g, "ो")
      .replace(/ाै/g, "ौ")
      .replace(/अा/g, "आ")
      .replace(/इा/g, "ई")
      .replace(/एे/g, "ऐ")
      .replace(/ओा/g, "औ")
      .replace(/([ािीुूेैोौ])\1+/g, "$1")
      .replace(/([ंः])\1+/g, "$1")
      .replace(/\s+([ािीुूेैोौ्ंः,।?!])/g, "$1")
      .replace(/दु\s*:\s*ख/g, "दुःख")
      .replace(/स्व\s*:\s*ता/g, "स्वतः")
      .replace(/नि\s*:\s*शुल्क/g, "निःशुल्क")
      .replace(/नि\s*:\s*संशय/g, "निःसंशय")
      .replace(/प्राय\s*:\s*/g, "प्रायः ")
      .replace(/अक्षरश\s*:/g, "अक्षरशः")
      .replace(/क्रमश\s*:/g, "क्रमशः")
      .replace(/विशेषत\s*:/g, "विशेषतः")
      .replace(/सामान्यत\s*:/g, "सामान्यतः")
      .replace(/मूलत\s*:/g, "मूलतः")
      .replace(/अंतत\s*:/g, "अंततः")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return text;
  }
};
