/**
 * app.js (v3.0 - Option A: Fully Editable Word DOCX Studio | Online-Only GitHub Pages)
 * - Unregisters any stale Service Workers / offline caches
 * - Processes every PDF page as a temporary visual image -> Structured Editable Word Elements
 * - Displays per-page Layout Fidelity & Comparison Report
 * - Syncs manual edits directly into Editable Paragraphs, Headings, and Tables for DOCX export
 * - XSS-safe DOM rendering (textContent only)
 */

const persistSession = document.getElementById("persistSession");
persistSession.checked = false;
const STORAGE_KEY = "vision_adx_ocr_option_a_v3";

const state = {
  queue: [],
  activeItemId: null,
  activePageIndex: 0,
  isProcessing: false,
  isPaused: false,
  currentSuggestions: []
};

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const queueList = document.getElementById("queueList");
const globalStatus = document.getElementById("globalStatus");
const activeFileName = document.getElementById("activeFileName");
const pageStats = document.getElementById("pageStats");
const pageIndicator = document.getElementById("pageIndicator");
const pagePreviewImg = document.getElementById("pagePreviewImg");
const ocrTextEditor = document.getElementById("ocrTextEditor");
const binarizeToggle = document.getElementById("binarizeToggle");
const extractFiguresToggle = document.getElementById("extractFiguresToggle");
const dpiSelect = document.getElementById("dpiSelect");
const dpiLabel = document.getElementById("dpiLabel");
const auditDrawer = document.getElementById("auditDrawer");
const auditList = document.getElementById("auditList");
const retryPageBtn = document.getElementById("retryPageBtn");
const layoutReportBar = document.getElementById("layoutReportBar");
const reportChips = document.getElementById("reportChips");
const reportWarnings = document.getElementById("reportWarnings");

// Online-only: actively unregister any old Service Workers and clear old caches
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    const scope = new URL("./", location.href).href;
    regs.filter(reg => reg.scope === scope).forEach(reg => reg.unregister());
  }).catch(() => {});
}
if ("caches" in window) {
  caches.keys().then((keys) => {
    keys.forEach((key) => {
      if (key.startsWith("vision-adx-ocr-")) caches.delete(key);
    });
  }).catch(() => {});
}

window.addEventListener("offline", () => {
  globalStatus.textContent = "इंटरनेट बंद आहे — कृपया ऑनलाइन कनेक्शन तपासा";
});
window.addEventListener("online", () => {
  if (!state.isProcessing) {
    globalStatus.textContent = "तयार • Option A (Fully Editable DOCX)";
  }
});

function restoreSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
      saved.items.forEach((s) => {
        state.queue.push({
          id: s.id,
          file: null,
          fileSize: s.fileSize || 0,
          name: s.name,
          status: s.complete ? "restored" : "review",
          totalPages: s.totalPages,
          donePages: s.pages.length,
          pages: s.pages
        });
      });
      state.activeItemId = saved.activeItemId || state.queue[0].id;
      state.activePageIndex = saved.activePageIndex || 0;
      renderQueue();
      updateInspector();
      globalStatus.textContent = "मागील सत्रातील संपादित मजकूर पुनर्प्राप्त केला ✓";
    }
  } catch (_) {
    alert("जतन केलेले सत्र उघडता आले नाही.");
  }
}

function saveSession() {
  if (!persistSession.checked) return;
  try {
    const serializable = {
      activeItemId: state.activeItemId,
      activePageIndex: state.activePageIndex,
      items: state.queue
        .filter((item) => item.pages && item.pages.length > 0)
        .map((item) => ({
          id: item.id,
          name: item.name,
          fileSize: item.file ? item.file.size : item.fileSize || 0,
          totalPages: item.totalPages,
          // Previews and figures are intentionally excluded from browser storage.
          complete: canExport(item) && !item.pages.some(p => p.pageModel.report.figures),
          pages: item.pages.map((p) => ({
            pageNum: p.pageNum,
            previewUrl: "",
            text: p.text,
            rawText: p.rawText,
            normalizedText: p.normalizedText,
            review: p.review,
            isBlank: p.isBlank,
            effectiveDpi: p.effectiveDpi,
            requestedDpi: p.requestedDpi,
            confidence: p.confidence,
            error: p.error || false,
            userEdited: p.userEdited || false,
            pageModel: p.pageModel
              ? {
                  pageWidthTwips: p.pageModel.pageWidthTwips,
                  pageHeightTwips: p.pageModel.pageHeightTwips,
                  margins: p.pageModel.margins,
                  report: p.pageModel.report,
                  literal: p.pageModel.literal,
                  elements: (p.pageModel.elements || []).filter((e) => e.type !== "image")
                }
              : null
          }))
        }))
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch (_) {
    persistSession.checked = false;
    alert("सत्र जतन झाले नाही. उपलब्ध जागा आणि ब्राउझरच्या परवानग्या तपासा.");
  }
}

function clearSession() {
  persistSession.checked = false;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (_) {
    alert("जुने सत्र मिटवता आले नाही. ब्राउझरची साइट माहिती तपासा.");
  }
}

persistSession.addEventListener("change", () => {
  if (!persistSession.checked) return clearSession();
  if (!state.queue.length) restoreSavedSession();
  else saveSession();
});
document.getElementById("clearSession").addEventListener("click", clearSession);

function selectedScale() {
  return Number(dpiSelect.value) / 72;
}

function showDpi(page) {
  dpiLabel.textContent = page?.effectiveDpi
    ? `पान: ${page.effectiveDpi} DPI (निवड ${page.requestedDpi})`
    : page ? "प्रतिमा" : `${dpiSelect.value} DPI`;
}
dpiSelect.addEventListener("change", () => {
  const item = state.queue.find(q => q.id === state.activeItemId);
  showDpi(item?.pages[state.activePageIndex]);
});

const performanceMode = document.getElementById("performanceMode");
performanceMode.value = initialMode();
performanceMode.addEventListener("change", configureMode);
configureMode();
document.getElementById("closeAudit").addEventListener("click", () => {
  auditDrawer.style.display = "none";
});

dropzone.addEventListener("click", () => fileInput.click());
document.getElementById("addFilesBtn").addEventListener("click", () => fileInput.click());

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  handleFiles(e.dataTransfer.files);
});

