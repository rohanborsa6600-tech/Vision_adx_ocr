// Phase 6 DOCX (OOXML) generator — vanilla ES, zero dependencies.
// Input: vision-adx-ocr/structure@1 document (Phase 5) plus optional
// authoritative user-edited page text. Output: OOXML parts (Map) and,
// with an injected JSZip constructor (self-hosted vendor/zip), a .docx
// Blob/Uint8Array. Everything is local; no network, no CDN.
//
// Authoritative-text rule (zero silent loss):
//  - No edit for a page  -> structure blocks are authoritative.
//  - Edit equals OCR text (NFC/whitespace-normalised) -> structure used.
//  - Edit maps onto structure (same paragraph count, or same line
//    count with token similarity >= 0.5) -> edited text placed into
//    the existing block types; user text wins verbatim.
//  - Otherwise -> fallback: the complete edited text is exported as
//    plain paragraphs (blank line = new paragraph, single newline =
//    line break). Structure formatting for that page is dropped,
//    never the text. Illustration regions still export as image or
//    explicit placeholder. The chosen route is reported per page.
//
// Bold/italic/underline: Tesseract does not reliably report character
// styles, so none are invented. They are emitted only when a block /
// item / cell carries explicit runs:[{text,bold,italic,underline}]
// (e.g. a future engine that really detects them). Heading weight
// comes from the heading styles themselves.

export const DOCX_MODES = Object.freeze(['original', 'clean', 'publication']);

const MODE_STYLE = {
  original: {
    bodyFont: 'Georgia', csFont: 'Noto Serif Devanagari', size: 24,
    line: 300, after: 80, firstLine: 0, justify: false, toc: false,
    headingFont: 'Noto Serif Devanagari', headingColor: '000000',
    margins: 1134, tableShade: null,
  },
  clean: {
    bodyFont: 'Calibri', csFont: 'Noto Sans Devanagari', size: 24,
    line: 330, after: 140, firstLine: 0, justify: false, toc: false,
    headingFont: 'Noto Sans Devanagari', headingColor: '1F3864',
    margins: 1440, tableShade: 'D9E2F3',
  },
  publication: {
    bodyFont: 'Georgia', csFont: 'Noto Serif Devanagari', size: 25,
    line: 360, after: 120, firstLine: 360, justify: true, toc: true,
    headingFont: 'Noto Serif Devanagari', headingColor: '000000',
    margins: 1701, tableShade: 'EDEDED',
  },
};

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  // XML 1.0 cannot carry most C0 controls or lone surrogates; OCR text
  // should not have them. Dropping them keeps the package openable and
  // validation pass 1 flags the altered token (missing + extra).
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

export const nfc = (s) => String(s ?? '').normalize('NFC');
export const normWs = (s) => nfc(s).replace(/\s+/gu, ' ').trim();
export const tokens = (s) => normWs(s) ? normWs(s).split(' ') : [];

const LANGS = { mar: 'mr-IN', hin: 'hi-IN', san: 'sa-IN', eng: 'en-US' };

// Split text into Devanagari / Latin runs so each run carries correct
// complex-script font + language. Text itself is never altered.
export function scriptRuns(text) {
  const runs = [];
  let cur = null;
  for (const ch of String(text ?? '')) {
    const dev = /[\u0900-\u097F\uA8E0-\uA8FF]/u.test(ch);
    const kind = dev ? 'dev' : (/[A-Za-z0-9]/u.test(ch) ? 'lat' : null);
    if (kind && cur && cur.kind !== kind) { runs.push(cur); cur = null; }
    if (!cur) cur = { kind: kind || 'dev', text: '' };
    if (kind) cur.kind = kind;
    cur.text += ch;
  }
  if (cur && cur.text) runs.push(cur);
  return runs;
}

const clampSize = (v, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(400, Math.max(2, n)) : fallback;
};

function runXml(text, opts, fmt = {}) {
  if (!text) return '';
  const lang = LANGS[opts.language] || 'mr-IN';
  // CRLF / lone CR are one line break, never a raw CR inside w:t
  // (XML parsers would normalise it unpredictably).
  const clean = String(text).replace(/\r\n?/g, '\n');
  return scriptRuns(clean).map((r) => {
    const cs = r.kind === 'dev';
    const size = clampSize(fmt.size, opts.modeStyle.size);
    // CT_RPr child order is schema-fixed: rFonts, b/bCs, i/iCs, sz,
    // szCs, u, cs, lang. Out-of-order children risk Word repair.
    const props = [
      `<w:rFonts w:ascii="${opts.modeStyle.bodyFont}" w:hAnsi="${opts.modeStyle.bodyFont}"`
        + ` w:cs="${opts.modeStyle.csFont}" w:eastAsia="${opts.modeStyle.csFont}"/>`,
      fmt.bold ? '<w:b/><w:bCs/>' : '',
      fmt.italic ? '<w:i/><w:iCs/>' : '',
      `<w:sz w:val="${size}"/>`,
      `<w:szCs w:val="${size}"/>`,
      fmt.underline ? '<w:u w:val="single"/>' : '',
      cs ? '<w:cs/>' : '',
      `<w:lang w:val="${cs ? lang : 'en-US'}" w:bidi="${lang}"/>`,
    ].join('');
    // Line breaks and tabs become explicit OOXML, not raw control
    // characters inside w:t.
    const body = r.text.split('\n').map((line) => line.split('\t')
      .map((part) => `<w:t xml:space="preserve">${esc(part)}</w:t>`)
      .join('<w:tab/>')).join('<w:br/>');
    return `<w:r><w:rPr>${props}</w:rPr>${body}</w:r>`;
  }).join('');
}

function runsXml(block, opts, fallbackText) {
  if (Array.isArray(block?.runs) && block.runs.length) {
    return block.runs.map((r) => runXml(nfc(r.text), opts, r)).join('');
  }
  return runXml(nfc(fallbackText ?? block?.text ?? ''), opts, block || {});
}

const ALIGN = { left: 'left', center: 'center', centre: 'center',
  right: 'right', both: 'both', justify: 'both', justified: 'both',
  distribute: 'distribute' };
export const sanitizeAlign = (a) => ALIGN[String(a || '').toLowerCase()];

