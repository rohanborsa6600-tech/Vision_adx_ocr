/**
 * app.js
 * Superfast Parallel Client-Side Orchestrator for VISION ADX • Marathi OCR Studio
 */

const state = {
  queue: [],
  activeItemId: null,
  activePageIndex: 0,
  isProcessing: false,
  isPaused: false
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
const dpiSelect = document.getElementById("dpiSelect");
const dpiLabel = document.getElementById("dpiLabel");
const langSelect = document.getElementById("langSelect");
const preprocessSelect = document.getElementById("preprocessSelect");
const fastPathToggle = document.getElementById("fastPathToggle");
const auditBadge = document.getElementById("auditBadge");

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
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
    if (state.queue.length >= 10) {
      alert("एका वेळी कमाल १० फाईल्स रांगेत ठेवता येतात.");
      break;
    }
    const id = "job_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    const item = {
      id,
      file,
      name: file.name,
      status: "queued",
      totalPages: 0,
      donePages: 0,
      pages: [],
      speedText: ""
    };
    state.queue.push(item);
    if (!state.activeItemId) {
      state.activeItemId = id;
    }
  }
  renderQueue();
  processQueue();
}

async function processQueue() {
  if (state.isProcessing || state.isPaused) return;
  const nextItem = state.queue.find((q) => q.status === "queued" || q.status === "processing");
  if (!nextItem) {
    globalStatus.textContent = "सर्व फाईल्स पूर्ण झाल्या ✓";
    return;
  }

  state.isProcessing = true;
  nextItem.status = "processing";
  renderQueue();

  const jobStartTime = performance.now();

  try {
    if (!nextItem.docHandle) {
      globalStatus.textContent = `${nextItem.name} उघडत आहे...`;
      nextItem.docHandle = await window.PDFSlicer.openDocument(nextItem.file);
      nextItem.totalPages = nextItem.docHandle.numPages;
      renderQueue();
    }

    const scale = parseFloat(dpiSelect.value) || 2.6;
    const lang = langSelect.value || "mar+eng";
    const preprocessMode = preprocessSelect.value || "otsu";
    const useFastPath = fastPathToggle.checked;
    const batchSize = window.LocalOCREngine.poolSize || 2;

    let currentPage = nextItem.donePages + 1;

    while (currentPage <= nextItem.totalPages) {
      if (state.isPaused) {
        state.isProcessing = false;
        globalStatus.textContent = "प्रोसेसिंग थांबवले (Paused)";
        return;
      }

      const batchEnd = Math.min(nextItem.totalPages, currentPage + batchSize - 1);
      const batchPages = [];
      for (let p = currentPage; p <= batchEnd; p++) {
        batchPages.push(p);
      }

      globalStatus.textContent = `${nextItem.name} • पेज ${currentPage}–${batchEnd}/${nextItem.totalPages} (${batchSize}x पॅरलल)...`;

      // Step 1: Prepare batch (Fast Unicode check + Render/Binarize)
      const prepared = [];
      let needsOCR = false;

      for (const p of batchPages) {
        if (state.isPaused) break;

        let unicodeText = null;
        if (useFastPath && nextItem.docHandle.type === "pdf") {
          unicodeText = await window.PDFSlicer.tryExtractCleanUnicode(nextItem.docHandle.pdfDoc, p);
        }

        if (unicodeText !== null) {
          const rendered = await window.PDFSlicer.renderPageToImage(nextItem.docHandle, p, {
            scale,
            fastPreviewOnly: true
          });
          prepared.push({
            pageNum: p,
            previewUrl: rendered.previewUrl,
            unicodeText,
            isBlank: false,
            ocrBlob: null
          });
        } else {
          const rendered = await window.PDFSlicer.renderPageToImage(nextItem.docHandle, p, {
            scale,
            preprocessMode
          });
          if (!rendered.isBlank) needsOCR = true;
          prepared.push({
            pageNum: p,
            previewUrl: rendered.previewUrl,
            unicodeText: null,
            isBlank: rendered.isBlank,
            ocrBlob: rendered.ocrBlob
          });
        }
      }

      if (state.isPaused) {
        state.isProcessing = false;
        globalStatus.textContent = "प्रोसेसिंग थांबवले (Paused)";
        return;
      }

      // Step 2: Init worker pool once if any page in batch needs OCR
      if (needsOCR) {
        await window.LocalOCREngine.init(lang, (msg) => {
          globalStatus.textContent = msg;
        });
      }

      // Step 3: Run OCR across all workers in parallel
      const results = await Promise.all(
        prepared.map(async (entry) => {
          try {
            if (entry.unicodeText !== null) {
              return {
                pageNum: entry.pageNum,
                previewUrl: entry.previewUrl,
                text: window.MarathiAudit.clean(entry.unicodeText),
                confidence: 100,
                method: "Unicode Fast-Path"
              };
            }
            if (entry.isBlank || !entry.ocrBlob) {
              return {
                pageNum: entry.pageNum,
                previewUrl: entry.previewUrl,
                text: "",
                confidence: 100,
                method: "Blank Page"
              };
            }
            const res = await window.LocalOCREngine.recognizePage(entry.ocrBlob, lang);
            entry.ocrBlob = null; // Free Blob immediately
            return {
              pageNum: entry.pageNum,
              previewUrl: entry.previewUrl,
              text: window.MarathiAudit.clean(res.text),
              confidence: res.confidence,
              method: `Visual OCR (${batchSize}x)`
            };
          } catch (pageErr) {
            console.error(`Page ${entry.pageNum} error:`, pageErr);
            return {
              pageNum: entry.pageNum,
              previewUrl: entry.previewUrl,
              text: `[पेज ${entry.pageNum} त्रुटी: ${pageErr.message}]`,
              confidence: 0,
              method: "Error"
            };
          }
        })
      );

      results.sort((a, b) => a.pageNum - b.pageNum);
      for (const r of results) {
        nextItem.pages.push(r);
      }

      nextItem.donePages = batchEnd;
      const elapsedSec = Math.max(0.1, (performance.now() - jobStartTime) / 1000);
      const rate = (nextItem.donePages / elapsedSec).toFixed(1);
      nextItem.speedText = `${rate} pg/s`;

      renderQueue();

      if (state.activeItemId === nextItem.id) {
        if (currentPage === 1 || state.activePageIndex >= nextItem.pages.length - results.length - 1) {
          if (currentPage === 1) state.activePageIndex = 0;
          updateInspector();
        }
      }

      currentPage = batchEnd + 1;
    }

    nextItem.status = "done";
    // Release PDF.js document handle memory after completion
    if (nextItem.docHandle && nextItem.docHandle.pdfDoc) {
      nextItem.docHandle.pdfDoc.destroy().catch(() => {});
      nextItem.docHandle = null;
    }
  } catch (err) {
    console.error(err);
    nextItem.status = "error";
    nextItem.errorMsg = err.message;
    globalStatus.textContent = `त्रुटी: ${err.message}`;
  }

  state.isProcessing = false;
  renderQueue();
  processQueue();
}