fileInput.addEventListener("change", (e) => {
  handleFiles(e.target.files);
  fileInput.value = "";
});

async function handleFiles(fileList) {
  const files = Array.from(fileList);
  for (const file of files) {
    if (state.queue.length >= 5) {
      alert("एका वेळी कमाल ५ फाईल्स रांगेत ठेवता येतात.");
      break;
    }

    try {
      window.PDFSlicer.validateFile(file);
    } catch (valErr) {
      alert(valErr.message);
      continue;
    }

    const id = "job_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    const item = {
      id,
      file,
      fileSize: file.size,
      name: file.name,
      status: "queued",
      totalPages: 0,
      donePages: 0,
      pages: []
    };
    state.queue.push(item);
    if (!state.activeItemId) {
      state.activeItemId = id;
    }
  }
  renderQueue();
  processQueue();
}

function ocrSettings() {
  return {
    ...performanceSettings(),
    model: document.getElementById("ocrModel").value,
    kind: document.getElementById("ocrKind").value,
    hindi: document.getElementById("hinOCR").checked,
    english: document.getElementById("engOCR").checked,
    selectReading: document.getElementById("selectReading").checked,
    otsu: binarizeToggle.checked
  };
}

async function processSinglePage(item, pageNum, scale, settings = ocrSettings()) {
  globalStatus.textContent = `${item.name} • पेज ${pageNum}/${item.totalPages} इमेज रेंडर होत आहे...`;

  const rendered = await window.PDFSlicer.renderPageToImage(item.docHandle, pageNum, {
    scale,
    binarize: false, keepCanvas: true, pixels: settings.pixels, signal: item.controller?.signal
  });
  try {
    return await recognizeRendered(item, pageNum, scale, settings, rendered);
  } finally {
    rendered.canvas.width = rendered.canvas.height = 0;
  }
}

