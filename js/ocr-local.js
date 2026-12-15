/**
 * ocr-local.js
 * 100% Client-Side Visual OCR Engine using Tesseract.js WASM (mar + hin + eng)
 */

window.LocalOCREngine = {
  worker: null,
  isReady: false,

  async init(onStatus) {
    if (this.isReady && this.worker) return;
    if (onStatus) onStatus("मराठी OCR मॉडेल लोड होत आहे (प्रथमच ~4MB)...");
    this.worker = await Tesseract.createWorker(["mar", "hin", "eng"], 1, {
      logger: (m) => {
        if (onStatus && m.status === "recognizing text") {
          const pct = Math.round((m.progress || 0) * 100);
          onStatus(`OCR स्कॅनिंग: ${pct}%`);
        }
      }
    });
    await this.worker.setParameters({
      preserve_interword_spaces: "1"
    });
    this.isReady = true;
  },

  async recognizePage(ocrDataUrl, onStatus) {
    await this.init(onStatus);
    const { data } = await this.worker.recognize(ocrDataUrl);
    return {
      text: data.text || "",
      confidence: Math.round(data.confidence || 0)
    };
  },

  async terminate() {
    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
      this.isReady = false;
    }
  }
};