function renderQueue() {
  if (state.queue.length === 0) {
    queueList.innerHTML = `<p style="font-size:0.82rem; color:var(--text-secondary); text-align:center; padding:24px 0;">अद्याप कोणतीही फाईल निवडलेली नाही.</p>`;
    return;
  }

  queueList.innerHTML = state.queue
    .map((item) => {
      const pct = item.totalPages ? Math.round((item.donePages / item.totalPages) * 100) : 0;
      const selected = item.id === state.activeItemId ? "selected" : "";
      const statusText =
        item.status === "done"
          ? "पूर्ण ✓"
          : item.status === "error"
          ? "त्रुटी"
          : `${item.donePages}/${item.totalPages || "?"} पेजेस (${pct}%)`;

      return `
      <div class="queue-item ${selected}" onclick="selectQueueItem('${item.id}')">
        <div class="queue-header">
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:185px;">${item.name}</span>
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="color:var(--accent-teal); font-size:0.78rem;">${statusText}</span>
            <button class="remove-btn" title="काढा" onclick="removeQueueItem(event, '${item.id}')">×</button>
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="queue-meta">
          <span>${(item.file.size / (1024 * 1024)).toFixed(2)} MB</span>
          <span>${item.speedText ? item.speedText : `${window.LocalOCREngine.poolSize}x Parallel OCR`}</span>
        </div>
      </div>`;
    })
    .join("");
}

window.selectQueueItem = function (id) {
  state.activeItemId = id;
  state.activePageIndex = 0;
  renderQueue();
  updateInspector();
};

window.removeQueueItem = function (event, id) {
  event.stopPropagation();
  const idx = state.queue.findIndex((q) => q.id === id);
  if (idx === -1) return;
  const item = state.queue[idx];
  if (item.status === "processing") {
    alert("प्रोसेसिंग सुरू असलेली फाईल काढण्यासाठी आधी Pause करा.");
    return;
  }
  item.pages.forEach((p) => {
    if (p.previewUrl && p.previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(p.previewUrl);
    }
  });
  if (item.docHandle && item.docHandle.pdfDoc) {
    item.docHandle.pdfDoc.destroy().catch(() => {});
  }
  state.queue.splice(idx, 1);
  if (state.activeItemId === id) {
    state.activeItemId = state.queue[0] ? state.queue[0].id : null;
    state.activePageIndex = 0;
  }
  renderQueue();
  updateInspector();
};