function paraXml({ style, text, block, opts, align, indent, numId, numLevel = 0,
  keepNext, pageBreakBefore, extraRuns = '', spacingAfter, firstLine }) {
  const ms = opts.modeStyle;
  align = sanitizeAlign(align);
  const pPr = [
    style ? `<w:pStyle w:val="${style}"/>` : '',
    keepNext ? '<w:keepNext/>' : '',
    pageBreakBefore ? '<w:pageBreakBefore/>' : '',
    numId ? `<w:numPr><w:ilvl w:val="${numLevel}"/><w:numId w:val="${numId}"/></w:numPr>` : '',
    `<w:spacing w:after="${spacingAfter ?? ms.after}" w:line="${ms.line}" w:lineRule="auto"/>`,
    (indent || firstLine) ? `<w:ind ${indent ? `w:left="${indent}" ` : ''}`
      + `${firstLine ? `w:firstLine="${firstLine}"` : ''}/>` : '',
    align ? `<w:jc w:val="${align}"/>` : '',
  ].join('');
  return `<w:p><w:pPr>${pPr}</w:pPr>${runsXml(block, opts, text)}${extraRuns}</w:p>`;
}

const fieldXml = (instr, resultRuns) =>
  '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
  + `<w:r><w:instrText xml:space="preserve"> ${esc(instr)} </w:instrText></w:r>`
  + '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
  + resultRuns
  + '<w:r><w:fldChar w:fldCharType="end"/></w:r>';

// ---------------------------------------------------------------------
// Edited-text mapping
// ---------------------------------------------------------------------

function tokenSimilarity(a, b) {
  const A = tokens(a); const B = tokens(b);
  if (!A.length || !B.length) return 0;
  const bag = new Map();
  A.forEach((t) => bag.set(t, (bag.get(t) || 0) + 1));
  let hit = 0;
  B.forEach((t) => { if (bag.get(t) > 0) { hit++; bag.set(t, bag.get(t) - 1); } });
  return (2 * hit) / (A.length + B.length);
}

// Textual blocks that carry authoritative words (illustrations do not).
const TEXTUAL = new Set(['heading', 'paragraph', 'quotation', 'list',
  'footnote', 'header', 'footer', 'page-number', 'table', 'unassigned',
  'title', 'subtitle']);

export function structurePageText(page) {
  return (page.blocks || []).filter((b) => TEXTUAL.has(b.type))
    .map((b) => (b.type === 'list'
      ? (b.items || []).map((i) => i.rawText ?? i.text).join('\n')
      : b.type === 'table'
        ? (b.cells || []).map((c) => c.text).filter(Boolean).join(' ')
        : b.text || '')).join('\n');
}

/**
 * Decide how one page exports. Returns {route, blocks} where blocks is
 * a (possibly text-substituted) block list. Never mutates the input.
 * route: 'structure' | 'edited-mapped' | 'edited-fallback'
 */
export function planPage(page, editedText, ocrText) {
  const blocks = page.blocks || [];
  if (editedText === undefined || editedText === null) {
    return { route: 'structure', blocks };
  }
  const edited = nfc(editedText);
  const reference = ocrText !== undefined && ocrText !== null
    ? ocrText : structurePageText(page);
  // Margin blocks (header/footer/page-number) export via header/footer
  // parts, so edited-body mapping ignores them; an edit may or may not
  // still contain those lines.
  const MARGIN = new Set(['header', 'footer', 'page-number']);
  const textual = blocks.filter((b) => TEXTUAL.has(b.type) && !MARGIN.has(b.type));
  const bodyReference = structurePageText({ blocks: textual });
  if (normWs(edited) === normWs(reference)
      || normWs(edited) === normWs(bodyReference)) {
    return { route: 'structure', blocks };
  }
  const paras = edited.split(/\n\s*\n/u).map((p) => p.trim()).filter(Boolean);
  const clone = () => blocks.map((b) => ({ ...b }));

  // Paragraph-count mapping: edited paragraph i -> textual block i.
  const withMargin = blocks.filter((b) => TEXTUAL.has(b.type));
  const includeMargin = paras.length === withMargin.length
    && paras.length !== textual.length;
  if (textual.length && paras.length === (includeMargin ? withMargin : textual).length
      && tokenSimilarity(edited, includeMargin ? reference : bodyReference) >= 0.35) {
    const out = clone();
    let i = 0;
    for (const b of out) {
      if (!TEXTUAL.has(b.type) || (!includeMargin && MARGIN.has(b.type))) continue;
      const text = paras[i++];
      if (b.type === 'list') {
        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        b.items = lines.map((l) => ({ text: stripListMarker(l), rawText: l }));
        b.text = text;
      } else if (b.type === 'table') {
        const rows = text.split('\n').map((l) => l.split('|').map((c) => c.trim()));
        const flat = rows.flat();
        if (flat.length === (b.cells || []).length) {
          b.cells = b.cells.map((c, j) => ({ ...c, text: flat[j] }));
        } else {
          // Cell grid no longer matches: keep every edited word in the
          // first cell rather than dropping any of it.
          b.cells = (b.cells || []).map((c, j) => ({ ...c, text: j === 0 ? text.replace(/\n/g, ' ') : '' }));
        }
        // Edited cell text is authoritative: stale explicit runs from
        // the OCR structure must not override it (they did before).
        b.cells = b.cells.map((c) => { const { runs, ...rest } = c; return rest; });
        b.text = text;
      } else {
        b.text = text;
        delete b.runs;
      }
    }
    return { route: 'edited-mapped', blocks: out };
  }

  // Line-count mapping for lightly edited pages.
  const structLines = [];
  textual.forEach((b) => {
    if (b.type === 'list') (b.items || []).forEach((it) => structLines.push({ b, item: it }));
    else if (b.type !== 'table') String(b.text || '').split('\n')
      .forEach((_, li) => structLines.push({ b, line: li }));
  });
  const editedLines = edited.split('\n').map((l) => l.trim()).filter(Boolean);
  if (structLines.length && editedLines.length === structLines.length
      && !textual.some((b) => b.type === 'table')
      && tokenSimilarity(edited, bodyReference) >= 0.5) {
    const out = clone();
    const byBlock = new Map();
    let i = 0;
    for (const entry of structLines) {
      const text = editedLines[i++];
      if (!byBlock.has(entry.b)) {
        const copy = out[blocks.indexOf(entry.b)];
        byBlock.set(entry.b, copy);
        if (copy.type === 'list') copy.items = [];
        else copy.text = '';
      }
      const copy = byBlock.get(entry.b);
      if (copy.type === 'list') {
        copy.items.push({ text: stripListMarker(text), rawText: text });
      } else {
        copy.text = copy.text ? `${copy.text}\n${text}` : text;
        delete copy.runs;
      }
    }
    out.forEach((b) => {
      if (b.type === 'list') b.text = (b.items || []).map((x) => x.rawText).join('\n');
    });
    return { route: 'edited-mapped', blocks: out };
  }

  // Fallback: complete edited text as plain paragraphs. Illustrations
  // (non-text) are retained; nothing textual is dropped or invented.
  const fallback = paras.length
    ? paras.map((p) => ({ type: 'paragraph', text: p, evidence: ['edited-fallback'] }))
    : [];
  const illustrations = blocks.filter((b) => b.type === 'illustration');
  return {
    route: 'edited-fallback',
    blocks: [...fallback, ...illustrations],
  };
}

