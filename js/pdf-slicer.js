/**
 * pdf-slicer.js (v3.0 - Option A: Fully Editable DOCX)
 * Pure Image-First Streaming PDF/Image Renderer & Visual Pre-processor
 * - Original PDF page image is used ONLY as a temporary visual reference (never as DOCX page background)
 * - Guaranteed page.cleanup() and canvas memory release via try...finally
 * - Caps canvas pixels at 14 MP for iPad Safari stability
 * - Extracts distinct non-text graphic/figure crops (2% - 55% page area) so embedded diagrams stay editable inline images
 */

// Keep the API and module worker on the same pinned, patched release.
const PDF_BUILD = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/";

window.PDFSlicer = {
  MAX_FILE_BYTES: 100 * 1024 * 1024,
  MAX_CANVAS_PIXELS: 14000000,

  validateFile(file) {
    if (!file) throw new Error("कोणतीही फाईल निवडलेली नाही.");
    if (file.size === 0) throw new Error(`"${file.name}" ही फाईल रिकामी (0 Bytes) आहे.`);
    if (file.size > this.MAX_FILE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      throw new Error(`"${file.name}" (${mb} MB) ही फाईल 100 MB मर्यादेपेक्षा मोठी आहे.`);
    }
    const lower = file.name.toLowerCase();
    const isPdf = file.type === "application/pdf" || lower.endsWith(".pdf");
    const isImg =
      file.type.startsWith("image/") ||
      /\.(png|jpe?g|webp|bmp|tiff?)$/i.test(lower);

    if (!isPdf && !isImg) {
      throw new Error(`"${file.name}" हा फाईल प्रकार समर्थित नाही (फक्त PDF, PNG, JPG, WebP चालतील).`);
    }
    return { isPdf, isImg };
  },

  async openDocument(file) {
    const { isPdf } = this.validateFile(file);
    if (isPdf) {
      const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
      if (String.fromCharCode(...header) !== "%PDF-") {
        throw new Error("वैध PDF शीर्षक आढळले नाही.");
      }
      const pdfjsLib = await import(PDF_BUILD + "pdf.min.mjs");
      pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_BUILD + "pdf.worker.min.mjs";
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
        isEvalSupported: false,
        enableXfa: false,
        stopAtErrors: true,
        useWorkerFetch: false,
        disableFontFace: false,
        useSystemFonts: true
      });
      try {
        const pdfDoc = await loadingTask.promise;
        return { type: "pdf", pdfDoc, numPages: pdfDoc.numPages };
      } catch (error) {
        await loadingTask.destroy().catch(() => {});
        throw error;
      }
    }
    return { type: "image", file, numPages: 1 };
  },

  async closeDocument(docHandle) {
    if (docHandle && docHandle.type === "pdf" && docHandle.pdfDoc) {
      try {
        await docHandle.pdfDoc.destroy();
      } catch (_) {}
      docHandle.pdfDoc = null;
    }
  },

  async renderPageToImage(docHandle, pageNum, options = {}) {
    let scale = options.scale ?? 260 / 72;
    const applyBinarize = options.binarize === true;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let pdfPage = null;

    try {
      let pageWidthPt = 595.28; // A4 default in points
      let pageHeightPt = 841.89;

      if (docHandle.type === "pdf") {
        pdfPage = await docHandle.pdfDoc.getPage(pageNum);
        const baseViewport = pdfPage.getViewport({ scale: 1.0 });
        pageWidthPt = baseViewport.width;
        pageHeightPt = baseViewport.height;

        let viewport = pdfPage.getViewport({ scale });
        const pixels = viewport.width * viewport.height;
        if (!Number.isFinite(pixels) || pixels <= 0 || scale <= 0) {
          throw new Error("PDF पानाचा आकार अवैध आहे.");
        }
        if (pixels > this.MAX_CANVAS_PIXELS) {
          const ratio = Math.sqrt(this.MAX_CANVAS_PIXELS / pixels);
          scale = scale * ratio;
          viewport = pdfPage.getViewport({ scale });
        }

        // An extreme aspect ratio can exceed browser canvas limits even under 14 MP.
        if (Math.max(viewport.width, viewport.height) > 32767 ||
            Math.min(viewport.width, viewport.height) < 1) {
          throw new Error("PDF पानाचे परिमाण समर्थित नाहीत.");
        }
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await pdfPage.render({ canvasContext: ctx, viewport }).promise;
      } else {
        const img = await this._loadImageFile(docHandle.file);
        let boost = img.width < 1400 ? 1.8 : 1.0;
        if (img.width * boost * img.height * boost > this.MAX_CANVAS_PIXELS) {
          boost = Math.sqrt(this.MAX_CANVAS_PIXELS / (img.width * img.height));
        }
        canvas.width = Math.max(1, Math.floor(img.width * boost));
        canvas.height = Math.max(1, Math.floor(img.height * boost));
        pageWidthPt = (canvas.width / 200) * 72;
        pageHeightPt = (canvas.height / 200) * 72;
        scale = canvas.width / pageWidthPt;

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }

      const widthPx = canvas.width;
      const heightPx = canvas.height;
      const previewDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      if (previewDataUrl === "data:,") throw new Error("पान रेंडर करता आले नाही.");
      const isBlank = this._detectBlankPage(ctx, widthPx, heightPx);

      if (applyBinarize && !isBlank) {
        this._preprocessForDevanagari(ctx, widthPx, heightPx);
      }

      // Avoid retaining base64 copies of large OCR inputs in the JavaScript heap.
      const ocrBlob = isBlank ? null : await new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG तयार करता आली नाही.")), "image/png");
      });
      // Retain a bounded preview for long jobs. Full-size pixels still feed OCR and crops.
      let thumbnail = previewDataUrl;
      if (docHandle.numPages > 12 && widthPx * heightPx > 1000000) {
        const ratio = Math.sqrt(1000000 / (widthPx * heightPx));
        const small = document.createElement("canvas");
        small.width = Math.max(1, Math.floor(widthPx * ratio));
        small.height = Math.max(1, Math.floor(heightPx * ratio));
        small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
        thumbnail = small.toDataURL("image/jpeg", 0.85);
        small.width = small.height = 0;
      }

      return {
        previewDataUrl,
        thumbnail,
        ocrBlob,
        isBlank,
        widthPx,
        heightPx,
        pageWidthPt,
        pageHeightPt,
        effectiveDpi: docHandle.type === "pdf" ? Math.round(scale * 72) : null,
        effectiveScale: Number(scale.toFixed(3))
      };
    } finally {
      if (pdfPage) {
        try {
          pdfPage.cleanup();
        } catch (_) {}
      }
      canvas.width = 0;
      canvas.height = 0;
    }
  },

  /**
   * Crops distinct non-text figure regions from the temporary visual reference image.
   * Rejects full-page regions (>55% area) so a scanned page is NEVER embedded as a page background.
   */
  async extractNonTextFigures(previewDataUrl, widthPx, heightPx, textBboxes) {
    if (!previewDataUrl || !widthPx || !heightPx) return [];

    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = previewDataUrl;
    });

    // Downsample grid (e.g., 80x110 cells) to find cohesive non-text dark/colored figure blocks
    const gridW = 64;
    const gridH = Math.max(32, Math.round((heightPx / widthPx) * gridW));
    const smallCanvas = document.createElement("canvas");
    smallCanvas.width = gridW;
    smallCanvas.height = gridH;
    const sCtx = smallCanvas.getContext("2d", { willReadFrequently: true });
    sCtx.drawImage(img, 0, 0, gridW, gridH);
    const data = sCtx.getImageData(0, 0, gridW, gridH).data;

    // Mark cells occupied by OCR text boxes
    const textMask = new Uint8Array(gridW * gridH);
    (textBboxes || []).forEach((b) => {
      const gx0 = Math.max(0, Math.floor((b.x0 / widthPx) * gridW) - 1);
      const gy0 = Math.max(0, Math.floor((b.y0 / heightPx) * gridH) - 1);
      const gx1 = Math.min(gridW - 1, Math.ceil((b.x1 / widthPx) * gridW) + 1);
      const gy1 = Math.min(gridH - 1, Math.ceil((b.y1 / heightPx) * gridH) + 1);
      for (let y = gy0; y <= gy1; y++) {
        for (let x = gx0; x <= gx1; x++) {
          textMask[y * gridW + x] = 1;
        }
      }
    });

    // Mark active graphic cells (non-white & not covered by text)
    const active = new Uint8Array(gridW * gridH);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      if (textMask[p]) continue;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < 232) active[p] = 1;
    }

    // Connected components BFS
    const visited = new Uint8Array(gridW * gridH);
    const regions = [];
    const totalCells = gridW * gridH;

    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const idx = y * gridW + x;
        if (!active[idx] || visited[idx]) continue;

        let minX = x, maxX = x, minY = y, maxY = y, count = 0;
        const queue = [[x, y]];
        visited[idx] = 1;

        while (queue.length > 0) {
          const [cx, cy] = queue.pop();
          count++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx, ny = cy + dy;
              if (nx < 0 || nx >= gridW || ny < 0 || ny >= gridH) continue;
              const nIdx = ny * gridW + nx;
              if (active[nIdx] && !visited[nIdx]) {
                visited[nIdx] = 1;
                queue.push([nx, ny]);
              }
            }
          }
        }

        const boxAreaRatio = ((maxX - minX + 1) * (maxY - minY + 1)) / totalCells;
        const fillDensity = count / Math.max(1, (maxX - minX + 1) * (maxY - minY + 1));

        // Strict guard: must be distinct figure (2% to 52% page area, non-trivial density)
        if (boxAreaRatio >= 0.02 && boxAreaRatio <= 0.52 && fillDensity >= 0.25) {
          regions.push({
            x0: Math.max(0, Math.floor((minX / gridW) * widthPx) - 6),
            y0: Math.max(0, Math.floor((minY / gridH) * heightPx) - 6),
            x1: Math.min(widthPx, Math.ceil(((maxX + 1) / gridW) * widthPx) + 6),
            y1: Math.min(heightPx, Math.ceil(((maxY + 1) / gridH) * heightPx) + 6)
          });
        }
      }
    }

    smallCanvas.width = 0;
    smallCanvas.height = 0;

    // Crop top 3 largest valid figures max per page
    const figures = [];
    const cropCanvas = document.createElement("canvas");
    const cCtx = cropCanvas.getContext("2d");

    for (const r of regions.slice(0, 3)) {
      const w = Math.max(10, r.x1 - r.x0);
      const h = Math.max(10, r.y1 - r.y0);
      cropCanvas.width = w;
      cropCanvas.height = h;
      cCtx.drawImage(img, r.x0, r.y0, w, h, 0, 0, w, h);
      figures.push({
        type: "image",
        bbox: r,
        widthPx: w,
        heightPx: h,
        dataUrl: cropCanvas.toDataURL("image/png")
      });
    }

    cropCanvas.width = 0;
    cropCanvas.height = 0;
    return figures;
  },

  _loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`"${file.name}" इमेज लोड होऊ शकली नाही.`));
      };
      img.src = url;
    });
  },

  _detectBlankPage(ctx, width, height) {
    const imgData = ctx.getImageData(0, 0, width, height).data;
    // Both input paths composite onto opaque white before this check.
    for (let i = 0; i < imgData.length; i += 4) {
      if (imgData[i] !== 255 || imgData[i + 1] !== 255 ||
          imgData[i + 2] !== 255 || imgData[i + 3] !== 255) return false;
    }
    return true;
  },

  _preprocessForDevanagari(ctx, width, height) {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const hist = new Array(256).fill(0);
    const total = width * height;
    const gray = new Uint8Array(total);

    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      gray[j] = lum;
      hist[lum]++;
    }

    // A single intensity has no foreground/background split.
    if (hist[gray[0]] === total) return;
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

    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const val = gray[j] <= threshold ? 0 : 255;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
    }

    ctx.putImageData(imageData, 0, 0);
  }
};