async function recognizeRendered(item, pageNum, scale, settings, rendered) {
  if (item.controller?.signal.aborted) return null;

  let ocrRes = { text: "", confidence: null, blocks: [], paragraphs: [], lines: [], words: [] };
  let extractedFigures = [];
  let incomplete = false;

  if (!rendered.isBlank) {
    ocrRes = await window.LocalOCREngine.recognizePage(rendered.ocrBlob, (msg) => {
      if (!state.isPaused && !item.controller?.signal.aborted) {
        globalStatus.textContent = `${item.name} • पेज ${pageNum}/${item.totalPages} (${msg})`;
      }
    }, { ...settings, image: rendered.canvas, signal: item.controller?.signal });
    rendered.ocrBlob = null;

    if (extractFiguresToggle.checked && !item.controller?.signal.aborted) {
      try {
        const textBoxes = (ocrRes.sourceLines || ocrRes.lines || []).map(line => line?.bbox).filter(Boolean);
        extractedFigures = await window.PDFSlicer.extractNonTextFigures(
          rendered.canvas, rendered.widthPx, rendered.heightPx, textBoxes
        );
        const bytes = extractedFigures.reduce((n, f) => n + f.blob.size, 0);
        const retained = (item.figureBytes || 0) - (item.pages?.[pageNum - 1]?.figureBytes || 0);
        if (retained + bytes > settings.figuresMiB * 1048576) {
          extractedFigures = [];
          incomplete = true;
          ocrRes.review?.flags.push("आकृत्यांची स्मृती मर्यादा गाठली. लहान संच किंवा आकृत्यांशिवाय पुन्हा स्कॅन करा.");
        }
      } catch {
        incomplete = true;
      }
    }
  }

  // Keep recognition output available even if a later reconstruction step fails.
  const rawText = LayoutAnalyzer.sourceText(ocrRes);
  let pageModel;
  try {
    pageModel = LayoutAnalyzer.analyzePage(ocrRes, rendered, extractedFigures);
  } catch {
    incomplete = true;
    pageModel = LayoutAnalyzer.analyzePage({ text: rawText, confidence: ocrRes.confidence }, rendered);
  }
  if (ocrRes.review) {
    pageModel.report.warnings.push(...ocrRes.review.flags);
    if (ocrRes.review.choices.length) pageModel.report.warnings.push("पर्यायी वाचन देवनागरी ऑडिटमध्ये तपासा.");
  }
  if (incomplete) pageModel.report.warnings.push("पुनर्रचना अपूर्ण आहे. पुन्हा स्कॅन करा.");

  let preview;
  if (state.activeItemId === item.id && state.activePageIndex === pageNum - 1) {
    try { preview = await PDFSlicer.preview(rendered.canvas, settings.preview); }
    catch { pageModel.report.warnings.push("पूर्वदृश्य उपलब्ध नाही."); }
  }
  return {
    pageNum, preview,
    previewUrl: "",
    figureBytes: extractedFigures.reduce((n, f) => n + f.blob.size, 0),
    text: pageModel.plainText,
    rawText,
    normalizedText: rawText.normalize("NFC"),
    review: ocrRes.review,
    isBlank: rendered.isBlank,
    requestedDpi: Math.round(scale * 72),
    effectiveDpi: rendered.effectiveDpi,
    confidence: pageModel.report.avgConfidence,
    pageModel,
    userEdited: false,
    error: incomplete
  };
}

function pagesComplete(item) {
  return Number.isInteger(item.totalPages) && item.totalPages > 0 &&
    item.donePages === item.totalPages && item.pages.length === item.totalPages &&
    Array.from(item.pages).every((page, index) =>
      page?.pageNum === index + 1 && page.error === false &&
      Array.isArray(page.pageModel?.elements) &&
      (page.isBlank || page.userEdited || page.pageModel.elements.length > 0) &&
      (page.isBlank === true || page.text?.trim())
    );
}

function canExport(item) {
  return Boolean(item && !item.retrying &&
    ["done", "restored"].includes(item.status) && pagesComplete(item));
}

function refreshStatus(item) {
  if (item.file && item.donePages === item.totalPages && item.status !== "processing") {
    item.status = pagesComplete(item) ? "done" : "review";
  }
}

async function processQueue() {
  if (state.isProcessing || state.isPaused || state.queue.some(item => item.retrying)) return;
  const item = state.queue.find(q => q.status === "queued");
  if (!item) {
    globalStatus.textContent = state.queue.some(q => !canExport(q))
      ? "अपूर्ण पाने तपासा. त्रुटी असल्यास पुन्हा प्रयत्न करा."
      : state.queue.length ? "सर्व फाईल्स पूर्ण झाल्या ✓" : "तयार";
    return;
  }

  state.isProcessing = true;
  clearTimeout(state.idleTimer);
  item.status = "processing";
  item.controller = new AbortController();
  const { signal } = item.controller;
  item.settings ??= ocrSettings();
  item.scale ??= selectedScale();
  const { batch, mode } = item.settings;
  renderQueue();
  try {
    globalStatus.textContent = item.name + " उघडत आहे…";
    item.docHandle = await PDFSlicer.openDocument(item.file, signal);
    item.totalPages = item.docHandle.numPages;
    for (let p = item.donePages + 1; p <= item.totalPages; p++) {
      if (signal.aborted || state.isPaused) break;
      let page;
      try {
        page = await processSinglePage(item, p, item.scale, item.settings);
      } catch (error) {
        if (signal.aborted) break;
        if (error.name === "ModelLoadError") {
          // Stop at the last completed page. Never repeat a bad download for the whole PDF.
          throw new Error(`पान ${p} • ${error.message}`);
        }
        page = { pageNum: p, previewUrl: "", text: "", errorMessage: error.message,
          confidence: null, pageModel: null, userEdited: false, error: true };
      }
      if (!page || signal.aborted) break;
      item.figureBytes = (item.figureBytes || 0) + (page.figureBytes || 0);
      item.pages.push(page);
      item.donePages = p;
      if (state.activeItemId === item.id && state.activePageIndex === p - 1) {
        updateInspector();
      } else {
        page.preview = null;
      }
      renderQueue();
      if (p % batch === 0) {
        saveSession();
        await item.docHandle.pdfDoc?.cleanup();
        // Periodically retire the high-water WASM heap without parallel workers.
        if (p < item.totalPages && mode !== "high") await LocalOCREngine.release();
      }
      await yieldToBrowser(mode === "low" ? 30 : 0);
    }
    item.status = item.donePages < item.totalPages ? "queued" : pagesComplete(item) ? "done" : "review";
  } catch (error) {
    item.status = "error";
    item.errorMsg = error.message;
  } finally {
    await PDFSlicer.closeDocument(item.docHandle);
    item.docHandle = null;
    if (signal.aborted || state.isPaused || item.totalPages > 1 || mode === "low") {
      await LocalOCREngine.release();
    }
    item.controller = null;
    state.isProcessing = false;
    if (LocalOCREngine.worker) {
      state.idleTimer = setTimeout(() => {
        if (!state.isProcessing && !state.queue.some(q => q.retrying)) LocalOCREngine.release();
      }, 15000);
    }
    saveSession();
    renderQueue();
    if (state.isPaused) globalStatus.textContent = "थांबवले. पूर्ण पाने या टॅबमध्ये सुरक्षित आहेत.";
    else processQueue();
  }
}