const LIST_MARKER = /^\s*(?:[•·▪◦*\-–—]|\d{1,3}[.)]|[०-९]{1,3}[.)]|[a-zA-Z][.)]|[अ-ह][.)]|\(\d{1,3}\)|\([०-९]{1,3}\))\s+/u;
export const stripListMarker = (s) => String(s).replace(LIST_MARKER, '').trim();
export const isOrderedItem = (s) =>
  /^\s*(?:\d{1,3}[.)]|[०-९]{1,3}[.)]|[a-zA-Z][.)]|[अ-ह][.)]|\(\d{1,3}\)|\([०-९]{1,3}\))\s+/u
    .test(String(s || ''));

// ---------------------------------------------------------------------
// Export plan: authoritative units + structural units (for validation)
// ---------------------------------------------------------------------

/**
 * @param {object} structure structure@1 document
 * @param {object} options {mode, language, title, subtitle,
 *   includeHeaderFooter=true, includeToc (default per mode),
 *   headerText, footerText, editedTexts: {page: text} | Map,
 *   ocrTexts: {page: text} | Map, images: Map/object keyed
 *   `${page}:${blockIndex}` -> {data, ext, width, height}}
 */
export function planExport(structure, options = {}) {
  const mode = DOCX_MODES.includes(options.mode) ? options.mode : 'clean';
  const opts = {
    mode, modeStyle: MODE_STYLE[mode],
    language: options.language || 'mar',
    title: options.title || '',
    subtitle: options.subtitle || '',
    includeHeaderFooter: options.includeHeaderFooter !== false,
    includeToc: options.includeToc !== undefined
      ? Boolean(options.includeToc) : MODE_STYLE[mode].toc,
    headerText: options.headerText || '',
    footerText: options.footerText || '',
    // PAGE field in footer: default on with header/footer (Phase 6
    // spec); options.includePageNumber=false disables it.
    includePageNumber: options.includePageNumber !== false,
  };
  const warnings = [];
  const get = (m, k) => (m instanceof Map ? m.get(k) ?? m.get(String(k))
    : m?.[k] ?? m?.[String(k)]);
  const pages = (structure?.pages || []).map((page, pi) => {
    const pageNo = page.page ?? pi + 1;
    const planned = planPage(page, get(options.editedTexts, pageNo),
      get(options.ocrTexts, pageNo));
    return { ...page, page: pageNo, blocks: planned.blocks, route: planned.route };
  });
  if (!pages.length && options.editedTexts) {
    const entries = options.editedTexts instanceof Map
      ? [...options.editedTexts.entries()] : Object.entries(options.editedTexts);
    entries.sort((a, b) => Number(a[0]) - Number(b[0])).forEach(([p, text]) => {
      pages.push({
        page: Number(p) || pages.length + 1, route: 'edited-fallback',
        blocks: String(text).split(/\n\s*\n/u).filter((x) => x.trim())
          .map((t) => ({ type: 'paragraph', text: t.trim() })),
      });
    });
  }

  // Header/footer: unique detected margin text moves to the header /
  // footer part (once); page-number blocks become a PAGE field. When
  // header/footer export is off, margin blocks stay in the body so no
  // word is lost. Both routes are explicit in the plan/report.
  const headerTexts = [];
  const footerTexts = [];
  let pageNumberBlocks = 0;
  if (opts.includeHeaderFooter) {
    for (const page of pages) {
      page.blocks = page.blocks.filter((b) => {
        if (b.type === 'header' && normWs(b.text)) {
          if (!headerTexts.includes(normWs(b.text))) headerTexts.push(normWs(b.text));
          return false;
        }
        if (b.type === 'footer' && normWs(b.text)) {
          if (!footerTexts.includes(normWs(b.text))) footerTexts.push(normWs(b.text));
          return false;
        }
        if (b.type === 'page-number') { pageNumberBlocks++; return false; }
        return true;
      });
    }
  }
  if (opts.headerText && !headerTexts.includes(normWs(opts.headerText))) {
    headerTexts.unshift(normWs(opts.headerText));
  }
  if (opts.footerText && !footerTexts.includes(normWs(opts.footerText))) {
    footerTexts.push(normWs(opts.footerText));
  }

  // Footnotes: detached to footnotes.xml; reference anchors to the
  // preceding body paragraph of the same page (or a page-end anchor).
  const footnotes = [];
  for (const page of pages) {
    const kept = [];
    for (const b of page.blocks) {
      if (b.type === 'footnote' && normWs(b.text)) {
        footnotes.push({ id: footnotes.length + 1, page: page.page, text: nfc(b.text) });
      } else kept.push(b);
    }
    page.blocks = kept;
    page.footnoteIds = footnotes.filter((f) => f.page === page.page).map((f) => f.id);
  }

  // Normalise shapes that would otherwise lose text silently (the
  // authoritative-units check cannot see text it never modelled):
  // list/table carrying text but no items/cells, list items with only
  // rawText, illustration captions, runs that disagree with text.
  for (const page of pages) {
    page.blocks = page.blocks.map((b) => {
      if (b.type === 'list') {
        const items = (b.items || []).map((i) => (normWs(i.text) || !i.rawText
          ? i : { ...i, text: stripListMarker(i.rawText) }));
        if (!items.length && normWs(b.text)) {
          warnings.push(`page ${page.page}: list without items exported `
            + 'from its text lines');
          return { ...b, items: String(b.text).split('\n').filter((l) => l.trim())
            .map((l) => ({ text: stripListMarker(l), rawText: l.trim() })) };
        }
        return { ...b, items };
      }
      if (b.type === 'table' && !(b.cells || []).length && normWs(b.text)) {
        warnings.push(`page ${page.page}: table without cells exported `
          + 'as paragraphs (grid unknown)');
        return { type: 'paragraph', text: b.text, evidence: ['table-no-cells'] };
      }
      if (Array.isArray(b.runs) && b.runs.length && normWs(b.text)
          && normWs(b.runs.map((r) => r.text).join('')) !== normWs(b.text)) {
        warnings.push(`page ${page.page}: ${b.type} explicit runs differ `
          + 'from block text; runs exported');
      }
      return b;
    });
  }

  const outline = [];
  pages.forEach((page) => page.blocks.forEach((b) => {
    if (b.type === 'heading' || b.type === 'title') {
      outline.push({ page: page.page, level: b.level || 1, text: normWs(b.text) });
    }
  }));

  return { opts, pages, headerTexts, footerTexts, pageNumberBlocks,
    footnotes, outline, warnings, images: options.images || null };
}

