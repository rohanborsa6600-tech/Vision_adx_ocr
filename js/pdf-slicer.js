/**
 * pdf-slicer.js
 * Superfast Streaming PDF/Image Renderer, Adaptive/Otsu Pre-processor & Smart Unicode Fast-Path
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

  /**
   * Checks if a PDF page already contains a clean, valid Unicode Devanagari text layer.
   * Shree-Dev7 / KrutiDev / legacy font PDFs have 0% Devanagari Unicode and automatically
   * fall back to Image-First Visual OCR.
   */
  async tryExtractCleanUnicode(pdfDoc, pageNum) {
    try {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      if (!textContent || !textContent.items || textContent.items.length === 0) {
        return null;
      }

      // Group items into lines by Y coordinate (transform[5])
      const linesMap = [];
      for (const item of textContent.items) {
        if (!item.str) continue;
        const y = Math.round(item.transform[5] / 4) * 4;
        const x = item.transform[4];
        let line = linesMap.find((l) => Math.abs(l.y - y) <= 4);
        if (!line) {
          line = { y, items: [] };
          linesMap.push(line);
        }
        line.items.push({ x, str: item.str, hasEOL: item.hasEOL });
      }

      // Sort top-to-bottom, left-to-right
      linesMap.sort((a, b) => b.y - a.y);
      const rawText = linesMap
        .map((l) => {
          l.items.sort((a, b) => a.x - b.x);
          return l.items.map((it) => it.str).join(" ").replace(/\s{2,}/g, " ").trim();
        })
        .filter(Boolean)
        .join("\n");

      const nonSpace = rawText.replace(/\s+/g, "");
      if (nonSpace.length < 20) return null;

      // Reject PUA / replacement characters
      if (/[\uE000-\uF8FF\uFFFD]/.test(nonSpace)) return null;

      const devMatches = nonSpace.match(/[\u0900-\u097F]/g) || [];
      const devRatio = devMatches.length / nonSpace.length;

      // Must be predominantly clean Devanagari Unicode
      if (devRatio >= 0.65) {
        return rawText;
      }
      return null;
    } catch {
      return null;
    }
  },

  async renderPageToImage(docHandle, pageNum, options = {}) {
    const scale = options.scale || 2.6;
    const preprocessMode = options.preprocessMode || "otsu"; // "otsu" | "adaptive" | "none"
    const fastPreviewOnly = options.fastPreviewOnly === true;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const effectiveScale = fastPreviewOnly ? Math.min(scale, 1.35) : scale;

    if (docHandle.type === "pdf") {
      const page = await docHandle.pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: effectiveScale });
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

    // Create lightweight JPEG preview Blob URL (avoids base64 RAM bloat on 100+ page PDFs)
    const previewBlob = await this._canvasToPreviewBlob(canvas, 1050, 0.82);
    const previewUrl = URL.createObjectURL(previewBlob);

    if (fastPreviewOnly) {
      canvas.width = 0;
      canvas.height = 0;
      return {
        previewUrl,
        ocrBlob: null,
        isBlank: false
      };
    }

    const isBlank = this._detectBlankPage(ctx, canvas.width, canvas.height);
    let ocrBlob = null;

    if (!isBlank) {
      if (preprocessMode === "otsu") {
        this._preprocessOtsu(ctx, canvas.width, canvas.height);
      } else if (preprocessMode === "adaptive") {
        this._preprocessAdaptive(ctx, canvas.width, canvas.height);
      }

      // Add 16px white border padding so Tesseract never clips edge glyphs
      const padded = document.createElement("canvas");
      const pad = 16;
      padded.width = canvas.width + pad * 2;
      padded.height = canvas.height + pad * 2;
      const pctx = padded.getContext("2d");
      pctx.fillStyle = "#ffffff";
      pctx.fillRect(0, 0, padded.width, padded.height);
      pctx.drawImage(canvas, pad, pad);

      ocrBlob = await new Promise((resolve) => padded.toBlob(resolve, "image/png"));
      padded.width = 0;
      padded.height = 0;
    }

    // Immediate RAM release
    canvas.width = 0;
    canvas.height = 0;

    return {
      previewUrl,
      ocrBlob,
      isBlank
    };
  },

  async _canvasToPreviewBlob(srcCanvas, maxWidth, quality) {
    if (srcCanvas.width <= maxWidth) {
      return await new Promise((resolve) => srcCanvas.toBlob(resolve, "image/jpeg", quality));
    }
    const ratio = maxWidth / srcCanvas.width;
    const prev = document.createElement("canvas");
    prev.width = maxWidth;
    prev.height = Math.round(srcCanvas.height * ratio);
    const pctx = prev.getContext("2d");
    pctx.drawImage(srcCanvas, 0, 0, prev.width, prev.height);
    const blob = await new Promise((resolve) => prev.toBlob(resolve, "image/jpeg", quality));
    prev.width = 0;
    prev.height = 0;
    return blob;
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
    const totalSampled = Math.max(1, Math.floor((imgData.length / 4) / 16));
    for (let i = 0; i < imgData.length; i += 64) {
      const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
      if (lum < 210) darkPixels++;
    }
    return (darkPixels / totalSampled) < 0.0015;
  },

  _preprocessOtsu(ctx, width, height) {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const hist = new Uint32Array(256);
    const gray = new Uint8Array(width * height);

    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const lum = (77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) >> 8;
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
  },

  /**
   * Fast Bradley-Roth Integral Image Adaptive Thresholding
   * Eliminates shadows, uneven lighting, and yellowed paper on scanned books.
   */
  _preprocessAdaptive(ctx, width, height) {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const total = width * height;
    const gray = new Uint8Array(total);
    const integral = new Uint32Array(total);

    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        const idx = rowOffset + x;
        const p = idx * 4;
        const lum = (77 * data[p] + 150 * data[p + 1] + 29 * data[p + 2]) >> 8;
        gray[idx] = lum;
        rowSum += lum;
        integral[idx] = (y > 0 ? integral[idx - width] : 0) + rowSum;
      }
    }

    const s = Math.max(15, Math.floor(width / 24));
    const halfS = s >> 1;
    const tFactor = 0.87; // 13% darker than local neighborhood

    for (let y = 0; y < height; y++) {
      const y1 = Math.max(0, y - halfS);
      const y2 = Math.min(height - 1, y + halfS);
      const rowOffset = y * width;

      for (let x = 0; x < width; x++) {
        const x1 = Math.max(0, x - halfS);
        const x2 = Math.min(width - 1, x + halfS);
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);

        const sum =
          integral[y2 * width + x2] -
          (y1 > 0 ? integral[(y1 - 1) * width + x2] : 0) -
          (x1 > 0 ? integral[y2 * width + (x1 - 1)] : 0) +
          (y1 > 0 && x1 > 0 ? integral[(y1 - 1) * width + (x1 - 1)] : 0);

        const idx = rowOffset + x;
        const val = gray[idx] * count < sum * tFactor ? 0 : 255;
        const p = idx * 4;
        data[p] = val;
        data[p + 1] = val;
        data[p + 2] = val;
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }
};
