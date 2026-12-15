/**
 * app.js
 * Pure Client-Side Orchestrator for VISION ADX • Marathi OCR Studio (GitHub Pages Ready)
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
const binarizeToggle = document.getElementById("binarizeToggle");
const dpiSelect = document.getElementById("dpiSelect");
const dpiLabel = document.getElementById("dpiLabel");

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
    if (state.queue.length >= 5) {
      alert("एका वेळी कमाल ५ फाईल्स रांगेत ठेवता येतात.");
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

  try {
    if (!nextItem.docHandle) {
      globalStatus.textContent = `${nextItem.name} उघडत आहे...`;
      nextItem.docHandle = await window.PDFSlicer.openDocument(nextItem.file);
      nextItem.totalPages = nextItem.docHandle.numPages;
    }

    const scale = parseFloat(dpiSelect.value) || 2.6;

    for (let p = nextItem.donePages + 1; p <= nextItem.totalPages; p++) {
      if (state.isPaused) {
        state.isProcessing = false;
        globalStatus.textContent = "प्रोसेसिंग थांबवले (Paused)";
        return;
      }

      globalStatus.textContent = `${nextItem.name} • पेज ${p}/${nextItem.totalPages} इमेज रेंडर होत आहे...`;

      const rendered = await window.PDFSlicer.renderPageToImage(nextItem.docHandle, p, {
        scale,
        binarize: binarizeToggle.checked
      });

      let pageText = "";
      let confidence = 100;

      if (!rendered.isBlank) {
        const res = await window.LocalOCREngine.recognizePage(rendered.ocrDataUrl, (msg) => {
          globalStatus.textContent = `${nextItem.name} • पेज ${p}/${nextItem.totalPages} (${msg})`;
        });
        pageText = res.text;
        confidence = res.confidence;
      }

      const cleanedText = window.MarathiAudit.clean(pageText);

      nextItem.pages.push({
        pageNum: p,
        previewUrl: rendered.previewDataUrl,
        text: cleanedText,
        confidence
      });

      nextItem.donePages = p;
      renderQueue();

      if (state.activeItemId === nextItem.id && state.activePageIndex === p - 1) {
        updateInspector();
      } else if (state.activeItemId === nextItem.id && p === 1) {
        state.activePageIndex = 0;
        updateInspector();
      }
    }

    nextItem.status = "done";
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
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:210px;">${item.name}</span>
          <span style="color:var(--accent-teal); font-size:0.78rem;">${statusText}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="queue-meta">
          <span>${(item.file.size / (1024 * 1024)).toFixed(2)} MB</span>
          <span>Client-Side OCR</span>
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

function updateInspector() {
  const item = state.queue.find((q) => q.id === state.activeItemId);
  if (!item) return;

  activeFileName.textContent = item.name;
  const total = item.pages.length;

  if (total === 0) {
    pageIndicator.textContent = "पेज 0 / 0";
    ocrTextEditor.value = "";
    return;
  }

  if (state.activePageIndex >= total) state.activePageIndex = total - 1;
  if (state.activePageIndex < 0) state.activePageIndex = 0;

  const pageObj = item.pages[state.activePageIndex];
  pageIndicator.textContent = `पेज ${pageObj.pageNum} / ${item.totalPages}`;
  pageStats.textContent = `अचूकता अंदाज: ~${pageObj.confidence}% • संपादन केल्यास आपोआप सेव्ह होते`;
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
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${baseName}_Marathi_Unicode_OCR.docx`;
  a.click();
  URL.revokeObjectURL(a.href);
  globalStatus.textContent = `${baseName}_Marathi_Unicode_OCR.docx डाउनलोड झाली ✓`;
});