// Authoritative word sequence the DOCX must contain exactly once
// (structural text — TOC entries, placeholders, labels, PAGE field —
// is excluded by definition and reported separately).
export function authoritativeUnits(plan) {
  const units = [];
  if (plan.opts.title) units.push({ kind: 'title', text: plan.opts.title });
  if (plan.opts.subtitle) units.push({ kind: 'subtitle', text: plan.opts.subtitle });
  plan.headerTexts.forEach((t) => units.push({ kind: 'header', text: t }));
  plan.footerTexts.forEach((t) => units.push({ kind: 'footer', text: t }));
  const runsText = (x) => (Array.isArray(x?.runs) && x.runs.length
    ? x.runs.map((r) => r.text).join('') : null);
  for (const page of plan.pages) {
    for (const b of page.blocks) {
      if (b.type === 'list') {
        (b.items || []).forEach((i) => units.push({
          kind: 'list-item', page: page.page, text: runsText(i) ?? i.text ?? '',
        }));
      } else if (b.type === 'table') {
        [...(b.cells || [])].sort((a, c) => a.row - c.row || a.col - c.col)
          .forEach((c) => {
            const t = runsText(c) ?? c.text;
            if (normWs(t)) units.push({ kind: 'table-cell', page: page.page, text: t });
          });
      } else if (b.type === 'illustration') {
        units.push({ kind: 'illustration', page: page.page, text: '' });
        // A caption carried on the illustration block is real text.
        if (normWs(b.text)) {
          units.push({ kind: 'caption', page: page.page, text: b.text });
        }
      } else if (normWs(runsText(b) ?? b.text)) {
        units.push({ kind: b.type, page: page.page, text: runsText(b) ?? b.text });
      }
    }
  }
  plan.footnotes.forEach((f) => units.push({ kind: 'footnote', page: f.page, text: f.text }));
  return units;
}

