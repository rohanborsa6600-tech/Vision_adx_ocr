/**
 * marathi-audit.js (v3.0)
 * Non-Destructive Devanagari Unicode Normalization & Suggestion Engine
 * - Never silently alters context-dependent Marathi words
 * - Fixes only unambiguous split matra sequences (ाे -> ो, NFC)
 * - Generates reviewable Accept/Reject suggestions for visarga (ः), duplicate matras, spacing
 */

window.MarathiAudit = {
  normalizeSafe(rawText) {
    if (!rawText) return "";
    return rawText
      .normalize("NFC")
      .replace(/[\u200B\uFEFF]/g, "")
      .replace(/ाे/g, "ो")
      .replace(/ाै/g, "ौ")
      .replace(/अा/g, "आ")
      .replace(/इा/g, "ई")
      .replace(/एे/g, "ऐ")
      .replace(/ओा/g, "औ");
  },

  analyze(rawText) {
    const normalized = rawText;
    const suggestions = [];

    const rules = [
      {
        id: "visarga-dukh",
        regex: /दु\s*:\s*ख/g,
        replacement: "दुःख",
        reason: "कोलन (:) ऐवजी देवनागरी विसर्ग (ः)"
      },
      {
        id: "visarga-swatah",
        regex: /स्व\s*:\s*ता/g,
        replacement: "स्वतः",
        reason: "कोलन (:) ऐवजी देवनागरी विसर्ग (ः)"
      },
      {
        id: "visarga-nishulk",
        regex: /नि\s*:\s*शुल्क/g,
        replacement: "निःशुल्क",
        reason: "कोलन (:) ऐवजी देवनागरी विसर्ग (ः)"
      },
      {
        id: "visarga-kramashah",
        regex: /क्रमश\s*:/g,
        replacement: "क्रमशः",
        reason: "कोलन (:) ऐवजी देवनागरी विसर्ग (ः)"
      },
      {
        id: "visarga-visheshatah",
        regex: /विशेषत\s*:/g,
        replacement: "विशेषतः",
        reason: "कोलन (:) ऐवजी देवनागरी विसर्ग (ः)"
      },
      {
        id: "visarga-samanyatah",
        regex: /सामान्यत\s*:/g,
        replacement: "सामान्यतः",
        reason: "कोलन (:) ऐवजी देवनागरी विसर्ग (ः)"
      },
      {
        id: "dup-matra",
        regex: /([\u0900-\u097F])([ािीुूेैोौ])\2+/g,
        replacementFn: (match, base, matra) => `${base}${matra}`,
        reason: "दुहेरी मात्रा / वेलांटी दुरुस्ती"
      },
      {
        id: "space-before-matra",
        regex: /\s+([ािीुूेैोौ्ंः])/g,
        replacementFn: (match, mark) => mark,
        reason: "अक्षर आणि मात्रा यांतील अनावश्यक रिकामी जागा"
      }
    ];

    const proposedText = this.normalizeSafe(rawText);
    if (proposedText !== rawText) {
      suggestions.push({
        original: rawText, proposed: proposedText, index: 0,
        reason: "संपूर्ण पानाचे Unicode व मात्रा सामान्यीकरण"
      });
    }

    rules.forEach((rule) => {
      let m;
      while ((m = rule.regex.exec(normalized)) !== null) {
        const original = m[0];
        const proposed = rule.replacementFn
          ? rule.replacementFn(...m)
          : rule.replacement;
        if (original !== proposed) {
          suggestions.push({
            uid: `${rule.id}_${m.index}_${Math.random().toString(36).slice(2, 6)}`,
            index: m.index,
            original,
            proposed,
            reason: rule.reason
          });
        }
      }
    });

    return {
      normalizedText: normalized,
      suggestions
    };
  },

  applySuggestion(text, suggestion) {
    if (!text || !suggestion) return text;
    const { index, original, proposed } = suggestion;
    if (!Number.isInteger(index) || !text.startsWith(original, index)) return text;
    return text.slice(0, index) + proposed + text.slice(index + original.length);
  }
};
