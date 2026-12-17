// One local WASM worker. Alternate readings are proposals, never implicit edits.
window.LocalOCREngine = {
  worker: null,
  key: "",
  generation: 0,
  queue: Promise.resolve(),

  async init(options, status) {
    const languages = ["mar"];
    if (options.hindi) languages.push("hin");
    if (options.english) languages.push("eng");
    const model = ["fast", "best"].includes(options.model) ? options.model : "standard";
    const key = model + ":" + languages.join("+");
    if (this.worker && this.key === key) return;
    await this.release();
    status?.("स्थानिक OCR मॉडेल लोड होत आहे…");
    const config = {
      logger: m => {
        if (m.status === "recognizing text") {
          this.status?.(`OCR स्कॅनिंग: ${Math.round(m.progress * 100)}%`);
        }
      }
    };
    if (model !== "standard") {
      config.langPath = `https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_${model}@4.1.0`;
      config.gzip = false;
      // Tesseract.js defaults to a language-only cache key across model families.
      config.cacheMethod = "none";
    }
    this.worker = await Tesseract.createWorker(languages, 1, config);
    this.key = key;
  },

  flags(text) {
    const flags = [];
    if (/\p{Script=Devanagari}/u.test(text) && /[a-z]/i.test(text)) flags.push("लिपी बदल");
    if (/(?:^|\s)[ािीुूृेैोौॅॉंःँ्]|([ािीुूृेैोौॅॉंःँ्])\1/u.test(text)) flags.push("मात्रा किंवा चिन्ह");
    if (/[\u0900-\u097f]:/u.test(text)) flags.push("विसर्ग तपासा");
    return flags;
  },

  // Only flag possible missing spaces between complete graphemes. Never split a cluster.
  spacing(word) {
    if (!Intl.Segmenter || !word.symbols?.length || !word.bbox ||
        !/^[\p{L}\p{M}\u200c\u200d]+$/u.test(word.text)) return "";
    const segments = [...new Intl.Segmenter("mr").segment(word.text)];
    if (segments.length < 2 || word.symbols.map(s => s.text).join("") !== word.text) return "";
    const boundaries = new Set(segments.map(s => s.index));
    let result = "", offset = 0, last = null;
    for (const s of word.symbols) {
      if (!s.bbox) return "";
      const gap = last && s.bbox.x0 - last.x1;
      if (gap > (word.bbox.y1 - word.bbox.y0) * 0.28 && boundaries.has(offset) &&
          !/[्‍]$/u.test(result) && !/^\p{M}/u.test(s.text)) result += " ";
      result += s.text;
      offset += s.text.length;
      last = s.bbox;
    }
    return result === word.text ? "" : result;
  },

  async read(source, psm) {
    await this.worker.setParameters({
      preserve_interword_spaces: "1",
      tessedit_pageseg_mode: String(psm)
    });
    const { data } = await this.worker.recognize(source);
    return {
      text: data.text || "",
      confidence: Number.isFinite(data.confidence) ? data.confidence : null,
      lines: data.lines || [], words: data.words || [],
      blocks: data.blocks || [], paragraphs: data.paragraphs || []
    };
  },

  async candidate(canvas, mode) {
    try {
      const r = await this.read(canvas, mode);
      return { text: r.text, confidence: r.confidence };
    } finally {
      canvas.width = canvas.height = 0;
    }
  },

  // Scores prioritize review only. Never discard a nonempty competing reading.
  score(result) {
    if (!result.text.trim()) return -Infinity;
    return (result.confidence ?? 0) - this.flags(result.text).length * 8;
  },

  async scan(source, options) {
    const image = await OCRVision.decode(source);
    const info = OCRVision.analyze(image);
    const kind = Object.hasOwn(OCRVision.modes, options.kind) ? options.kind : info.kind;
    const single = ["character", "word", "line"].includes(kind);
    // First read the complete original. A word box may omit tiny marks.
    const psm = single ? 6 : OCRVision.modes[kind];
    const original = await this.read(source, psm);
    const review = { kind, model: this.key, angle: info.angle, choices: [], flags: this.flags(original.text) };
    original.review = review;
    const words = original.words.filter(w => w.text?.trim() && w.bbox);
    try {
      const region = single && info.box;
      if (info.grid || single || info.faint || info.angle || !original.text.trim() || options.otsu ||
          (info.height && info.height < 18)) {
        const widen = info.grid && !options.otsu;
        const canvas = widen ? OCRVision.expandGrid(image, info.grid) :
          OCRVision.crop(image, region, info.height < 24 ? 2 : 1, info.angle);
        if (options.otsu) {
          PDFSlicer._preprocessForDevanagari(canvas.getContext("2d"), canvas.width, canvas.height);
        } else if (!widen) {
          OCRVision.enhance(canvas, info.faint);
        }
        const result = await this.candidate(canvas, single ? OCRVision.modes[kind] : 6);
        const available = [original.text, ...original.lines.map(line => line.text),
          ...original.words.map(w => w.text), ...original.blocks.map(b => b.text),
          ...original.paragraphs.map(p => p.text)].some(value => value?.trim());
        if (result.text.trim() && !available) {
          // The alternate has different coordinates. Keep its text, never reuse its boxes.
          review.firstText = original.text;
          review.flags.push("पर्यायी प्रतिमेतून मिळालेला मजकूर तपासा");
          return { ...result, lines: [], words: [], review };
        }
        if (result.text.trim() && original.text.trim() && result.text !== original.text) {
          const preferred = this.score(result) > this.score(original);
          const label = widen ? "अक्षरांतील अंतर" : "पर्यायी पान";
          review.choices.push({ original: original.text, proposed: result.text,
            reason: preferred ? label + " • अधिक गुण, पडताळा" : label, confidence: result.confidence, page: true });
        }
      }

      const mixed = /[\u0900-\u097f]/u.test(original.text);
      const suspects = [];
      for (const word of words) {
        // Precise punctuation, numbers and ordinary high-confidence words are
        // especially vulnerable to false spacing suggestions.
        const spaced = info.grid || word.confidence < 60 ? this.spacing(word) : "";
        if (spaced && review.choices.length < 8) {
          review.choices.push({ original: word.text, proposed: spaced, reason: "अक्षरांमधील अंतर" });
        }
        const script = mixed && /[a-z]/i.test(word.text);
        const complex = /[्ृॅँंःऱळङञ]/u.test(word.text);
        if (script || this.flags(word.text).length || word.confidence < (complex ? 83 : 64)) {
          suspects.push({ word, priority: (script ? 100 : 0) + (complex ? 25 : 0) - word.confidence });
        }
      }
      suspects.sort((a, b) => b.priority - a.priority);
      if (suspects.length) review.flags.push(`${suspects.length} शब्द तपासा`);
      for (const { word } of suspects.slice(0, 2)) {
        const canvas = OCRVision.crop(image, word.bbox, 2, 0, 320000);
        OCRVision.enhance(canvas, false);
        const one = Intl.Segmenter && [...new Intl.Segmenter("mr").segment(word.text)].length === 1;
        const result = await this.candidate(canvas, one ? 10 : 8);
        const numeric = /\p{N}/u.test(word.text);
        if (result.text.trim() && result.text.trim() !== word.text &&
            (!numeric || /\p{N}/u.test(result.text)) &&
            (result.confidence ?? 0) >= (word.confidence ?? 0)) {
          review.choices.push({ original: word.text, proposed: result.text.trim(),
            reason: "शब्दाचे पर्यायी वाचन", confidence: result.confidence });
        }
      }
    } catch {
      review.flags.push("पर्यायी वाचन अयशस्वी. मूळ वाचन सुरक्षित आहे.");
    }
    return original;
  },

  recognizePage(source, status, options = {}) {
    const generation = this.generation;
    const run = async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (generation !== this.generation) throw new Error("प्रक्रिया रद्द केली.");
        try {
          this.status = status;
          await this.init(options, status);
          return await this.scan(source, options);
        } catch (error) {
          await this.release();
          if (attempt) throw error;
          status?.("OCR पुन्हा प्रयत्न करत आहे…");
        } finally {
          this.status = null;
        }
      }
    };
    const result = this.queue.then(run);
    this.queue = result.then(() => {}, () => {});
    return result;
  },

  async release() {
    const worker = this.worker;
    this.worker = null;
    if (worker) await worker.terminate().catch(() => {});
  },

  async terminate() {
    this.generation++;
    await this.queue;
    await this.release();
  }
};