// ---------------------------------------------------------------------
// OOXML parts
// ---------------------------------------------------------------------

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  + ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
  + ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
  + ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function stylesXml(opts) {
  const ms = opts.modeStyle;
  const lang = LANGS[opts.language] || 'mr-IN';
  const rPr = (size, extra = '', font = ms.csFont) =>
    `<w:rPr><w:rFonts w:ascii="${ms.bodyFont}" w:hAnsi="${ms.bodyFont}"`
    + ` w:cs="${font}" w:eastAsia="${font}"/>${extra}`
    + `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`
    + `<w:lang w:val="en-US" w:bidi="${lang}"/></w:rPr>`;
  const heading = (level, size, before) =>
    `<w:style w:type="paragraph" w:styleId="Heading${level}">`
    + `<w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/>`
    + `<w:next w:val="Normal"/><w:uiPriority w:val="${level}"/><w:qFormat/>`
    + `<w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="120"/>`
    + `<w:outlineLvl w:val="${level - 1}"/></w:pPr>`
    + rPr(size, `<w:b/><w:bCs/><w:color w:val="${ms.headingColor}"/>`, ms.headingFont)
    + '</w:style>';
  return XML_DECL + `<w:styles ${NS}>`
    + `<w:docDefaults><w:rPrDefault>${rPr(ms.size)}</w:rPrDefault>`
    + `<w:pPrDefault><w:pPr><w:spacing w:after="${ms.after}" w:line="${ms.line}"`
    + ' w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal">`
    + '<w:name w:val="Normal"/><w:qFormat/>'
    + `<w:pPr>${ms.justify ? '<w:jc w:val="both"/>' : ''}</w:pPr>`
    + rPr(ms.size) + '</w:style>'
    + `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/>`
    + '<w:basedOn w:val="Normal"/><w:next w:val="Subtitle"/><w:qFormat/>'
    + '<w:pPr><w:spacing w:before="480" w:after="160"/><w:jc w:val="center"/></w:pPr>'
    + rPr(56, '<w:b/><w:bCs/>', ms.headingFont) + '</w:style>'
    + `<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/>`
    + '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
    + '<w:pPr><w:spacing w:after="360"/><w:jc w:val="center"/></w:pPr>'
    + rPr(32, '<w:i/><w:iCs/><w:color w:val="595959"/>', ms.headingFont) + '</w:style>'
    + heading(1, 40, 420) + heading(2, 34, 360) + heading(3, 30, 300)
    + heading(4, 27, 240) + heading(5, 25, 200) + heading(6, 24, 160)
    + `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/>`
    + '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
    // CT_PPr order: pBdr before spacing/ind/jc.
    + '<w:pPr><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="B0B0B0"/></w:pBdr>'
    + '<w:ind w:left="720" w:right="360"/></w:pPr>'
    + rPr(ms.size, '<w:i/><w:iCs/>') + '</w:style>'
    + `<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="Caption"/>`
    + '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
    + '<w:pPr><w:spacing w:before="80" w:after="160"/><w:jc w:val="center"/></w:pPr>'
    + rPr(20, '<w:i/><w:iCs/><w:color w:val="404040"/>') + '</w:style>'
    // TOC heading must not be Heading1, or a TOC field update lists
    // अनुक्रमणिका inside itself. outlineLvl 9 = body text level.
    + `<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/>`
    + '<w:basedOn w:val="Heading1"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/>'
    + '<w:pPr><w:keepNext/><w:spacing w:before="420" w:after="120"/>'
    + '<w:outlineLvl w:val="9"/></w:pPr>'
    + rPr(40, `<w:b/><w:bCs/><w:color w:val="${ms.headingColor}"/>`, ms.headingFont)
    + '</w:style>'
    + `<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/>`
    + '<w:basedOn w:val="Normal"/><w:qFormat/>'
    + '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>' + rPr(ms.size) + '</w:style>'
    + `<w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/>`
    + '<w:basedOn w:val="Normal"/><w:qFormat/>'
    + '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>' + rPr(ms.size) + '</w:style>'
    + `<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/>`
    + '<w:basedOn w:val="Normal"/>'
    + '<w:pPr><w:spacing w:after="40"/></w:pPr>' + rPr(20) + '</w:style>'
    + `<w:style w:type="character" w:styleId="FootnoteReference">`
    + '<w:name w:val="footnote reference"/><w:basedOn w:val="DefaultParagraphFont"/>'
    + '<w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>'
    + `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont">`
    + '<w:name w:val="Default Paragraph Font"/></w:style>'
    + `<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/>`
    + '<w:basedOn w:val="Normal"/><w:pPr>'
    + '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="B0B0B0"/></w:pBdr>'
    + '<w:jc w:val="center"/></w:pPr>'
    + rPr(20, '<w:color w:val="595959"/>') + '</w:style>'
    + `<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/>`
    + '<w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr>'
    + rPr(20, '<w:color w:val="595959"/>') + '</w:style>'
    + [1, 2, 3].map((n) =>
      `<w:style w:type="paragraph" w:styleId="TOC${n}"><w:name w:val="toc ${n}"/>`
      + '<w:basedOn w:val="Normal"/>'
      + `<w:pPr><w:spacing w:after="40"/><w:ind w:left="${(n - 1) * 360}"/></w:pPr>`
      + rPr(ms.size) + '</w:style>').join('')
    + `<w:style w:type="table" w:default="1" w:styleId="TableGrid">`
    + '<w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>'
    + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
      .map((e) => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('')
    + '</w:tblBorders></w:tblPr></w:style>'
    + '</w:styles>';
}

// List numbering spec from the first item's raw marker. OOXML
// ST_NumberFormat includes hindiNumbers (१२३), hindiVowels (अ आ इ),
// hindiConsonants (क ख ग) — spec-valid values. Verified locally:
// LibreOffice 24.2 renders lowerLetter + startOverride, but falls
// back to decimal for hindiNumbers/hindiConsonants (and renders
// hindiVowels as कखग); MS Word rendering is unverified here, so the
// spec-correct format is emitted and the fallback is no worse than
// the previous always-decimal behaviour.
const DEV_CONSONANTS = 'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह';
const DEV_VOWELS = 'अआइईउऊऋएऐओऔ';
const devDigitsToInt = (s) => Number([...s]
  .map((c) => '०१२३४५६७८९'.indexOf(c)).join(''));

export function listNumberingSpec(block) {
  const items = block.items || [];
  const ordered = block.ordered !== undefined ? block.ordered
    : items.some((i) => isOrderedItem(i.rawText));
  const raw = String(items.find((i) => i.rawText)?.rawText || '').trim();
  if (!ordered) {
    const bullet = raw.match(/^[•·▪◦*\-–—]/u)?.[0] || '•';
    return { fmt: 'bullet', lvlText: bullet, start: 1, ordered: false };
  }
  const m = raw.match(/^(\()?(\d{1,3}|[०-९]{1,3}|[a-zA-Z]|[अ-ह])([.)])?\s/u);
  if (!m) return { fmt: 'decimal', lvlText: '%1.', start: 1, ordered: true };
  const [, paren, marker, suffix] = m;
  const lvlText = paren ? '(%1)' : `%1${suffix || '.'}`;
  if (/^\d+$/.test(marker)) {
    return { fmt: 'decimal', lvlText, start: Number(marker) || 1, ordered: true };
  }
  if (/^[०-९]+$/u.test(marker)) {
    return { fmt: 'hindiNumbers', lvlText, start: devDigitsToInt(marker) || 1, ordered: true };
  }
  if (/^[a-z]$/.test(marker)) {
    return { fmt: 'lowerLetter', lvlText, start: marker.charCodeAt(0) - 96, ordered: true };
  }
  if (/^[A-Z]$/.test(marker)) {
    return { fmt: 'upperLetter', lvlText, start: marker.charCodeAt(0) - 64, ordered: true };
  }
  const ci = DEV_CONSONANTS.indexOf(marker);
  if (ci >= 0) return { fmt: 'hindiConsonants', lvlText, start: ci + 1, ordered: true };
  const vi = DEV_VOWELS.indexOf(marker);
  if (vi >= 0) return { fmt: 'hindiVowels', lvlText, start: vi + 1, ordered: true };
  return { fmt: 'decimal', lvlText, start: 1, ordered: true };
}

// specs: one per list, in allocation order; numId = index + 1.
// Distinct (fmt, lvlText) pairs share an abstractNum; each list gets
// its own w:num so numbering restarts, with startOverride when the
// source list did not start at 1 / अ / a.
function numberingXml(specs) {
  const abstracts = [];
  const abstractId = (spec) => {
    const key = `${spec.fmt}|${spec.lvlText}`;
    let id = abstracts.findIndex((a) => a.key === key);
    if (id < 0) { abstracts.push({ key, ...spec }); id = abstracts.length - 1; }
    return id;
  };
  const lvl = (spec) => {
    const font = spec.fmt === 'bullet' && spec.lvlText === '•' ? 'Symbol' : null;
    return '<w:lvl w:ilvl="0"><w:start w:val="1"/>'
      + `<w:numFmt w:val="${spec.fmt}"/><w:lvlText w:val="${esc(spec.lvlText)}"/>`
      + '<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>'
      + (font ? `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/></w:rPr>` : '')
      + '</w:lvl>';
  };
  const list = specs.length ? specs
    : [{ fmt: 'bullet', lvlText: '•', start: 1 },
      { fmt: 'decimal', lvlText: '%1.', start: 1 }];
  const nums = list.map((spec, i) =>
    `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${abstractId(spec)}"/>`
    + (spec.start > 1
      ? `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="${spec.start}"/></w:lvlOverride>`
      : '')
    + '</w:num>').join('');
  return XML_DECL + `<w:numbering ${NS}>`
    + abstracts.map((a, i) =>
      `<w:abstractNum w:abstractNumId="${i}">`
      + '<w:multiLevelType w:val="singleLevel"/>'
      + `${lvl(a)}</w:abstractNum>`).join('')
    + nums + '</w:numbering>';
}

function imageXml(relId, img, name) {
  const maxCx = 5486400; // ~6in in EMU
  const dim = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(20000, n) : fallback;
  };
  let cx = Math.round(dim(img.width, 800) * 9525);
  let cy = Math.round(dim(img.height, 600) * 9525);
  if (cx > maxCx) { cy = Math.round(cy * maxCx / cx); cx = maxCx; }
  if (cy > maxCx) { cx = Math.round(cx * maxCx / cy); cy = maxCx; }
  cx = Math.max(9525, cx); cy = Math.max(9525, cy);
  return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
    + `<wp:extent cx="${cx}" cy="${cy}"/>`
    + `<wp:docPr id="${relId}" name="${esc(name)}" descr="OCR illustration region"/>`
    + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + `<pic:pic><pic:nvPicPr><pic:cNvPr id="${relId}" name="${esc(name)}"/>`
    + '<pic:cNvPicPr/></pic:nvPicPr><pic:blipFill>'
    + `<a:blip r:embed="rId${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`
    + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
    + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}