function updateInspector() {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item) {
    activeFileName.textContent = "Live Page Inspector";
    pageIndicator.textContent = "पेज 0 / 0";
    pageStats.textContent = "प्रत्येक पेजची इमेज रेंडर करून थेट मराठी युनिकोड तयार होते.";
    pagePreviewImg.removeAttribute("src");
    ocrTextEditor.value = "";
    return;
  }

  activeFileName.textContent = item.name;
  const total = item.pages.length;

  if (total === 0) {
    pageIndicator.textContent = "पेज 0 / 0";
    ocrTextEditor.value = "";
    pagePreviewImg.removeAttribute("src");
    return;
  }

  if (state.activePageIndex >= total) state.activePageIndex = total - 1;
  if (state.activePageIndex < 0) state.activePageIndex = 0;

  const pageObj = item.pages[state.activePageIndex];
  pageIndicator.textContent = `पेज ${pageObj.pageNum} / ${item.totalPages}`;
  pageStats.textContent = `अचूकता: ~${pageObj.confidence}% • ${pageObj.method || "OCR"} • संपादन आपोआप सेव्ह होते`;
  auditBadge.textContent = pageObj.method || "Devanagari Audit Active";
  pagePreviewImg.src = pageObj.previewUrl;
  ocrTextEditor.value = pageObj.text;
}

ocrTextEditor.addEventListener("input", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (item && item.pages[state.activePageIndex]) {
    item.pages[state.activePageIndex].text = ocrTextEditor.value;
  }
});

document.getElementById("prevPageBtn").addEventListener("click", () => {
  if (state.activePageIndex > 0) {
    state.activePageIndex--;
    updateInspector();
  }
});

document.getElementById("nextPageBtn").addEventListener("click", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (item && state.activePageIndex < item.pages.length - 1) {
    state.activePageIndex++;
    updateInspector();
  }
});

document.getElementById("pauseResumeBtn").addEventListener("click", (e) => {
  state.isPaused = !state.isPaused;
  e.target.textContent = state.isPaused ? "▶ Resume" : "⏸ Pause";
  if (!state.isPaused) processQueue();
});

document.getElementById("runAuditBtn").addEventListener("click", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item) return;
  item.pages.forEach((p) => {
    p.text = window.MarathiAudit.clean(p.text);
  });
  updateInspector();
  globalStatus.textContent = "सर्व पेजेसवर देवनागरी ऑडिट पूर्ण ✓";
});

document.getElementById("copyTextBtn").addEventListener("click", async () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || item.pages.length === 0) return;
  const fullText = item.pages.map((p) => p.text).join("\n\n---\n\n");
  try {
    await navigator.clipboard.writeText(fullText);
    globalStatus.textContent = "सर्व पेजेसचा मजकूर कॉपी झाला ✓";
  } catch {
    ocrTextEditor.select();
    document.execCommand("copy");
    globalStatus.textContent = "सध्याच्या पेजचा मजकूर कॉपी झाला ✓";
  }
});

document.getElementById("downloadTxtBtn").addEventListener("click", () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || item.pages.length === 0) {
    alert("डाउनलोड करण्यासाठी किमान १ पेज OCR पूर्ण होऊ द्या.");
    return;
  }
  const fullText = item.pages.map((p) => p.text).join("\n\n");
  const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
  const baseName = item.name.replace(/\.[^/.]+$/, "");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}_Marathi_Unicode_OCR.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  globalStatus.textContent = `${baseName}_Marathi_Unicode_OCR.txt डाउनलोड झाली ✓`;
});

document.getElementById("downloadDocxBtn").addEventListener("click", async () => {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item || item.pages.length === 0) {
    alert("डाउनलोड करण्यासाठी किमान १ पेज OCR पूर्ण होऊ द्या.");
    return;
  }

  globalStatus.textContent = ".DOCX फाईल तयार होत आहे...";
  const pageTexts = item.pages.map((p) => p.text);
  const blob = await window.DocxBuilder.buildDocxBlob(pageTexts);

  const baseName = item.name.replace(/\.[^/.]+$/, "");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}_Marathi_Unicode_OCR.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  globalStatus.textContent = `${baseName}_Marathi_Unicode_OCR.docx डाउनलोड झाली ✓`;
});
