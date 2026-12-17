/**
 * ocr-local.js (v3.0 - Option A: Structured Layout Data)
 * Resilient Client-Side Visual OCR Engine using Tesseract.js WASM (mar + hin + eng)
 * Returns structured blocks, paragraphs, lines, and words with bounding boxes & confidence
 * for native Word element reconstruction (headings, bold/italic, alignment, tables).
 */

window.LocalOCREngine = {
  worker: null,
  isReady: false,
  initPromise: null,
  statusCallback: null,

  async init(onStatus) {
    this.statusCallback = onStatus || null;
    if (this.isReady && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      let tempWorker = null;
      try {
        if (this.statusCallback) {
          this.statusCallback("मराठी OCR मॉडेल लोड होत आहे (प्रथमच ~4MB)...");
        }
        tempWorker = await Tesseract.createWorker(["mar", "hin", "eng"], 1, {
          logger: (m) => {
            if (this.statusCallback && m.status === "recognizing text") {
              const pct = Math.round((m.progress || 0) * 100);
              this.statusCallback(`OCR स्कॅनिंग: ${pct}%`);
            }
          }
        });
        await tempWorker.setParameters({
          preserve_interword_spaces: "1"
        });
        this.worker = tempWorker;
        this.isReady = true;
      } catch (err) {
        if (tempWorker) {
          try {
            await tempWorker.terminate();
          } catch (_) {}
        }
        this.worker = null;
        this.isReady = false;
        throw new Error(`OCR इंजिन सुरू होऊ शकले नाही: ${err.message}`);
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  },

  async recognizePage(ocrDataUrl, onStatus, maxRetries = 2) {
    let lastError = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.init(onStatus);
        const { data } = await this.worker.recognize(ocrDataUrl);
        return {
          text: data.text || "",
          confidence: Number.isFinite(data.confidence) ? data.confidence : null,
          blocks: data.blocks || [],
          paragraphs: data.paragraphs || [],
          lines: data.lines || [],
          words: data.words || []
        };
      } catch (err) {
        lastError = err;
        await this.terminate();
        if (attempt < maxRetries && onStatus) {
          onStatus(`OCR पुन्हा प्रयत्न करत आहे (${attempt}/${maxRetries})...`);
        }
      }
    }

    throw lastError || new Error("OCR पेज वाचताना त्रुटी आली.");
  },

  async terminate() {
    this.initPromise = null;
    this.isReady = false;
    if (this.worker) {
      const w = this.worker;
      this.worker = null;
      try {
        await w.terminate();
      } catch (_) {}
    }
  }
};