function tableXml(block, opts) {
  // Normalise the grid so no cell text can fall outside it: expand
  // rows/cols to cover every cell extent + span, clamp spans to
  // positive integers, and merge duplicate cells at one position
  // (text appended, never overwritten).
  const int = (v, fallback) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? n : fallback;
  };
  const cells = [];
  const byPos = new Map();
  for (const raw of block.cells || []) {
    const cell = {
      ...raw,
      row: Math.max(0, int(raw.row, 0)), col: Math.max(0, int(raw.col, 0)),
      rowSpan: Math.max(1, int(raw.rowSpan, 1)),
      colSpan: Math.max(1, int(raw.colSpan, 1)),
    };
    const key = `${cell.row}:${cell.col}`;
    const prev = byPos.get(key);
    if (prev) {
      prev.text = [prev.text, cell.text].filter((t) => normWs(t)).join(' ');
      delete prev.runs;
      prev.rowSpan = Math.max(prev.rowSpan, cell.rowSpan);
      prev.colSpan = Math.max(prev.colSpan, cell.colSpan);
    } else { byPos.set(key, cell); cells.push(cell); }
  }
  const cols = Math.max(1, int(block.cols, 1),
    ...cells.map((c) => c.col + c.colSpan));
  const rows = Math.max(1, int(block.rows, 1),
    ...cells.map((c) => c.row + c.rowSpan));
  const cellAt = byPos;
  const covered = new Set();
  cells.forEach((c) => {
    for (let r = c.row; r < c.row + c.rowSpan; r++) {
      for (let col = c.col; col < c.col + c.colSpan; col++) {
        if (r !== c.row || col !== c.col) covered.add(`${r}:${col}`);
      }
    }
  });
  const gridW = Math.floor(9360 / cols);
  let xml = '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/>'
    + '<w:tblW w:w="0" w:type="auto"/><w:jc w:val="center"/></w:tblPr><w:tblGrid>'
    + Array.from({ length: cols }, () => `<w:gridCol w:w="${gridW}"/>`).join('')
    + '</w:tblGrid>';
  for (let r = 0; r < rows; r++) {
    // Repeat the first row on each page of a long table (it is
    // already shaded as the header row in clean/publication) and
    // keep rows from splitting across pages. CT_TrPr order:
    // cantSplit before tblHeader.
    xml += '<w:tr><w:trPr><w:cantSplit/>'
      + (r === 0 ? '<w:tblHeader w:val="true"/>' : '') + '</w:trPr>';
    for (let c = 0; c < cols; c++) {
      const cell = cellAt.get(`${r}:${c}`);
      if (!cell) {
        if (covered.has(`${r}:${c}`)) {
          // Vertical-merge continuation cell (no text of its own).
          const owner = cells.find((x) => x.rowSpan > 1
            && r > x.row && r < x.row + x.rowSpan
            && c >= x.col && c < x.col + x.colSpan);
          xml += '<w:tc><w:tcPr>'
            + (owner && (owner.colSpan || 1) > 1 && c === owner.col
              ? `<w:gridSpan w:val="${owner.colSpan}"/>` : '')
            + '<w:vMerge/></w:tcPr><w:p/></w:tc>';
          if (owner && (owner.colSpan || 1) > 1) c += owner.colSpan - 1;
        } else {
          xml += '<w:tc><w:p/></w:tc>';
        }
        continue;
      }
      const shade = r === 0 && opts.modeStyle.tableShade
        ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.modeStyle.tableShade}"/>` : '';
      xml += '<w:tc><w:tcPr>'
        + ((cell.colSpan || 1) > 1 ? `<w:gridSpan w:val="${cell.colSpan}"/>` : '')
        + ((cell.rowSpan || 1) > 1 ? '<w:vMerge w:val="restart"/>' : '')
        + shade + '<w:vAlign w:val="center"/></w:tcPr>'
        + paraXml({ text: cell.text || '', block: cell, opts, spacingAfter: 40 })
        + '</w:tc>';
      c += (cell.colSpan || 1) - 1;
    }
    xml += '</w:tr>';
  }
  return xml + '</w:tbl>' + paraXml({ text: '', opts, spacingAfter: 80 });
}

const alignOf = (block, page) => {
  if (block.align) return block.align;
  if ((block.type === 'heading' || block.type === 'title') && block.bbox && page?.width) {
    const cx = (block.bbox.x0 + block.bbox.x1) / 2;
    if (Math.abs(cx - page.width / 2) < page.width * 0.12) return 'center';
  }
  if (block.type === 'page-number' || block.type === 'header' || block.type === 'footer') {
    return 'center';
  }
  return undefined;
};

/**
 * Build all OOXML parts. Async + chunked per page so large documents
 * report progress and can cancel between pages.
 * options: see planExport, plus onProgress({page,pages,phase}),
 * shouldCancel() -> boolean, signal (AbortSignal-like).
 * Returns {parts: Map<string,string|Uint8Array>, plan, report}
 */