function renderQueue() {
  queueList.textContent = "";

  if (state.queue.length === 0) {
    const emptyMsg = document.createElement("p");
    emptyMsg.style.cssText =
      "font-size:0.82rem; color:var(--text-secondary); text-align:center; padding:24px 0;";
    emptyMsg.textContent = "अद्याप कोणतीही फाईल निवडलेली नाही.";
    queueList.appendChild(emptyMsg);
    return;
  }

  state.queue.forEach((item) => {
    const pct = item.totalPages ? Math.round((item.donePages / item.totalPages) * 100) : 0;

    const card = document.createElement("div");
    card.className = "queue-item" + (item.id === state.activeItemId ? " selected" : "");
    card.addEventListener("click", () => {
      state.activeItemId = item.id;
      state.activePageIndex = 0;
      renderQueue();
      updateInspector();
    });

    const header = document.createElement("div");
    header.className = "queue-header";

    const nameSpan = document.createElement("span");
    nameSpan.style.cssText =
      "overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:185px;";
    nameSpan.textContent = item.name;
    nameSpan.title = item.name;

    const rightControls = document.createElement("div");
    rightControls.style.cssText = "display:flex; align-items:center; gap:8px;";

    const statusSpan = document.createElement("span");
    statusSpan.style.cssText = "color:var(--accent-teal); font-size:0.76rem;";
    statusSpan.textContent =
      item.status === "done" || item.status === "restored"
        ? "पूर्ण ✓"
        : item.status === "review" ? "तपासा"
        : item.status === "error"
        ? "त्रुटी"
        : `${item.donePages}/${item.totalPages || "?"} (${pct}%)`;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "✕";
    removeBtn.title = "फाईल रांगेतून काढा";
    removeBtn.style.cssText =
      "background:rgba(239,68,68,0.18); border:1px solid rgba(239,68,68,0.35); color:#fca5a5; border-radius:999px; width:22px; height:22px; font-size:0.72rem; cursor:pointer;";
    removeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      removeQueueItem(item.id);
    });

    rightControls.appendChild(statusSpan);
    rightControls.appendChild(removeBtn);
    header.appendChild(nameSpan);
    header.appendChild(rightControls);

    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const meta = document.createElement("div");
    meta.className = "queue-meta";
    const sizeSpan = document.createElement("span");
    const bytes = item.file ? item.file.size : item.fileSize || 0;
    sizeSpan.textContent = `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

    const modeSpan = document.createElement("span");
    modeSpan.textContent = "Option A • Editable DOCX";

    meta.appendChild(sizeSpan);
    meta.appendChild(modeSpan);

    card.appendChild(header);
    card.appendChild(track);
    card.appendChild(meta);
    const failures = item.pages.filter(p => p.error || (!p.isBlank && !p.text?.trim()));
    if (failures.length || item.status === "error") {
      const issue = document.createElement("button");
      issue.type = "button";
      issue.className = "mini-btn";
      issue.textContent = item.status === "error"
        ? (item.errorMsg || "फाइल उघडता आली नाही") + " • पुन्हा प्रयत्न"
        : "अपूर्ण पाने " + failures.map(p => p.pageNum).join(", ");
      issue.onclick = event => {
        event.stopPropagation();
        state.activeItemId = item.id;
        if (item.status === "error") {
          item.status = "queued";
          processQueue();
        } else {
          state.activePageIndex = failures[0].pageNum - 1;
          updateInspector();
        }
      };
      card.appendChild(issue);
    }
    const changed = item.pages.filter(p => p?.review?.processing);
    if (changed.length) {
      const inspect = document.createElement("button");
      inspect.className = "mini-btn";
      inspect.type = "button";
      inspect.textContent = "दोन्ही वाचने तपासा • पाने " + changed.length;
      inspect.addEventListener("click", event => {
        event.stopPropagation();
        const current = state.activeItemId === item.id ? state.activePageIndex + 1 : 0;
        const next = changed.find(p => p.pageNum > current) || changed[0];
        state.activeItemId = item.id;
        state.activePageIndex = next.pageNum - 1;
        renderQueue();
        updateInspector();
      });
      card.appendChild(inspect);
    }
    queueList.appendChild(card);
  });
}

async function removeQueueItem(id) {
  const idx = state.queue.findIndex((q) => q.id === id);
  if (idx === -1) return;
  const item = state.queue[idx];

  // Only the queue owner may reset isProcessing or release its document.
  item.controller?.abort();
  state.queue.splice(idx, 1);
  if (!item.controller && !state.isProcessing && !state.queue.length) {
    await LocalOCREngine.release();
  }

  if (state.activeItemId === id) {
    state.activeItemId = state.queue.length > 0 ? state.queue[0].id : null;
    state.activePageIndex = 0;
  }

  saveSession();
  renderQueue();
  updateInspector();

  if (!state.isPaused && state.queue.length > 0) {
    processQueue();
  }
}

function renderLayoutReport(pageObj) {
  reportChips.textContent = "";
  reportWarnings.textContent = "";

  if (!pageObj || !pageObj.pageModel || !pageObj.pageModel.report) {
    layoutReportBar.style.display = "none";
    return;
  }

  layoutReportBar.style.display = "flex";
  const r = pageObj.pageModel.report;

  const chips = [
    `शीर्षके (Headings): ${r.headings}`,
    `परिच्छेद (Paragraphs): ${r.paragraphs}`,
    `तक्ते (Tables): ${r.tables}`,
    `चित्रे (Figures): ${r.figures}`,
    `फॉन्ट अंदाज: ${r.bodyFontPt} pt`,
    r.avgConfidence == null ? "OCR विश्वासपातळी: उपलब्ध नाही" : `OCR विश्वासपातळी: ${r.avgConfidence}%`
  ];

  chips.forEach((label) => {
    const chip = document.createElement("span");
    chip.className = "report-chip";
    chip.textContent = label;
    reportChips.appendChild(chip);
  });

  if (r.warnings && r.warnings.length > 0) {
    reportWarnings.textContent = "तुलनात्मक टीप: " + r.warnings.join(" • ");
  } else {
    reportWarnings.textContent = "तुलनात्मक टीप: साधी एक-कॉलम रचना — मूळ PDF शी उच्च सुसंगतता अपेक्षित ✓";
    reportWarnings.style.color = "var(--accent-teal)";
  }
}

// Create only the selected crop on demand. No extra images are stored with the page.
function showNumbers(page) {
  const panel = document.getElementById("numberReview");
  const list = document.getElementById("numberRows");
  const canvas = document.getElementById("numberCrop");
  canvas.width = canvas.height = 0;
  panel.hidden = true;
  const toggle = document.getElementById("toggleNumbers");
  const body = document.getElementById("numberBody");
  body.hidden = true;
  toggle.setAttribute("aria-expanded", "false");
  list.onchange = toggle.onclick = null;
  list.replaceChildren();
  document.getElementById("numberText").textContent = "";
  if (!page?.review?.visual?.length || !page.previewUrl) return;
  const lines = page.review.visual;
  panel.hidden = false;
  const refresh = async () => {
    if (body.hidden) {
      canvas.width = canvas.height = 0;
      return;
    }
    if (!list.length) {
      lines.forEach((line, index) => list.add(new Option(line.text, index)));
    }
    const line = lines[list.selectedIndex];
    if (!line) return;
    // A changed reading need not have a one-to-one mapping to source lines.
    document.getElementById("numberText").textContent = page.review.processing
      ? page.rawText : line.text;
    canvas.width = canvas.height = 0;
    try { await pagePreviewImg.decode(); } catch { return; }
    if (body.hidden || pagePreviewImg.src !== page.previewUrl || lines[list.selectedIndex] !== line) return;
    const w = pagePreviewImg.naturalWidth, h = pagePreviewImg.naturalHeight;
    const margin = Math.max(4, line.h * h * 0.25);
    const x = Math.max(0, line.x * w - margin), y = Math.max(0, line.y * h - margin);
    const width = Math.min(w - x, line.w * w + 2 * margin);
    const height = Math.min(h - y, line.h * h + 2 * margin);
    const zoom = Math.min(3, 3200 / width, 400 / height);
    canvas.width = Math.ceil(width * zoom);
    canvas.height = Math.ceil(height * zoom);
    canvas.getContext("2d").drawImage(pagePreviewImg, x, y, width, height, 0, 0, canvas.width, canvas.height);
  };
  list.onchange = refresh;
  toggle.onclick = () => {
    body.hidden = !body.hidden;
    toggle.setAttribute("aria-expanded", String(!body.hidden));
    refresh();
  };
}

let viewedPage, previewRequest;
let previewWork = Promise.resolve();

function releasePreview() {
  previewRequest?.abort();
  if (viewedPage?.previewUrl) {
    URL.revokeObjectURL(viewedPage.previewUrl);
    viewedPage.previewUrl = "";
  }
  viewedPage = null;
  pagePreviewImg.removeAttribute("src");
  showNumbers();
}

function displayPreview(item, page) {
  if (viewedPage === page && page.previewUrl) return;
  releasePreview();
  viewedPage = page;
  const attach = blob => {
    page.previewUrl = URL.createObjectURL(blob);
    pagePreviewImg.src = page.previewUrl;
    showNumbers(page);
  };
  if (page.preview) {
    attach(page.preview);
    page.preview = null;
    return;
  }
  if (!item.file || page.error) return;
  previewRequest = new AbortController();
  const { signal } = previewRequest;
  // Only one bounded on-demand rendering. Never run OCR when paging through results.
  previewWork = previewWork.then(async () => {
    if (signal.aborted) return;
    let handle;
    try {
      handle = await PDFSlicer.openDocument(item.file, signal);
      if (signal.aborted) return;
      const result = await PDFSlicer.renderPageToImage(handle, page.pageNum, {
        previewOnly: true, pixels: item.settings?.preview || 480000,
        scale: (page.requestedDpi || 220) / 72, signal
      });
      if (!signal.aborted) attach(result.preview);
    } catch {
      if (!signal.aborted) pageStats.textContent = "पूर्वदृश्य उपलब्ध नाही. मूळ फाइल तपासा.";
    } finally {
      await PDFSlicer.closeDocument(handle);
    }
  });
}

function updateInspector() {
  state.currentSuggestions = [];
  auditList.replaceChildren();
  auditDrawer.style.display = "none";
  showDpi();
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item) {
    activeFileName.textContent = "Live Page Inspector";
    pageIndicator.textContent = "पेज 0 / 0";
    pageStats.textContent = "प्रत्येक पान इमेजवरून Editable Word Elements मध्ये रूपांतरित होते.";
    releasePreview();
    ocrTextEditor.value = "";
    retryPageBtn.style.display = "none";
    auditDrawer.style.display = "none";
    layoutReportBar.style.display = "none";
    return;
  }

  activeFileName.textContent = item.name;
  const total = item.pages.length;

  if (total === 0) {
    pageIndicator.textContent = "पेज 0 / 0";
    releasePreview();
    ocrTextEditor.value = "";
    retryPageBtn.style.display = "none";
    layoutReportBar.style.display = "none";
    return;
  }

  if (state.activePageIndex >= total) state.activePageIndex = total - 1;
  if (state.activePageIndex < 0) state.activePageIndex = 0;

  const pageObj = item.pages[state.activePageIndex];
  showDpi(pageObj);
  pageIndicator.textContent = `पेज ${pageObj.pageNum} / ${item.totalPages}`;
  pageStats.textContent = pageObj.error
    ? (pageObj.errorMessage || "या पेजवर त्रुटी आली होती") + " • पुन्हा प्रयत्न करा"
    : `Editable Elements तयार • # Heading1, ## Heading2, | Table | फॉरमॅटमध्ये थेट संपादन करता येते`;

  displayPreview(item, pageObj);
  ocrTextEditor.value = pageObj.text;
  retryPageBtn.style.display = item.file ? "inline-block" : "none";
  renderLayoutReport(pageObj);
}

