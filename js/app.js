/**
 * app.js (v3.0 - Option A: Fully Editable Word DOCX Studio | Online-Only GitHub Pages)
 * - Unregisters any stale Service Workers / offline caches
 * - Processes every PDF page as a temporary visual image -> Structured Editable Word Elements
 * - Displays per-page Layout Fidelity & Comparison Report
 * - Syncs manual edits directly into Editable Paragraphs, Headings, and Tables for DOCX export
 * - XSS-safe DOM rendering (textContent only)
 */

const STORAGE_KEY = "vision_adx_ocr_option_a_v3";

const state = {
  queue: [],
  activeItemId: null,
  activePageIndex: 0,
  isProcessing: false,
  isPaused: false,
  abortRequested: false,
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
    regs.forEach((reg) => reg.unregister());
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
          status: "restored",
          totalPages: s.totalPages || s.pages.length,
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
  } catch (_) {}
}

function saveSession() {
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
          pages: item.pages.map((p) => ({
            pageNum: p.pageNum,
            previewUrl: "",
            text: p.text,
            confidence: p.confidence,
            error: p.error || false,
            userEdited: p.userEdited || false,
            pageModel: p.pageModel
              ? {
                  pageWidthTwips: p.pageModel.pageWidthTwips,
                  pageHeightTwips: p.pageModel.pageHeightTwips,
                  margins: p.pageModel.margins,
                  report: p.pageModel.report,
                  elements: (p.pageModel.elements || []).filter((e) => e.type !== "image")
                }
              : null
          }))
        }))
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch (_) {}
}

dpiSelect.addEventListener("change", () => {
  const val = parseFloat(dpiSelect.value);
  dpiLabel.textContent = `${Math.round(val * 100)} DPI`;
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

async function processSinglePage(item, pageNum, scale) {
  globalStatus.textContent = `${item.name} • पेज ${pageNum}/${item.totalPages} इमेज रेंडर होत आहे...`;

  const rendered = await window.PDFSlicer.renderPageToImage(item.docHandle, pageNum, {
    scale,
    binarize: binarizeToggle.checked
  });

  if (state.abortRequested || state.isPaused) return null;

  let ocrRes = { text: "", confidence: 100, blocks: [], paragraphs: [], lines: [], words: [] };
  let extractedFigures = [];

  if (!rendered.isBlank) {
    ocrRes = await window.LocalOCREngine.recognizePage(rendered.ocrDataUrl, (msg) => {
      if (!state.isPaused && !state.abortRequested) {
        globalStatus.textContent = `${item.name} • पेज ${pageNum}/${item.totalPages} (${msg})`;
      }
    });

    if (extractFiguresToggle.checked && !state.abortRequested && !state.isPaused) {
      const textBoxes = (ocrRes.lines || []).map((l) => l.bbox).filter(Boolean);
      extractedFigures = await window.PDFSlicer.extractNonTextFigures(
        rendered.previewDataUrl,
        rendered.widthPx,
        rendered.heightPx,
        textBoxes
      );
    }
  }

  const pageModel = window.LayoutAnalyzer.analyzePage(ocrRes, rendered, extractedFigures);

  return {
    pageNum,
    previewUrl: rendered.previewDataUrl,
    text: pageModel.plainText,
    confidence: pageModel.report.avgConfidence,
    pageModel,
    userEdited: false,
    error: false
  };
}

async function processQueue() {
  if (state.isProcessing || state.isPaused) return;
  const nextItem = state.queue.find((q) => q.status === "queued" || q.status === "processing");
  if (!nextItem) {
    globalStatus.textContent = "सर्व फाईल्स पूर्ण झाल्या ✓";
    return;
  }

  state.isProcessing = true;
  state.abortRequested = false;
  nextItem.status = "processing";
  renderQueue();

  try {
    if (!nextItem.docHandle) {
      globalStatus.textContent = `${nextItem.name} उघडत आहे...`;
      nextItem.docHandle = await window.PDFSlicer.openDocument(nextItem.file);
      nextItem.totalPages = nextItem.docHandle.numPages;
    }

    const scale = parseFloat(dpiSelect.value) || 2.6;

    for (let p = nextItem.donePages + 1; p <= nextItem.totalPages; p++) {
      if (state.isPaused || state.abortRequested) {
        state.isProcessing = false;
        globalStatus.textContent = "प्रोसेसिंग थांबवले (Paused)";
        renderQueue();
        return;
      }

      try {
        const pageResult = await processSinglePage(nextItem, p, scale);
        if (!pageResult) {
          state.isProcessing = false;
          renderQueue();
          return;
        }
        nextItem.pages.push(pageResult);
      } catch (pageErr) {
        console.error(`Page ${p} error:`, pageErr);
        nextItem.pages.push({
          pageNum: p,
          previewUrl: "",
          text: `[पेज ${p} वाचताना त्रुटी: ${pageErr.message}]`,
          confidence: 0,
          pageModel: null,
          userEdited: false,
          error: true
        });
      }

      nextItem.donePages = p;
      saveSession();
      renderQueue();

      if (state.activeItemId === nextItem.id && (state.activePageIndex === p - 1 || p === 1)) {
        if (p === 1) state.activePageIndex = 0;
        updateInspector();
      }
    }

    nextItem.status = "done";
    await window.PDFSlicer.closeDocument(nextItem.docHandle);
    nextItem.docHandle = null;
  } catch (err) {
    console.error(err);
    nextItem.status = "error";
    nextItem.errorMsg = err.message;
    globalStatus.textContent = `त्रुटी: ${err.message}`;
  }

  state.isProcessing = false;
  saveSession();
  renderQueue();
  processQueue();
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
    queueList.appendChild(card);
  });
}