export async function buildDocxParts(structure, options = {}) {
  const plan = planExport(structure, options);
  const { opts } = plan;
  const cancelled = () => Boolean(options.shouldCancel?.() || options.signal?.aborted);
  const report = {
    mode: opts.mode, pages: plan.pages.length,
    routes: {}, counts: {}, warnings: [], substitutions: [],
    illustrationsEmbedded: 0, illustrationsPlaceholder: 0,
    footnotes: plan.footnotes.length, tables: 0, lists: 0,
    headings: plan.outline.length, pageNumberBlocks: plan.pageNumberBlocks,
    styleDetection: 'unsupported: Tesseract does not report bold/italic/'
      + 'underline; none invented (heading weight via styles only)',
  };
  plan.pages.forEach((p) => { report.routes[p.route] = (report.routes[p.route] || 0) + 1; });
  report.warnings.push(...(plan.warnings || []));
  if (plan.pageNumberBlocks) {
    report.substitutions.push(`${plan.pageNumberBlocks} detected page-number `
      + 'block(s) exported as PAGE field in footer');
  } else if (opts.includeHeaderFooter && opts.includePageNumber) {
    report.substitutions.push('PAGE field added in footer '
      + '(no page-number block detected; includePageNumber=false disables)');
  }
  if (opts.includeHeaderFooter && (plan.headerTexts.length || plan.footerTexts.length)) {
    report.substitutions.push('detected header/footer text exported once '
      + 'in header/footer part (repeated copies not duplicated in body)');
  }

  const media = [];       // {name, ext, data}
  const rels = [];        // document rels {id,type,target}
  let nextRel = 1;
  const addRel = (type, target) => {
    const id = nextRel++;
    rels.push({ id, type, target });
    return id;
  };
  const stylesRel = addRel('styles', 'styles.xml');
  const numberingRel = addRel('numbering', 'numbering.xml');
  const settingsRel = addRel('settings', 'settings.xml');
  const fontTableRel = addRel('fontTable', 'fontTable.xml');
  let headerRel = null; let footerRel = null; let footnotesRel = null;
  if (opts.includeHeaderFooter) {
    headerRel = addRel('header', 'header1.xml');
    footerRel = addRel('footer', 'footer1.xml');
  }
  if (plan.footnotes.length) footnotesRel = addRel('footnotes', 'footnotes.xml');
  void stylesRel; void numberingRel; void settingsRel; void fontTableRel; void footnotesRel;

  // One numbering spec per list, in allocation order (numId = n + 1),
  // so every list restarts with its own format/start.
  const listSpecs = [];
  const body = [];
  if (opts.title) body.push(paraXml({ style: 'Title', text: opts.title, opts }));
  if (opts.subtitle) body.push(paraXml({ style: 'Subtitle', text: opts.subtitle, opts }));
  if (opts.includeToc) {
    body.push(paraXml({ style: 'TOCHeading', text: 'अनुक्रमणिका', opts, keepNext: true }));
    // Static entries live INSIDE the field result, so a Word/
    // LibreOffice field update replaces them instead of duplicating
    // the TOC (entries were siblings of an empty field before).
    const tocEntries = plan.outline.map((o) =>
      paraXml({ style: `TOC${Math.min(3, o.level || 1)}`, text: o.text, opts, spacingAfter: 40 }))
      .join('');
    body.push('<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r></w:p>'
      + tocEntries
      + '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>');
    report.substitutions.push('TOC field with static entries from outline '
      + 'inside the field result; updateFields set so Word/LibreOffice '
      + 'can refresh page numbers without duplicating entries');
  }

  for (let pi = 0; pi < plan.pages.length; pi++) {
    if (cancelled()) {
      const err = new Error('DOCX export cancelled');
      err.code = 'DOCX_CANCELLED';
      throw err;
    }
    const page = plan.pages[pi];
    options.onProgress?.({ phase: 'pages', page: pi + 1, pages: plan.pages.length });
    if (pi > 0) {
      body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    }
    let footnoteAnchorPending = [...(page.footnoteIds || [])];
    const anchorRuns = () => {
      const ids = footnoteAnchorPending;
      footnoteAnchorPending = [];
      return ids.map((id) =>
        '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr>'
        + `<w:footnoteReference w:id="${id}"/></w:r>`).join('');
    };
    let lastBodyParaIndex = -1;
    page.blocks.forEach((block, bi) => {
      report.counts[block.type] = (report.counts[block.type] || 0) + 1;
      const align = alignOf(block, page);
      switch (block.type) {
        case 'title':
          body.push(paraXml({ style: 'Title', block, opts, align: align || 'center' }));
          break;
        case 'subtitle':
          body.push(paraXml({ style: 'Subtitle', block, opts, align: align || 'center' }));
          break;
        case 'heading': {
          const level = Math.min(6, Math.max(1, block.level || 1));
          const style = opts.mode === 'publication' && pi === 0 && level === 1
            && !opts.title && bi === page.blocks.findIndex((b) => b.type === 'heading')
            ? 'Title' : `Heading${level}`;
          body.push(paraXml({ style, block, opts, align, keepNext: true }));
          break;
        }
        case 'quotation':
          body.push(paraXml({ style: 'Quote', block, opts, align }));
          break;
        case 'list': {
          report.lists++;
          const items = block.items || [];
          const spec = listNumberingSpec(block);
          const ordered = spec.ordered;
          if (spec.fmt.startsWith('hindi')) {
            report.substitutions.push(`list on page ${page.page}: `
              + `${spec.fmt} numbering (LibreOffice falls back to decimal; `
              + 'Word rendering unverified)');
          }
          listSpecs.push(spec);
          const numId = listSpecs.length;
          items.forEach((item) => {
            body.push(paraXml({
              style: ordered ? 'ListNumber' : 'ListBullet',
              text: item.text, block: item, opts, numId,
            }));
          });
          break;
        }
        case 'table':
          report.tables++;
          body.push(tableXml(block, opts));
          break;
        case 'illustration': {
          const img = block.image
            || (plan.images instanceof Map
              ? plan.images.get(`${page.page}:${bi}`)
              : plan.images?.[`${page.page}:${bi}`]);
          if (img && img.data) {
            const rawExt = String(img.ext || 'png').replace('.', '').toLowerCase();
            const ext = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'].includes(rawExt)
              ? rawExt : 'png';
            const name = `image${media.length + 1}.${ext}`;
            const relId = addRel('image', `media/${name}`);
            media.push({ name, ext, data: img.data });
            body.push(`<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${
              imageXml(relId, img, name)}</w:p>`);
            report.illustrationsEmbedded++;
          } else {
            const bb = block.bbox
              ? ` (${Math.round(block.bbox.x0)},${Math.round(block.bbox.y0)})`
                + `–(${Math.round(block.bbox.x1)},${Math.round(block.bbox.y1)})` : '';
            body.push(paraXml({
              style: 'Quote', opts, align: 'center',
              text: `[चित्र / Illustration — पान ${page.page}${bb} — `
                + 'प्रतिमा उपलब्ध नाही / image not embedded]',
            }));
            report.illustrationsPlaceholder++;
            report.warnings.push(`illustration on page ${page.page} exported `
              + 'as explicit placeholder (no image data)');
          }
          if (normWs(block.text)) {
            body.push(paraXml({ style: 'Caption', text: block.text, opts }));
          }
          break;
        }
        case 'unassigned':
          body.push(paraXml({
            opts, text: `अवर्गीकृत मजकूर (unassigned) — पान ${page.page}:`,
            spacingAfter: 40,
          }));
          body.push(paraXml({ style: 'Quote', block, opts }));
          break;
        case 'header':
        case 'footer':
        case 'page-number':
          // Only reached when header/footer export is off: keep in body.
          body.push(paraXml({ block, opts, align: 'center' }));
          break;
        default:
          body.push(paraXml({
            block, opts, align,
            firstLine: opts.modeStyle.firstLine || undefined,
          }));
      }
      // Footnote anchor goes at the end of the page's last emitted
      // paragraph (table trailing para / list item / caption all
      // count), never before a following table or list. The exact
      // anchor word is still unknown — that limitation is reported.
      if (body.length && body[body.length - 1].endsWith('</w:p>')) {
        lastBodyParaIndex = body.length - 1;
      }
    });
    if (footnoteAnchorPending.length) {
      const runs = anchorRuns();
      if (lastBodyParaIndex >= 0) {
        body[lastBodyParaIndex] = body[lastBodyParaIndex]
          .replace(/<\/w:p>$/, `${runs}</w:p>`);
      } else {
        body.push(`<w:p>${runs}</w:p>`);
      }
    }
    // Yield so UI progress/cancel stay responsive on huge documents.
    if (pi % 10 === 9) await new Promise((r) => setTimeout(r, 0));
  }
  if (cancelled()) {
    const err = new Error('DOCX export cancelled');
    err.code = 'DOCX_CANCELLED';
    throw err;
  }

  const sectPr = '<w:sectPr>'
    + (headerRel ? `<w:headerReference w:type="default" r:id="rId${headerRel}"/>` : '')
    + (footerRel ? `<w:footerReference w:type="default" r:id="rId${footerRel}"/>` : '')
    + '<w:pgSz w:w="11906" w:h="16838"/>'
    + `<w:pgMar w:top="${opts.modeStyle.margins}" w:right="${opts.modeStyle.margins}"`
    + ` w:bottom="${opts.modeStyle.margins}" w:left="${opts.modeStyle.margins}"`
    + ' w:header="720" w:footer="720" w:gutter="0"/>'
    + '<w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>';

  const parts = new Map();
  const contentTypes = [
    ['rels', 'application/vnd.openxmlformats-package.relationships+xml'],
    ['xml', 'application/xml'],
    ...[...new Set(media.map((m) => m.ext))].map((e) =>
      [e, e === 'png' ? 'image/png' : e === 'jpg' || e === 'jpeg' ? 'image/jpeg' : `image/${e}`]),
  ];
  const overrides = [
    ['/word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'],
    ['/word/styles.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml'],
    ['/word/numbering.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml'],
    ['/word/settings.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml'],
    ['/word/fontTable.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml'],
    ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
    ['/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'],
  ];
  if (headerRel) overrides.push(['/word/header1.xml',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml']);
  if (footerRel) overrides.push(['/word/footer1.xml',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml']);
  if (footnotesRel) overrides.push(['/word/footnotes.xml',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml']);
  parts.set('[Content_Types].xml', XML_DECL
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + contentTypes.map(([e, t]) => `<Default Extension="${e}" ContentType="${t}"/>`).join('')
    + overrides.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('')
    + '</Types>');
  parts.set('_rels/.rels', XML_DECL
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
    + '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
    + '</Relationships>');
  parts.set('word/document.xml', XML_DECL
    + `<w:document ${NS}><w:body>${body.join('')}${sectPr}</w:body></w:document>`);
  const REL_TYPE = {
    styles: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles',
    numbering: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering',
    settings: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings',
    fontTable: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable',
    header: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header',
    footer: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer',
    footnotes: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes',
    image: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
  };
  parts.set('word/_rels/document.xml.rels', XML_DECL
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + rels.map((r) => `<Relationship Id="rId${r.id}" Type="${REL_TYPE[r.type]}" Target="${r.target}"/>`).join('')
    + '</Relationships>');
  parts.set('word/styles.xml', stylesXml(opts));
  parts.set('word/numbering.xml', numberingXml(listSpecs));
  // CT_Settings child order is schema-fixed: defaultTabStop and
  // characterSpacingControl precede updateFields, then footnotePr.
  parts.set('word/settings.xml', XML_DECL + `<w:settings ${NS}>`
    + '<w:defaultTabStop w:val="720"/>'
    + '<w:characterSpacingControl w:val="doNotCompress"/>'
    + '<w:updateFields w:val="true"/>'
    + '<w:footnotePr><w:numFmt w:val="decimal"/></w:footnotePr>'
    + '<w:compat><w:compatSetting w:name="compatibilityMode"'
    + ' w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>'
    + '</w:settings>');
  const fonts = [...new Set([opts.modeStyle.bodyFont, opts.modeStyle.csFont,
    'Noto Serif Devanagari', 'Noto Sans Devanagari', 'Georgia', 'Calibri', 'Symbol'])];
  parts.set('word/fontTable.xml', XML_DECL + `<w:fonts ${NS}>`
    + fonts.map((f) => `<w:font w:name="${esc(f)}"><w:family w:val="auto"/>`
      + '<w:pitch w:val="variable"/></w:font>').join('')
    + '</w:fonts>');
  if (headerRel) {
    const headerBody = plan.headerTexts.length
      ? plan.headerTexts.map((t) => paraXml({ style: 'Header', text: t, opts })).join('')
      : paraXml({ style: 'Header', text: '', opts });
    parts.set('word/header1.xml', XML_DECL
      + `<w:hdr ${NS}>${headerBody}</w:hdr>`);
  }
  if (footerRel) {
    const footerText = plan.footerTexts.join(' · ');
    const runs = (footerText
      ? runXml(opts.includePageNumber ? `${footerText} · ` : footerText, opts) : '')
      + (opts.includePageNumber ? fieldXml('PAGE', runXml('1', opts)) : '');
    parts.set('word/footer1.xml', XML_DECL + `<w:ftr ${NS}>`
      + `<w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr>${runs}</w:p>`
      + '</w:ftr>');
  }
  if (footnotesRel) {
    const sep = '<w:footnote w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>'
      + '<w:footnote w:type="continuationSeparator" w:id="-1"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>';
    parts.set('word/footnotes.xml', XML_DECL + `<w:footnotes ${NS}>${sep}`
      + plan.footnotes.map((f) => `<w:footnote w:id="${f.id}">`
        + paraXml({ style: 'FootnoteText', text: f.text, opts }) + '</w:footnote>').join('')
      + '</w:footnotes>');
  }
  media.forEach((m) => parts.set(`word/media/${m.name}`, m.data));
  const now = new Date().toISOString();
  parts.set('docProps/core.xml', XML_DECL
    + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"'
    + ' xmlns:dc="http://purl.org/dc/elements/1.1/"'
    + ' xmlns:dcterms="http://purl.org/dc/terms/"'
    + ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    + `<dc:title>${esc(opts.title || 'VISION ADX OCR')}</dc:title>`
    + '<dc:creator>VISION ADX OCR (local)</dc:creator>'
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>`
    + `<dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>`
    + '</cp:coreProperties>');
  parts.set('docProps/app.xml', XML_DECL
    + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
    + '<Application>VISION ADX OCR</Application></Properties>');

  report.parts = [...parts.keys()];
  return { parts, plan, report };
}

/**
 * Generate a .docx using an injected JSZip constructor (vendor build).
 * Returns Blob in browsers / Uint8Array when options.output='uint8array'.
 */
export async function generateDocx(structure, options = {}) {
  const JSZip = options.JSZip || globalThis.JSZip;
  if (!JSZip) throw new Error('JSZip not available (vendor/zip/jszip.min.js)');
  const { parts, plan, report } = await buildDocxParts(structure, options);
  if (options.shouldCancel?.() || options.signal?.aborted) {
    const err = new Error('DOCX export cancelled');
    err.code = 'DOCX_CANCELLED';
    throw err;
  }
  const zip = new JSZip();
  for (const [name, data] of parts) zip.file(name, data);
  const output = options.output || (typeof Blob !== 'undefined' ? 'blob' : 'uint8array');
  const result = await zip.generateAsync(
    { type: output, compression: 'DEFLATE', mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    (meta) => options.onProgress?.({ phase: 'zip', percent: meta.percent }));
  return { blob: result, parts, plan, report };
}