document.getElementById("showRaw").addEventListener("click", () => {
  const item = state.queue.find(q => q.id === state.activeItemId);
  const page = item?.pages[state.activePageIndex];
  if (!page) return;
  const first = page.review?.firstText;
  alert(first !== undefined
    ? `प्रतिमेचे पहिले वाचन\n${first}\n\nप्रक्रियेनंतरचे OCR\n${page.rawText}`
    : page.rawText || "मूळ OCR मजकूर उपलब्ध नाही.");
});

retryPageBtn.addEventListener("click", async () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || !item.file || !item.pages[state.activePageIndex]) return;

  const pageObj = item.pages[state.activePageIndex];
  if (state.isProcessing || state.isPaused) return alert("प्रक्रिया पूर्ण होऊ द्या.");
  const previousText = pageObj.text;
  const index = state.activePageIndex;
  if (state.queue.some(q => q.retrying)) return;
  clearTimeout(state.idleTimer);
  item.controller = new AbortController();
  item.retrying = true;
  retryPageBtn.disabled = true;
  try {
    if (!item.docHandle) {
      item.docHandle = await window.PDFSlicer.openDocument(item.file, item.controller.signal);
    }
    const scale = selectedScale();
    const fresh = await processSinglePage(item, pageObj.pageNum, scale);
    if (fresh && !item.controller.signal.aborted) {
      if (fresh.error && !pageObj.error && pageObj.text.trim()) {
        return alert("नवीन मांडणी अपूर्ण आहे. जुने वाचन कायम ठेवले आहे.");
      }
      if (pageObj.text !== previousText) return alert("स्कॅनदरम्यान मजकूर बदलला. संपादने जतन केली आहेत.");
      if (previousText.trim() && pageObj.pageModel && !fresh.text.trim()) {
        return alert("नवीन मजकूर आढळला नाही. जुना मजकूर कायम ठेवला आहे.");
      }
      if (pageObj.pageModel && previousText !== fresh.text &&
          !confirm("नवीन स्कॅनचा मजकूर वेगळा आहे. जुना मजकूर बदलावा?")) return;
      item.figureBytes = (item.figureBytes || 0) - (pageObj.figureBytes || 0) + fresh.figureBytes;
      item.pages[index] = fresh;
      refreshStatus(item);
      renderQueue();
      updateInspector();
      globalStatus.textContent = fresh.error ? "पुनर्रचना अपूर्ण आहे." :
        `पेज ${pageObj.pageNum} पुन्हा स्कॅन झाले ✓`;
    }
  } catch (err) {
    if (!item.controller.signal.aborted) alert(`पुन्हा स्कॅन करताना त्रुटी: ${err.message}`);
  } finally {
    await window.PDFSlicer.closeDocument(item.docHandle);
    item.docHandle = null;
    await LocalOCREngine.release();
    item.controller = null;
    item.retrying = false;
    saveSession();
    retryPageBtn.disabled = false;
    if (state.queue.some(q => q.status === "queued")) processQueue();
  }
});