async function removeQueueItem(id) {
  const idx = state.queue.findIndex((q) => q.id === id);
  if (idx === -1) return;
  const item = state.queue[idx];

  if (item.status === "processing") {
    state.abortRequested = true;
    await window.LocalOCREngine.terminate();
    state.isProcessing = false;
  }

  await window.PDFSlicer.closeDocument(item.docHandle);
  state.queue.splice(idx, 1);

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
    `अचूकता अंदाज: ~${r.avgConfidence}%`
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

function updateInspector() {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item) {
    activeFileName.textContent = "Live Page Inspector";
    pageIndicator.textContent = "पेज 0 / 0";
    pageStats.textContent = "प्रत्येक पान इमेजवरून Editable Word Elements मध्ये रूपांतरित होते.";
    pagePreviewImg.removeAttribute("src");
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
    ocrTextEditor.value = "";
    retryPageBtn.style.display = "none";
    layoutReportBar.style.display = "none";
    return;
  }

  if (state.activePageIndex >= total) state.activePageIndex = total - 1;
  if (state.activePageIndex < 0) state.activePageIndex = 0;

  const pageObj = item.pages[state.activePageIndex];
  pageIndicator.textContent = `पेज ${pageObj.pageNum} / ${item.totalPages}`;
  pageStats.textContent = pageObj.error
    ? "या पेजवर त्रुटी आली होती — पुन्हा प्रयत्न करा"
    : `Editable Elements तयार • # Heading1, ## Heading2, | Table | फॉरमॅटमध्ये थेट संपादन करता येते`;

  if (pageObj.previewUrl) {
    pagePreviewImg.src = pageObj.previewUrl;
  } else {
    pagePreviewImg.removeAttribute("src");
  }

  ocrTextEditor.value = pageObj.text;
  retryPageBtn.style.display = item.file ? "inline-block" : "none";
  renderLayoutReport(pageObj);
}

retryPageBtn.addEventListener("click", async () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || !item.file || !item.pages[state.activePageIndex]) return;

  const pageObj = item.pages[state.activePageIndex];
  retryPageBtn.disabled = true;
  try {
    if (!item.docHandle) {
      item.docHandle = await window.PDFSlicer.openDocument(item.file);
    }
    const scale = parseFloat(dpiSelect.value) || 2.6;
    const fresh = await processSinglePage(item, pageObj.pageNum, scale);
    if (fresh) {
      item.pages[state.activePageIndex] = fresh;
      saveSession();
      updateInspector();
      globalStatus.textContent = `पेज ${pageObj.pageNum} पुन्हा स्कॅन झाले ✓`;
    }
  } catch (err) {
    alert(`पुन्हा स्कॅन करताना त्रुटी: ${err.message}`);
  } finally {
    retryPageBtn.disabled = false;
  }
});

ocrTextEditor.addEventListener("input", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (item && item.pages[state.activePageIndex]) {
    const pageObj = item.pages[state.activePageIndex];
    pageObj.text = ocrTextEditor.value;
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
    state.abortRequested = true;
    globalStatus.textContent = "प्रोसेसिंग तात्काळ थांबवले (Paused)";
    await window.LocalOCREngine.terminate();
    state.isProcessing = false;
  } else {
    state.abortRequested = false;
    processQueue();
  }
});

document.getElementById("runAuditBtn").addEventListener("click", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || !item.pages[state.activePageIndex]) return;

  const pageObj = item.pages[state.activePageIndex];
  const { normalizedText, suggestions } = window.MarathiAudit.analyze(pageObj.text);

  if (normalizedText !== pageObj.text) {
    pageObj.text = normalizedText;
    pageObj.userEdited = true;
    ocrTextEditor.value = normalizedText;
    saveSession();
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
    okMsg.textContent = "या पानावर कोणतीही संशयास्पद देवनागरी त्रुटी आढळली नाही ✓";
    auditList.appendChild(okMsg);
    return;
  }

  state.currentSuggestions.forEach((sug, idx) => {
    const row = document.createElement("div");
    row.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; background:rgba(255,255,255,0.05); border-radius:12px; margin-top:6px; font-size:0.82rem;";

    const info = document.createElement("span");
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
      const updated = window.MarathiAudit.applySuggestion(pageObj.text, sug);
      pageObj.text = updated;
      pageObj.userEdited = true;
      ocrTextEditor.value = updated;
      saveSession();
      state.currentSuggestions.splice(idx, 1);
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
  if (!item || item.pages.length === 0) {
    alert("डाउनलोड करण्यासाठी किमान १ पेज OCR पूर्ण होऊ द्या.");
    return;
  }

  const btn = document.getElementById("downloadDocxBtn");
  btn.disabled = true;
  let objectUrl = null;

  try {
    globalStatus.textContent = "Fully Editable .DOCX तयार होत आहे...";

    // Build structured page models (syncing any manual user edits cleanly)
    const structuredPages = item.pages.map((p) => {
      if (p.pageModel && !p.userEdited) {
        return p.pageModel;
      }
      const baseModel = p.pageModel || {
        pageWidthTwips: 11906,
        pageHeightTwips: 16838,
        margins: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
        elements: []
      };
      return {
        ...baseModel,
        elements: window.LayoutAnalyzer.syncUserEditsToElements(p.text, baseModel.elements)
      };
    });

    const blob = await window.DocxBuilder.buildDocxBlob(structuredPages);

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

restoreSavedSession();
