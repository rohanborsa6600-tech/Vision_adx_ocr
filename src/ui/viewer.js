// Document viewer (Phase 2 preview + Phase 3 OCR page rendering).
// All processing is local; files never leave the device.
import { validateImport, verifyImportBytes, formatBytes }
  from './import-validation.js';
import { currentDeviceProfile } from '../core/device-profile.js';
import { ViewerState, fitScale, thumbnailScale, pixelCapFactor } from './viewer-state.js';
import { toGrayscale } from '../ocr/preprocess.js';

const $ = (id) => document.getElementById(id);

export function initViewer({ onDocumentChange, onPageChange } = {}) {
  const state = new ViewerState();
  // Phase 7.1: constrained devices (iPad/low-memory) get lower
  // preview/OCR canvas caps; standard keeps Phase 7 caps.
  const profile = currentDeviceProfile().profile;
  let pdfDoc = null;          // PDF.js document proxy
  let pdfLoadingTask = null;  // PDF.js loading task (owns destroy() in v6)
  let pdfLib = null;
  let imageUrl = null;        // object URL for image documents
  let renderTask = null;      // current PDF.js render task (cancellable)
  let currentFile = null;     // kept for OCR re-render at print resolution
  const els = {
    dropzone: $('dropzone'), workspace: $('workspace'), fileInput: $('file-input'),
    status: $('status'), error: $('error'), meta: $('doc-meta'),
    pageInput: $('page-input'), pageCount: $('page-count'),
    zoomLabel: $('zoom-label'), thumbs: $('thumbnails'),
    preview: $('preview'), canvas: $('page-canvas'), image: $('page-image'),
    progressWrap: $('progress-wrap'), progress: $('progress'),
    progressLabel: $('progress-label'),
  };

  function setStatus(msg) { els.status.textContent = msg; }
  function setError(msg) {
    els.error.hidden = !msg;
    els.error.textContent = msg || '';
  }
  function setProgress(pct, label) {
    els.progressWrap.hidden = pct === null;
    if (pct !== null) {
      els.progress.value = Math.max(0, Math.min(100, pct));
      els.progressLabel.textContent = label || '';
    }
  }
  function syncToolbar() {
    if (onPageChange && state.hasDocument) onPageChange(state.page);
    els.pageInput.value = state.page || 1;
    els.pageInput.max = state.pageCount || 1;
    els.pageCount.textContent = state.pageCount;
    els.zoomLabel.textContent = state.fitMode
      ? 'Fit' : `${Math.round(state.zoom * 100)}%`;
    els.meta.textContent = state.hasDocument
      ? `${state.name} · ${formatBytes(state.sizeBytes)} · ${state.pageCount} पाने`
      : '';
    for (const b of els.thumbs.querySelectorAll('.thumb')) {
      const n = Number(b.dataset.page);
      if (n === state.page) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
  }

  async function loadPdfLib() {
    if (pdfLib) return pdfLib;
    pdfLib = await import('../../vendor/pdf/pdf.min.mjs');
    pdfLib.GlobalWorkerOptions.workerSrc =
      new URL('../../vendor/pdf/pdf.worker.min.mjs', import.meta.url).href;
    return pdfLib;
  }

  function cleanupDocument() {
    if (renderTask) { try { renderTask.cancel(); } catch { /* already done */ } renderTask = null; }
    // pdf.js v6: PDFDocumentProxy has no destroy(); the loading task
    // owns teardown. Never let cleanup throw (it broke close/reopen).
    if (pdfLoadingTask) {
      try { pdfLoadingTask.destroy().catch(() => {}); } catch { /* gone */ }
      pdfLoadingTask = null;
    } else if (pdfDoc) {
      try { pdfDoc.cleanup?.(); } catch { /* gone */ }
    }
    pdfDoc = null;
    if (imageUrl) { URL.revokeObjectURL(imageUrl); imageUrl = null; }
    currentFile = null;
    els.thumbs.replaceChildren();
  }

  async function openFile(file) {
    setError('');
    const check = validateImport(file);
    if (!check.ok) {
      setError(`${check.messageMr} (${check.messageEn})`);
      setStatus('');
      return;
    }
    // Magic-byte verification (Phase 7.1): declared type/extension
    // must match the actual bytes before any parser runs. The
    // currently open document is left untouched on rejection.
    try {
      const head = new Uint8Array(
        await file.slice(0, 2048).arrayBuffer());
      const verified = verifyImportBytes(check.kind, head);
      if (!verified.ok) {
        setError(`${verified.messageMr} (${verified.messageEn})`);
        setStatus('');
        return;
      }
    } catch {
      setError('फाइल वाचता आली नाही. (Could not read the file.)');
      setStatus('');
      return;
    }
    cleanupDocument();
    setProgress(10, 'फाइल उघडत आहे…');
    try {
      if (check.kind === 'pdf') await openPdf(file);
      else await openImage(file);
      els.dropzone.hidden = true;
      els.workspace.hidden = false;
      syncToolbar();
      await renderCurrentPage();
      buildThumbnails(); // async, on-demand, generation-guarded
      currentFile = file;
      setStatus(`“${state.name}” उघडले — ${state.pageCount} पाने. OCR साठी तयार.`);
      if (onDocumentChange) onDocumentChange(state);
    } catch (err) {
      cleanupDocument();
      state.closeDocument();
      els.workspace.hidden = true;
      els.dropzone.hidden = false;
      const detail = err && err.name === 'PasswordException'
        ? 'PDF ला पासवर्ड आहे; पासवर्ड-संरक्षित PDF अजून चालत नाही.'
        : 'फाइल उघडता आली नाही. फाइल खराब असू शकते.';
      setError(`${detail} (Could not open the file.)`);
    } finally {
      setProgress(null);
    }
  }

  async function openPdf(file) {
    const lib = await loadPdfLib();
    const data = new Uint8Array(await file.arrayBuffer());
    // Embedded PDF JavaScript / XFA are never executed (Phase 7).
    pdfLoadingTask = lib.getDocument(
      { data, enableScripting: false, enableXfa: false });
    pdfDoc = await pdfLoadingTask.promise;
    state.openDocument({
      kind: 'pdf', name: file.name, sizeBytes: file.size,
      pageCount: pdfDoc.numPages,
    });
    els.image.hidden = true;
    els.canvas.hidden = false;
  }

  async function openImage(file) {
    imageUrl = URL.createObjectURL(file);
    await new Promise((resolve, reject) => {
      els.image.onload = resolve;
      els.image.onerror = reject;
      els.image.src = imageUrl;
    });
    state.openDocument({
      kind: 'image', name: file.name, sizeBytes: file.size, pageCount: 1,
    });
    els.canvas.hidden = true;
    els.image.hidden = false;
  }

  async function renderCurrentPage() {
    if (!state.hasDocument) return;
    const generation = state.generation;
    if (state.kind === 'image') {
      applyImageZoom();
      syncToolbar();
      return;
    }
    const page = await pdfDoc.getPage(state.page);
    if (!state.isCurrent(generation)) return;
    const base = page.getViewport({ scale: 1 });
    const box = els.preview.getBoundingClientRect();
    const scale = state.fitMode
      ? fitScale(base.width, base.height, Math.max(280, box.width - 32), Math.max(320, box.height - 32))
      : state.zoom;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // Cap preview canvas by device profile (16 MP standard,
    // 8 MP constrained; iPad Safari canvas limits / DoS).
    const cap = pixelCapFactor(base.width * scale * dpr,
      base.height * scale * dpr, profile.previewMaxPixels);
    const viewport = page.getViewport({ scale: scale * dpr * cap });
    els.canvas.width = Math.floor(viewport.width);
    els.canvas.height = Math.floor(viewport.height);
    els.canvas.style.width = `${Math.floor(base.width * scale)}px`;
    els.canvas.style.height = `${Math.floor(base.height * scale)}px`;
    if (renderTask) { try { renderTask.cancel(); } catch { /* done */ } }
    renderTask = page.render({
      canvasContext: els.canvas.getContext('2d'), viewport,
    });
    try { await renderTask.promise; } catch (e) {
      if (!e || e.name !== 'RenderingCancelledException') throw e;
    }
    if (state.isCurrent(generation)) syncToolbar();
  }

  function applyImageZoom() {
    const img = els.image;
    if (state.fitMode) {
      img.style.width = '100%';
      img.style.maxWidth = '900px';
    } else {
      img.style.maxWidth = 'none';
      img.style.width = `${Math.round((img.naturalWidth || 800) * state.zoom)}px`;
    }
  }

  async function buildThumbnails() {
    const generation = state.generation;
    els.thumbs.replaceChildren();
    if (state.kind === 'image') {
      els.thumbs.appendChild(thumbButton(1, (btn) => {
        const img = document.createElement('img');
        img.src = imageUrl; img.alt = '';
        btn.prepend(img);
      }));
      syncToolbar();
      return;
    }
    // Lazy thumbnails: buttons for all pages, render only when scrolled
    // into view — bounds memory/time on large PDFs (251+ pages).
    const renderThumb = async (btn) => {
      const n = Number(btn.dataset.page);
      if (btn.dataset.rendered || !state.isCurrent(generation)) return;
      btn.dataset.rendered = '1';
      try {
        const page = await pdfDoc.getPage(n);
        if (!state.isCurrent(generation)) return;
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: thumbnailScale(base.width) });
        const c = document.createElement('canvas');
        c.width = Math.floor(viewport.width);
        c.height = Math.floor(viewport.height);
        await page.render({ canvasContext: c.getContext('2d'), viewport }).promise;
        if (state.isCurrent(generation)) btn.prepend(c);
      } catch { /* thumbnail failure must not break the viewer */ }
    };
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { observer.unobserve(e.target); renderThumb(e.target); }
      }
    }, { root: els.thumbs, rootMargin: '200px' });
    for (let n = 1; n <= state.pageCount; n++) {
      const btn = thumbButton(n, () => {});
      els.thumbs.appendChild(btn);
      observer.observe(btn);
    }
    syncToolbar();
  }

  function thumbButton(n, decorate) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb';
    btn.dataset.page = String(n);
    btn.setAttribute('aria-label', `पान ${n}`);
    const label = document.createElement('span');
    label.textContent = String(n);
    btn.appendChild(label);
    decorate(btn);
    btn.addEventListener('click', () => {
      state.goToPage(n);
      renderCurrentPage();
    });
    return btn;
  }

  /**
   * Render one page at OCR resolution (~300 dpi for PDF, capped for
   * memory) and return its grayscale buffer. Page-by-page: the canvas
   * is released before returning, so large PDFs stay bounded.
   */
  async function renderPageGray(pageNumber) {
    if (!state.hasDocument) throw new Error('No document open');
    const canvas = document.createElement('canvas');
    try {
      let dpi = 300;
      if (state.kind === 'pdf') {
        const page = await pdfDoc.getPage(pageNumber);
        const base = page.getViewport({ scale: 1 });
        let scale = 300 / 72;
        const maxPixels = profile.ocrMaxPixels;
        if (base.width * scale * base.height * scale > maxPixels) {
          scale = Math.sqrt(maxPixels / (base.width * base.height));
        }
        if (base.width * scale > profile.ocrMaxWidth) {
          scale = profile.ocrMaxWidth / base.width;
        }
        dpi = Math.round(scale * 72);
        const viewport = page.getViewport({ scale });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        page.cleanup();
      } else {
        const img = els.image;
        const nw = img.naturalWidth || 1;
        const nh = img.naturalHeight || 1;
        let scale = 1;
        if (nw < 1400) scale = Math.min(2, 2800 / nw);
        if (nw * scale > profile.ocrMaxWidth) scale = profile.ocrMaxWidth / nw;
        // Same profile MP cap as PDF: a tall image must not allocate
        // a gigapixel canvas (Phase 7; 9 MP constrained in 7.1).
        scale *= pixelCapFactor(nw * scale, nh * scale, profile.ocrMaxPixels);
        canvas.width = Math.max(1, Math.round(nw * scale));
        canvas.height = Math.max(1, Math.round(nh * scale));
        dpi = Math.round(150 * scale);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return {
        gray: toGrayscale(image.data, canvas.width, canvas.height),
        width: canvas.width, height: canvas.height, dpi,
      };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  // --- wiring -------------------------------------------------------------
  $('open-btn').addEventListener('click', () => els.fileInput.click());
  els.dropzone.addEventListener('click', () => els.fileInput.click());
  els.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.fileInput.click(); }
  });
  els.fileInput.addEventListener('change', () => {
    const f = els.fileInput.files && els.fileInput.files[0];
    els.fileInput.value = '';
    if (f) openFile(f);
  });
  for (const evt of ['dragenter', 'dragover']) {
    document.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.add('dragging');
    });
  }
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) els.dropzone.classList.remove('dragging');
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    els.dropzone.classList.remove('dragging');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) openFile(f);
  });
  $('prev-page').addEventListener('click', () => { state.prevPage(); renderCurrentPage(); });
  $('next-page').addEventListener('click', () => { state.nextPage(); renderCurrentPage(); });
  els.pageInput.addEventListener('change', () => {
    state.goToPage(els.pageInput.value);
    renderCurrentPage();
  });
  $('zoom-in').addEventListener('click', () => { state.zoomIn(); renderCurrentPage(); });
  $('zoom-out').addEventListener('click', () => { state.zoomOut(); renderCurrentPage(); });
  $('zoom-fit').addEventListener('click', () => { state.fit(); renderCurrentPage(); });
  $('close-doc').addEventListener('click', () => {
    cleanupDocument();
    state.closeDocument();
    els.workspace.hidden = true;
    els.dropzone.hidden = false;
    if (onDocumentChange) onDocumentChange(state);
    setStatus('दस्तऐवज बंद केला.');
    setError('');
  });
  els.preview.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { state.nextPage(); renderCurrentPage(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { state.prevPage(); renderCurrentPage(); }
    if (e.key === '+' || e.key === '=') { state.zoomIn(); renderCurrentPage(); }
    if (e.key === '-') { state.zoomOut(); renderCurrentPage(); }
  });
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (!state.hasDocument || !state.fitMode) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderCurrentPage, 200);
  });
  setStatus('दस्तऐवज निवडा — PDF किंवा प्रतिमा. प्रक्रिया पूर्णपणे स्थानिक आहे.');
  return { state, openFile, renderPageGray, profile,
    getFile: () => currentFile };
}