ocrTextEditor.addEventListener("input", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (item && item.pages[state.activePageIndex]) {
    const pageObj = item.pages[state.activePageIndex];
    auditDrawer.style.display = "none";
    pageObj.text = ocrTextEditor.value;
    refreshStatus(item);
    renderQueue();
    pageObj.userEdited = true;
    saveSession();
  }
});

document.getElementById("prevPageBtn").addEventListener("click", () => {
  if (state.activePageIndex > 0) {
    state.activePageIndex--;
    auditDrawer.style.display = "none";
    updateInspector();
  }
});

document.getElementById("nextPageBtn").addEventListener("click", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (item && state.activePageIndex < item.pages.length - 1) {
    state.activePageIndex++;
    auditDrawer.style.display = "none";
    updateInspector();
  }
});

document.getElementById("pauseResumeBtn").addEventListener("click", async (e) => {
  state.isPaused = !state.isPaused;
  e.target.textContent = state.isPaused ? "▶ Resume" : "⏸ Pause";

  if (state.isPaused) {
    globalStatus.textContent = "चालू पान पूर्ण झाल्यावर थांबेल…";
  } else {
    processQueue();
  }
});

document.getElementById("runAuditBtn").addEventListener("click", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || !item.pages[state.activePageIndex]) return;

  const pageObj = item.pages[state.activePageIndex];
  const { suggestions } = window.MarathiAudit.analyze(pageObj.text);
  for (const choice of pageObj.review?.choices || []) {
    // Never guess which repeated occurrence to change or replace existing edits.
    if (choice.page && pageObj.userEdited) continue;
    const original = choice.page ? pageObj.text : choice.original;
    const index = pageObj.text.indexOf(original);
    if (index < 0 || index !== pageObj.text.lastIndexOf(original)) continue;
    const end = index + original.length;
    if (!choice.page && ((index && !/\s/.test(pageObj.text[index - 1])) ||
        (end < pageObj.text.length && !/\s/.test(pageObj.text[end])))) continue;
    if (choice.page) suggestions.unshift({ ...choice, original, index });
    else suggestions.push({ ...choice, original, index });
  }
  state.currentSuggestions = suggestions;
  renderAuditSuggestions();
});

