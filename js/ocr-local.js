/**
 * ocr-local.js
 * Superfast Parallel Client-Side Visual OCR Engine using Tesseract.js v5 Worker Pool
 */

window.LocalOCREngine = {
  scheduler: null,
  workers: [],
  isReady: false,
  initPromise: null,
  currentLang: "mar+eng",
  poolSize: Math.min(4, Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) / 2))),

  async init(lang = "mar+eng", onStatus = null) {
    if (this.isReady && this.scheduler && this.currentLang === lang) return;

    if (this.initPromise) {
      await this.initPromise;
      if (this.isReady && this.currentLang === lang) return;
    }

    if (this.scheduler && this.currentLang !== lang) {
      await this.terminate();
    }

    this.currentLang = lang;
    this.initPromise = (async () => {
      if (onStatus) {
        onStatus(`${this.poolSize}x पॅरलल मराठी OCR इंजिन लोड होत आहे (${lang})...`);
      }

      const scheduler = Tesseract.createScheduler();
      const langs = lang.split("+");

      const workerPromises = Array.from({ length: this.poolSize }, async () => {
        const worker = await Tesseract.createWorker(langs, 1);
        await worker.setParameters({
          preserve_interword_spaces: "1",
          tessedit_pageseg_mode: "3"
        });
        scheduler.addWorker(worker);
        return worker;
      });

      this.workers = await Promise.all(workerPromises);
      this.scheduler = scheduler;
      this.isReady = true;
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  },

  async recognizePage(imageInput, lang = "mar+eng", onStatus = null) {
    await this.init(lang, onStatus);
    const { data } = await this.scheduler.addJob("recognize", imageInput);
    return {
      text: data.text || "",
      confidence: Math.round(data.confidence || 0)
    };
  },

  async terminate() {
    if (this.scheduler) {
      await this.scheduler.terminate();
      this.scheduler = null;
      this.workers = [];
      this.isReady = false;
    }
  }
};
