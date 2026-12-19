// OCR panel (Phase 3): language/mode/PSM controls, page-by-page local
// OCR with progress + cancel + retry, editable text, confidence,
// low-confidence highlighting, copy and .txt download. DOCX is Phase 6.
// Results live in memory only — never in web storage.
import { TesseractOcrEngine, grayToCanvas, validateLanguages } from '../ocr/engine.js';
import { LOW_CONFIDENCE } from '../ocr/result.js';
import { buildPageStructure, buildDocumentStructure } from '../layout/layout.js';

const $ = (id) => document.getElementById(id);

export function initOcrPanel({ viewer }) {
  const els = {
    runPage: $('ocr-btn'), runAll: $('ocr-all-btn'), cancel: $('ocr-cancel-btn'),
    retry: $('ocr-retry-btn'), copy: $('ocr-copy-btn'), download: $('ocr-download-btn'),
    structureDownload: $('structure-download-btn'), outline: $('structure-outline'),
    text: $('ocr-text'), meta: $('ocr-meta'), highlight: $('ocr-highlight'),
    empty: $('ocr-empty'), mode: $('ocr-mode'), psm: $('ocr-psm'),
    progressWrap: $('progress-wrap'), progress: $('progress'),
    progressLabel: $('progress-label'), status: $('status'), error: $('error'),
    langBoxes: [...document.querySelectorAll('input[name="ocr-lang"]')],
  };
  const results = new Map();   // page -> result
  const edits = new Map();     // page -> user-edited text
  const pageErrors = new Map();
  const structures = new Map(); // page -> structured layout (Phase 5)
  let running = false;
  let cancelRequested = false;
  let shownPage = 1;
  let engineProgress = null;

  const engine = new TesseractOcrEngine({
    onProgress: (m) => {
      engineProgress = m;
      if (running) updateProgress();
    },
  });

  function selectedLanguages() {
    return els.langBoxes.filter((b) => b.checked && !b.disabled).map((b) => b.value);
  }
  function setError(msg) {
    els.error.hidden = !msg;
    els.error.textContent = msg || '';
  }
  let progressBase = 0;
  let progressTotal = 1;
  let progressPage = 0;
  function updateProgress() {
    const within = engineProgress?.status === 'recognizing text'
      && typeof engineProgress.progress === 'number' ? engineProgress.progress : 0;
    const pct = Math.min(100, ((progressBase + within) / progressTotal) * 100);
    els.progressWrap.hidden = false;
    els.progress.value = pct;
    els.progressLabel.textContent =
      `OCR पान ${progressPage} (${progressBase + 1}/${progressTotal})`
      + (engineProgress ? ` · ${engineProgress.status}` : '');
  }
  function syncButtons() {
    const hasDoc = viewer.state.hasDocument;
    els.runPage.disabled = !hasDoc || running;
    els.runAll.disabled = !hasDoc || running;
    els.retry.disabled = !hasDoc || running || !pageErrors.has(shownPage);
    els.cancel.disabled = !running;
    els.copy.disabled = !els.text.value;
    els.download.disabled = results.size === 0 && !els.text.value;
    els.structureDownload.disabled = structures.size === 0;
  }

  function showPage(page) {
    shownPage = page;
    const result = results.get(page);
    const err = pageErrors.get(page);
    if (!result) {
      els.text.value = edits.get(page) || '';
      els.meta.textContent = err
        ? `पान ${page}: OCR अयशस्वी — ${err} पुन्हा प्रयत्न करा.`
        : `पान ${page}: अजून OCR केलेले नाही.`;
      els.highlight.replaceChildren();
      renderOutline(page);
      els.empty.hidden = Boolean(err);
    } else {
      els.empty.hidden = true;
      els.text.value = edits.has(page) ? edits.get(page) : result.text;
      const conf = result.confidence === null
        ? 'उपलब्ध नाही (रिकामे पान)' : `${result.confidence.toFixed(1)}%`;
      const issues = result.unicode.issues.length;
      els.meta.textContent =
        `पान ${page} · आत्मविश्वास: ${conf} · शब्द: ${result.words.length}`
        + ` · कमी आत्मविश्वास (<${LOW_CONFIDENCE}%): ${result.lowConfidenceWords.length}`
        + ` · पद्धत: ${result.mode || '—'} · PSM ${result.psm || '—'}`
        + (result.skewDeg ? ` · तिरकसपणा ${result.skewDeg}° दुरुस्त` : '')
        + (result.replacements?.length
          ? ` · दुसरी तपासणी: ${result.replacements.length} शब्द बदलले (${result.replacements.map((r) => r.from + '→' + r.to).join(', ')})`
          : '')
        + ` · ${(result.ms / 1000).toFixed(1)}s`
        + (issues ? ` · Unicode तपासणी: ${issues} समस्या (मजकूर बदललेला नाही)` : ' · Unicode ठीक');
      renderHighlight(result);
      renderOutline(page);
    }
    syncButtons();
  }

  function renderHighlight(result) {
    els.highlight.replaceChildren();
    if (!result.words.length) {
      if (result.text.trim()) {
        const note = document.createElement('p');
        note.className = 'ocr-note';
        note.textContent = 'शब्द-चौकटी (bounding boxes) उपलब्ध नाहीत; मजकूर तसाच ठेवला आहे.';
        els.highlight.appendChild(note);
      }
      return;
    }
    const title = document.createElement('p');
    title.className = 'ocr-note';
    title.textContent = 'कमी आत्मविश्वासाचे शब्द ठळक:';
    els.highlight.appendChild(title);
    const p = document.createElement('p');
    p.className = 'ocr-words';
    for (const word of result.words) {
      const span = document.createElement('span');
      span.textContent = word.text;
      if (word.confidence !== null && word.confidence < LOW_CONFIDENCE) {
        span.className = 'low-conf';
      }
      span.title = word.confidence === null ? '' : `${word.confidence.toFixed(0)}%`;
      p.append(span, document.createTextNode(' '));
    }
    els.highlight.appendChild(p);
  }

  const TYPE_LABEL = {
    heading: 'शीर्षक', paragraph: 'परिच्छेद', list: 'यादी', quotation: 'उद्धरण',
    footnote: 'तळटीप', header: 'मथळा', footer: 'तळमथळा',
    'page-number': 'पान क्रमांक', table: 'तक्ता', illustration: 'चित्र',
    unassigned: 'अवर्गीकृत',
  };
  function renderOutline(page) {
    const s = structures.get(page);
    els.outline.replaceChildren();
    if (!s) {
      const p = document.createElement('p');
      p.className = 'ocr-note';
      p.textContent = 'OCR नंतर रचना इथे दिसेल.';
      els.outline.appendChild(p);
      return;
    }
    const meta = document.createElement('p');
    meta.className = 'ocr-note';
    meta.textContent = `स्तंभ: ${s.columns} · गट: ${s.blocks.length}`
      + ` · शब्द पूर्णता: ${s.completeness.assignedWords}/${s.completeness.totalWords}`
      + (s.completeness.ok ? ' ✓' : ' ⚠');
    els.outline.appendChild(meta);
    const ol = document.createElement('ol');
    ol.className = 'structure-list';
    for (const b of s.blocks) {
      const li = document.createElement('li');
      const badge = document.createElement('span');
      badge.className = 'block-badge';
      badge.textContent = (TYPE_LABEL[b.type] || b.type)
        + (b.type === 'heading' && b.level ? ` H${b.level}` : '')
        + (b.type === 'table' ? ` ${b.rows}×${b.cols}` : '');
      const txt = document.createElement('span');
      txt.textContent = (b.text || '').replace(/\n/g, ' ').slice(0, 90);
      li.append(badge, txt);
      ol.appendChild(li);
    }
    els.outline.appendChild(ol);
  }

  async function runPages(pages) {
    if (running || !viewer.state.hasDocument) return;
    setError('');
    let languages;
    try {
      languages = validateLanguages(selectedLanguages());
    } catch (err) {
      setError(err.message);
      return;
    }
    running = true;
    cancelRequested = false;
    progressTotal = pages.length;
    syncButtons();
    const generation = viewer.state.generation;
    try {
      await engine.init(languages);
      for (let i = 0; i < pages.length; i++) {
        if (cancelRequested || !viewer.state.isCurrent(generation)) break;
        const page = pages[i];
        progressBase = i;
        progressPage = page;
        engineProgress = null;
        updateProgress();
        try {
          const rendered = await viewer.renderPageGray(page);
          const result = await engine.recognizeGray({
            ...rendered, page,
            mode: els.mode.value, psm: els.psm.value,
            canvasFactory: grayToCanvas,
          });
          results.set(page, result);
          try {
            // Grid mode bboxes live in expanded-grid coordinates, so
            // image-space ruling/region analysis would misalign there.
            structures.set(page, buildPageStructure(result,
              result.mode === 'grid' ? {} : rendered));
          } catch { structures.delete(page); }
          edits.delete(page);
          pageErrors.delete(page);
          if (page === viewer.state.page) showPage(page);
        } catch (err) {
          if (err.code === 'OCR_CANCELLED' || cancelRequested) break;
          pageErrors.set(page, err.message);
          if (page === viewer.state.page) showPage(page);
        }
      }
      els.status.textContent = cancelRequested
        ? 'OCR रद्द केला. पूर्ण झालेली पाने ठेवली आहेत.'
        : `OCR पूर्ण: ${results.size} पाने तयार`
          + (pageErrors.size ? `, ${pageErrors.size} पाने अयशस्वी (पुन्हा प्रयत्न शक्य).` : '.');
    } catch (err) {
      if (!cancelRequested) setError(err.message || String(err));
      else els.status.textContent = 'OCR रद्द केला.';
    } finally {
      running = false;
      els.progressWrap.hidden = true;
      showPage(viewer.state.page || shownPage);
      syncButtons();
    }
  }

  els.runPage.addEventListener('click', () => runPages([viewer.state.page]));
  els.runAll.addEventListener('click', () =>
    runPages(Array.from({ length: viewer.state.pageCount }, (_, i) => i + 1)));
  els.retry.addEventListener('click', () => runPages([shownPage]));
  els.cancel.addEventListener('click', async () => {
    cancelRequested = true;
    await engine.cancel();
  });
  els.text.addEventListener('input', () => {
    edits.set(shownPage, els.text.value);
    syncButtons();
  });
  els.copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(els.text.value);
      els.status.textContent = 'मजकूर copy केला.';
    } catch {
      els.text.select();
      els.status.textContent = 'मजकूर निवडला आहे — copy करा.';
    }
  });
  els.download.addEventListener('click', () => {
    const pages = [...results.keys()].sort((a, b) => a - b);
    const body = pages.length
      ? pages.map((p) => `--- पान ${p} ---\n${edits.get(p) ?? results.get(p).text}`).join('\n\n')
      : els.text.value;
    const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(viewer.state.name || 'ocr').replace(/\.[^.]+$/, '')}-ocr.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  els.structureDownload.addEventListener('click', () => {
    const pages = [...structures.keys()].sort((a, b) => a - b)
      .map((p) => structures.get(p));
    const doc = buildDocumentStructure(pages);
    const url = URL.createObjectURL(new Blob(
      [JSON.stringify(doc, null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(viewer.state.name || 'ocr').replace(/\.[^.]+$/, '')}-structure.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return {
    documentChanged(state) {
      results.clear();
      structures.clear();
      edits.clear();
      pageErrors.clear();
      if (!state.hasDocument) {
        engine.cancel().catch(() => {});
        els.text.value = '';
        els.meta.textContent = '';
        els.highlight.replaceChildren();
        els.empty.hidden = false;
      }
      shownPage = state.page || 1;
      showPage(shownPage);
    },
    pageChanged(page) {
      if (page !== shownPage) showPage(page);
    },
    // Exposed for headless smoke tests / diagnostics.
    _results: results,
    _structures: structures,
    _engine: engine,
  };
}