function renderAuditSuggestions() {
  auditList.textContent = "";
  auditDrawer.style.display = "block";

  if (state.currentSuggestions.length === 0) {
    const okMsg = document.createElement("p");
    okMsg.style.cssText = "font-size:0.8rem; color:var(--accent-teal);";
    okMsg.textContent = "सध्या लागू करता येणाऱ्या सूचना नाहीत. मूळ पानाशी तुलना करा.";
    auditList.appendChild(okMsg);
    return;
  }

  state.currentSuggestions.forEach((sug, idx) => {
    const row = document.createElement("div");
    row.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; background:rgba(255,255,255,0.05); border-radius:12px; margin-top:6px; font-size:0.82rem;";

    const info = document.createElement("span");
    info.style.whiteSpace = "pre-wrap";
    info.style.overflowWrap = "anywhere";
    info.textContent = `"${sug.original}" → "${sug.proposed}" (${sug.reason})`;

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex; gap:6px;";

    const acceptBtn = document.createElement("button");
    acceptBtn.type = "button";
    acceptBtn.className = "mini-btn";
    acceptBtn.style.borderColor = "var(--accent-teal)";
    acceptBtn.textContent = "स्वीकारा";
    acceptBtn.addEventListener("click", () => {
      const item = state.queue.find((q) => q.id === state.activeItemId);
      if (!item || !item.pages[state.activePageIndex]) return;
      const pageObj = item.pages[state.activePageIndex];
      if (sug.page) {
        if (!confirm("संपूर्ण पानाचे वाचन बदलून साधे परिच्छेद वापरायचे? मूळ OCR स्वतंत्र राहील.")) return;
        pageObj.pageModel.literal = true;
      }
      const updated = window.MarathiAudit.applySuggestion(pageObj.text, sug);
      pageObj.text = updated;
      pageObj.userEdited = true;
      ocrTextEditor.value = updated;
      saveSession();
      state.currentSuggestions = window.MarathiAudit.analyze(updated).suggestions;
      renderAuditSuggestions();
    });

    const rejectBtn = document.createElement("button");
    rejectBtn.type = "button";
    rejectBtn.className = "mini-btn";
    rejectBtn.textContent = "दुर्लक्ष करा";
    rejectBtn.addEventListener("click", () => {
      state.currentSuggestions.splice(idx, 1);
      renderAuditSuggestions();
    });

    actions.appendChild(acceptBtn);
    actions.appendChild(rejectBtn);
    row.appendChild(info);
    row.appendChild(actions);
    auditList.appendChild(row);
  });
}

