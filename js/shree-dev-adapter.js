/**
 * shree-dev-adapter.js (Option A Compliant)
 * Plug-in registry for verified Shree-Dev7 (0705 / 0708 / 0710) font mapping tables.
 * STRICT RULE: Never invent or guess legacy character mappings.
 * By default, Shree-Dev7 PDFs are processed via Image-First Visual OCR so Unicode
 * accuracy is never corrupted by unverified text-layer mappings.
 */

window.ShreeDevAdapter = {
  verifiedMappings: {},

  registerVerifiedTable(fontId, converterFn) {
    if (typeof converterFn !== "function") {
      throw new Error("Converter must be a verified function.");
    }
    this.verifiedMappings[fontId] = converterFn;
  },

  hasVerifiedTable(fontId) {
    return typeof this.verifiedMappings[fontId] === "function";
  },

  getStatusSummary() {
    const keys = Object.keys(this.verifiedMappings);
    if (keys.length === 0) {
      return "Shree-Dev7: Image-First Visual OCR (अंदाजे मॅपिंग बंद — फक्त Verified टेबल नोंदणीकृत असल्यास वापरा)";
    }
    return `Verified Shree-Dev Tables Active: ${keys.join(", ")}`;
  }
};
