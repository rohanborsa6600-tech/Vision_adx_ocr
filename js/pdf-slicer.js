/**
 * pdf-slicer.js
 * Pure Image-First Streaming PDF/Image Renderer & Visual Pre-processor
 */

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

window.PDFSlicer = {
  async openDocument(file) {
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
        disableFontFace: false,
        useSystemFonts: true
      });
      const pdfDoc = await loadingTask.promise;
      return {
        type: "pdf",
        pdfDoc,
        numPages: pdfDoc.numPages
      };
    } else {
      return {
        type: "image",
        file,
        numPages: 1
      };
    }
  },

  async renderPageToImage(docHandle, pageNum, options = {}) {
    const scale = options.scale || 2.6;
    const applyBinarize = options.binarize !== false;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    if (docHandle.type === "pdf") {
      const page = await docHandle.pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      page.cleanup();
    } else {
      const img = await this._loadImageFile(docHandle.file);
      const boost = img.width < 1400 ? 1.8 : 1.0;
      canvas.width = Math.floor(img.width * boost);
      canvas.height = Math.floor(img.height * boost);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    const previewDataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const isBlank = this._detectBlankPage(ctx, canvas.width, canvas.height);

    if (applyBinarize && !isBlank) {
      this._preprocessForDevanagari(ctx, canvas.width, canvas.height);
    }

    const ocrDataUrl = canvas.toDataURL("image/png");

    // Immediate RAM release
    canvas.width = 0;
    canvas.height = 0;

    return {
      previewDataUrl,
      ocrDataUrl,
      isBlank
    };
  },

  _loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (e) => {
        URL.revokeObjectURL(url);
        reject(e);
      };
      img.src = url;
    });
  },

  _detectBlankPage(ctx, width, height) {
    const imgData = ctx.getImageData(0, 0, width, height).data;
    let darkPixels = 0;
    const totalSampled = (imgData.length / 4) / 16;
    for (let i = 0; i < imgData.length; i += 64) {
      const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
      if (lum < 210) darkPixels++;
    }
    return (darkPixels / totalSampled) < 0.0015;
  },

  _preprocessForDevanagari(ctx, width, height) {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const hist = new Array(256).fill(0);
    const gray = new Uint8Array(width * height);

    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      gray[j] = lum;
      hist[lum]++;
    }

    const total = width * height;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];

    let sumB = 0;
    let wB = 0;
    let maxVar = 0;
    let threshold = 165;

    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;

      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const varBetween = wB * wF * (mB - mF) * (mB - mF);

      if (varBetween > maxVar) {
        maxVar = varBetween;
        threshold = t;
      }
    }

    threshold = Math.max(125, Math.min(215, threshold));

    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const val = gray[j] < threshold ? 0 : 255;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
    }

    ctx.putImageData(imageData, 0, 0);
  }
};