// Download Per-Page Comparison & Accuracy Report (JSON)
document.getElementById("downloadReportBtn").addEventListener("click", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || item.pages.length === 0) {
    alert("अहवाल डाउनलोड करण्यासाठी किमान १ पेज OCR पूर्ण होऊ द्या.");
    return;
  }

  const reportPayload = {
    documentName: item.name,
    mode: "OPTION A - Fully Editable Native Word DOCX",
    shreeDevStatus: window.ShreeDevAdapter.getStatusSummary(),
    totalPagesProcessed: item.pages.length,
    pages: item.pages.map((p) => ({
      pageNum: p.pageNum,
      userEdited: Boolean(p.userEdited),
      error: Boolean(p.error),
      metrics: p.pageModel ? p.pageModel.report : null
    }))
  };

  const blob = new Blob([JSON.stringify(reportPayload, null, 2)], {
    type: "application/json;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${item.name.replace(/\.[^/.]+$/, "")}_Layout_Comparison_Report.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// Download Fully Editable Native Word .DOCX
document.getElementById("downloadDocxBtn").addEventListener("click", async () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!canExport(item)) {
    alert("सर्व पाने पूर्ण होणे आवश्यक आहे. त्रुटी असल्यास पुन्हा स्कॅन करा. न वाचलेला मजकूर तपासून भरा.");
    return;
  }

  const btn = document.getElementById("downloadDocxBtn");
  btn.disabled = true;
  let objectUrl = null;

  try {
    globalStatus.textContent = "Fully Editable .DOCX तयार होत आहे...";

    // Build structured page models (syncing any manual user edits cleanly)
    const structuredPages = item.pages.map((p) => {
      if (!p.userEdited) return p.pageModel;
      const base = p.pageModel;
      const elements = base.literal
        ? [...LayoutAnalyzer.literalParagraphs(p.text), ...base.elements.filter(e => e.type === "image")]
        : LayoutAnalyzer.syncUserEditsToElements(p.text, base.elements);
      return { ...base, elements };
    });

    const snapshot = item.pages.map(p => [p, p.text]);
    const blob = await window.DocxBuilder.buildDocxBlob(structuredPages);
    if (snapshot.some(([page, text], i) => item.pages[i] !== page || page.text !== text)) {
      throw new Error("निर्यातीदरम्यान मजकूर बदलला. पुन्हा डाउनलोड करा.");
    }
    if (!state.queue.includes(item) || !canExport(item)) return;

    const baseName = item.name.replace(/\.[^/.]+$/, "");
    objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = `${baseName}_Editable_Marathi_Unicode.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    globalStatus.textContent = `${baseName}_Editable_Marathi_Unicode.docx डाउनलोड झाली ✓`;
  } catch (err) {
    console.error("DOCX Export Error:", err);
    alert(`DOCX तयार करताना त्रुटी आली: ${err.message}`);
    globalStatus.textContent = "DOCX एक्सपोर्ट अयशस्वी";
  } finally {
    btn.disabled = false;
    if (objectUrl) {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    }
  }
});
