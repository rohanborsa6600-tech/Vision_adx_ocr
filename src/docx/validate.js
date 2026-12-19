// Phase 6 five-pass DOCX validation (local, zero dependencies).
// Pass 1 completeness: exported word sequence vs authoritative units
//   (structural whitespace = paragraph/cell/line boundaries; list
//   markers, TOC entries, placeholders, labels and the PAGE field are
//   structural and excluded by definition, listed in the report).
// Pass 2 Unicode: NFC, detached matra/combining marks, conjunct and
//   virama integrity; issues already present in the authoritative
//   (OCR/edited) text are OCR-side, new ones would be DOCX-side.
// Pass 3 structure: heading/paragraph/list/table/footnote/image/
//   page-break counts and order vs the export plan.
// Pass 4 package: XML well-formedness of every part, content-types
//   coverage, relationship targets exist.
// Pass 5 rendering compatibility: filled by an actual renderer when
//   available (LibreOffice headless in scripts/docx-check.mjs);
//   otherwise reported as unverified — never claimed.

import { authoritativeUnits, normWs, tokens } from './docx.js';
import { validateDevanagari } from '../core/unicode.js';

const unesc = (s) => String(s)
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Minimal XML well-formedness checker (elements, attributes, entities,
// declarations/comments/CDATA). Not a full parser; LibreOffice/Word
// remain the authoritative renderers.
export function checkXmlWellFormed(xml) {
  const s = String(xml);
  const stack = [];
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    const text = lt < 0 ? s.slice(i) : s.slice(i, lt);
    const badEntity = text.match(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/);
    if (badEntity) return { ok: false, error: `bad entity at ${i}` };
    if (lt < 0) break;
    if (s.startsWith('<!--', lt)) {
      const end = s.indexOf('-->', lt);
      if (end < 0) return { ok: false, error: 'unclosed comment' };
      i = end + 3; continue;
    }
    if (s.startsWith('<![CDATA[', lt)) {
      const end = s.indexOf(']]>', lt);
      if (end < 0) return { ok: false, error: 'unclosed CDATA' };
      i = end + 3; continue;
    }
    if (s.startsWith('<?', lt)) {
      const end = s.indexOf('?>', lt);
      if (end < 0) return { ok: false, error: 'unclosed PI' };
      i = end + 2; continue;
    }
    const gt = s.indexOf('>', lt);
    if (gt < 0) return { ok: false, error: 'unclosed tag' };
    const inner = s.slice(lt + 1, gt);
    if (inner.startsWith('!')) { i = gt + 1; continue; }
    const closing = inner.startsWith('/');
    const selfClosing = inner.endsWith('/');
    const name = inner.replace(/^\//, '').split(/[\s/]/)[0];
    if (!name) return { ok: false, error: `empty tag at ${lt}` };
    if (closing) {
      if (stack.pop() !== name) return { ok: false, error: `mismatched </${name}>` };
    } else if (!selfClosing) stack.push(name);
    i = gt + 1;
  }
  return stack.length
    ? { ok: false, error: `unclosed <${stack[stack.length - 1]}>` }
    : { ok: true };
}

// Extract paragraphs (style + text) from a wordprocessingML part.
// Field instructions and PAGE-field results are marked, TOC-styled
// paragraphs and known structural paragraphs are flagged.
export function extractParagraphs(xml) {
  const paras = [];
  const re = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>|<w:p\/>/g;
  let m;
  while ((m = re.exec(String(xml)))) {
    const inner = m[1] || '';
    const style = inner.match(/<w:pStyle w:val="([^"]+)"/)?.[1] || null;
    // A line break separates words exactly like whitespace; a tab
    // element is the tab character it replaced.
    const withBreaks = inner.replace(/<w:br\/>/g, '<w:t> </w:t>')
      .replace(/<w:tab\/>/g, '<w:t>\t</w:t>');
    const texts = [...withBreaks.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
      .map((t) => unesc(t[1]));
    const breaks = (inner.match(/<w:br\/>/g) || []).length;
    paras.push({
      style, text: texts.join(''), breaks,
      pageBreak: /<w:br w:type="page"\/>/.test(inner),
      field: inner.match(/<w:instrText[^>]*>([\s\S]*?)<\/w:instrText>/)?.[1]?.trim() || null,
      footnoteRef: /<w:footnoteReference/.test(inner),
      image: /<a:blip/.test(inner),
      numId: inner.match(/<w:numId w:val="(\d+)"/)?.[1] || null,
    });
  }
  return paras;
}

const STRUCTURAL_RE = [
  /^\[चित्र \/ Illustration/,
  /^अवर्गीकृत मजकूर \(unassigned\)/,
];

export function extractExportedText(parts) {
  const get = (n) => {
    const v = parts instanceof Map ? parts.get(n) : parts[n];
    return typeof v === 'string' ? v : '';
  };
  const doc = extractParagraphs(get('word/document.xml'));
  const structural = [];
  const bodyParas = [];
  let tocHeadingSkipped = false;
  for (const p of doc) {
    if (p.style && /^TOC\d$/.test(p.style)) { structural.push(p); continue; }
    if (!tocHeadingSkipped && p.style === 'TOCHeading'
        && normWs(p.text) === 'अनुक्रमणिका'
        && doc.some((q) => q.field && q.field.startsWith('TOC'))) {
      tocHeadingSkipped = true; structural.push(p); continue;
    }
    if (STRUCTURAL_RE.some((r) => r.test(normWs(p.text)))) {
      structural.push(p); continue;
    }
    bodyParas.push(p);
  }
  const footnotes = extractParagraphs(get('word/footnotes.xml'))
    .filter((p) => normWs(p.text));
  const header = extractParagraphs(get('word/header1.xml'))
    .filter((p) => normWs(p.text));
  const footer = extractParagraphs(get('word/footer1.xml'))
    .filter((p) => normWs(p.text))
    // Footer paragraph carries the PAGE field result ("1"); strip a
    // trailing standalone field-result number from the text check.
    .map((p) => (p.field === 'PAGE'
      ? { ...p, text: p.text.replace(/\s*·?\s*\d+\s*$/, '') } : p))
    .filter((p) => normWs(p.text));
  return { doc, bodyParas, footnotes, header, footer, structural };
}

function multisetDiff(expected, actual) {
  const bag = new Map();
  expected.forEach((t) => bag.set(t, (bag.get(t) || 0) + 1));
  const extra = [];
  actual.forEach((t) => {
    if (bag.get(t) > 0) bag.set(t, bag.get(t) - 1);
    else extra.push(t);
  });
  const missing = [];
  bag.forEach((n, t) => { for (let i = 0; i < n; i++) missing.push(t); });
  return { missing, extra };
}

export function validateDocx(parts, plan, rendering = null) {
  const units = authoritativeUnits(plan);
  const expectedText = units.map((u) => u.text).join('\n');
  const expectedTokens = tokens(expectedText);
  const ex = extractExportedText(parts);
  // Exported order: header, footer, body, footnotes. Authoritative
  // units use the same grouping (title/subtitle first in body).
  const exportedParas = [...ex.header, ...ex.footer, ...ex.bodyParas, ...ex.footnotes];
  // Title/subtitle are body paragraphs but precede header in units;
  // compare as token multiset + body sequence separately.
  const exportedTokens = tokens(exportedParas.map((p) => p.text).join('\n'));
  const { missing, extra } = multisetDiff(expectedTokens, exportedTokens);
  const hasHeaderPart = Boolean(parts instanceof Map
    ? parts.get('word/header1.xml') : parts['word/header1.xml']);
  const bodyExpected = units
    .filter((u) => u.kind !== 'footnote'
      && (!hasHeaderPart || !['header', 'footer'].includes(u.kind)))
    .map((u) => u.text).join('\n');
  const bodyActual = ex.bodyParas.map((p) => p.text).join('\n');
  const sequenceOk = normWs(bodyExpected) === normWs(bodyActual);

  // Character-level completeness (code points, whitespace collapsed
  // to single spaces on both sides): catches within-token loss,
  // duplication and alteration that a token count alone would hide.
  const charSeq = (t) => [...normWs(t)];
  const expectedChars = charSeq(expectedText);
  const exportedChars = charSeq(exportedParas.map((p) => p.text).join('\n'));
  const charDiff = multisetDiff(expectedChars, exportedChars);
  const pass1 = {
    name: 'completeness',
    ok: missing.length === 0 && extra.length === 0 && sequenceOk
      && charDiff.missing.length === 0 && charDiff.extra.length === 0,
    expectedTokens: expectedTokens.length,
    exportedTokens: exportedTokens.length,
    missing: missing.slice(0, 20), extra: extra.slice(0, 20),
    missingCount: missing.length, extraCount: extra.length,
    expectedChars: expectedChars.length,
    exportedChars: exportedChars.length,
    charMissingCount: charDiff.missing.length,
    charExtraCount: charDiff.extra.length,
    charMissing: charDiff.missing.slice(0, 20),
    charExtra: charDiff.extra.slice(0, 20),
    bodySequenceOk: sequenceOk,
    structuralExcluded: ex.structural.length,
  };

  const exportedText = exportedParas.map((p) => p.text).join('\n');
  const authIssues = validateDevanagari(expectedText).issues;
  const expIssues = validateDevanagari(exportedText).issues;
  const conjuncts = (t) => (t.match(/\u094D[\u0915-\u0939]/gu) || []).length;
  // Count on NFC both sides: precomposed nukta letters (e.g. U+0958)
  // canonically decompose to base + U+093C under NFC.
  const count = (t, re) => (t.normalize('NFC').match(re) || []).length;
  const pass2 = {
    name: 'unicode',
    ok: exportedText === exportedText.normalize('NFC')
      && expIssues.length <= authIssues.length
      && count(exportedText, /\u200D/gu) === count(expectedText, /\u200D/gu)
      && count(exportedText, /\u200C/gu) === count(expectedText, /\u200C/gu)
      && count(exportedText, /\u093C/gu) === count(expectedText, /\u093C/gu),
    nfc: exportedText === exportedText.normalize('NFC'),
    authoritativeIssues: authIssues.length,
    exportedIssues: expIssues.length,
    newIssuesIntroduced: Math.max(0, expIssues.length - authIssues.length),
    conjunctsAuthoritative: conjuncts(expectedText),
    conjunctsExported: conjuncts(exportedText),
    zwjAuthoritative: count(expectedText, /\u200D/gu),
    zwjExported: count(exportedText, /\u200D/gu),
    zwnjAuthoritative: count(expectedText, /\u200C/gu),
    zwnjExported: count(exportedText, /\u200C/gu),
    nuktaAuthoritative: count(expectedText, /\u093C/gu),
    nuktaExported: count(exportedText, /\u093C/gu),
    note: 'pre-existing issues are OCR/edited-text side, not DOCX-side',
  };

  const countStyle = (re) => ex.doc.filter((p) => p.style && re.test(p.style)).length;
  // TOC heading uses TOCHeading style, not Heading1, so it is not
  // counted here and cannot list itself after a field update.
  const expectedHeadings = plan.outline.length;
  const pass3 = {
    name: 'structure',
    headings: countStyle(/^Heading\d$/), expectedHeadings,
    title: countStyle(/^Title$/), subtitle: countStyle(/^Subtitle$/),
    listItems: ex.doc.filter((p) => p.numId).length,
    expectedListItems: units.filter((u) => u.kind === 'list-item').length,
    tables: (parts instanceof Map ? parts.get('word/document.xml') || '' : '')
      .split('<w:tbl>').length - 1,
    expectedTables: plan.pages.reduce((n, p) =>
      n + p.blocks.filter((b) => b.type === 'table').length, 0),
    footnotes: ex.footnotes.length, expectedFootnotes: plan.footnotes.length,
    images: ex.doc.filter((p) => p.image).length,
    pageBreaks: ex.doc.filter((p) => p.pageBreak).length,
    expectedPageBreaks: Math.max(0, plan.pages.length - 1),
    tocField: ex.doc.some((p) => p.field && p.field.startsWith('TOC')),
    pageField: extractParagraphs(
      parts instanceof Map ? parts.get('word/footer1.xml') || '' : '')
      .some((p) => p.field === 'PAGE'),
  };
  pass3.ok = pass3.headings + pass3.title >= plan.outline.length
    && pass3.listItems === pass3.expectedListItems
    && pass3.tables === pass3.expectedTables
    && pass3.footnotes === pass3.expectedFootnotes
    && pass3.pageBreaks === pass3.expectedPageBreaks;

  const partNames = parts instanceof Map ? [...parts.keys()] : Object.keys(parts);
  const xmlResults = partNames.filter((n) => n.endsWith('.xml') || n.endsWith('.rels'))
    .map((n) => ({ part: n, ...checkXmlWellFormed(
      parts instanceof Map ? parts.get(n) : parts[n]) }));
  const contentTypes = parts instanceof Map
    ? parts.get('[Content_Types].xml') || '' : '';
  const relsXml = parts instanceof Map
    ? parts.get('word/_rels/document.xml.rels') || '' : '';
  const relTargets = [...relsXml.matchAll(/Target="([^"]+)"/g)].map((m) => m[1]);
  const missingTargets = relTargets
    .filter((t) => !partNames.includes(`word/${t}`));
  const uncovered = partNames.filter((n) => n !== '[Content_Types].xml'
    && !n.endsWith('.rels')
    && !contentTypes.includes(`PartName="/${n}"`)
    && !new RegExp(`Extension="${n.split('.').pop()}"`).test(contentTypes));
  // Reference integrity: every numId / footnoteReference / style /
  // relationship id used in the document must resolve, and rel ids
  // must be unique. Dangling references are a Word-repair trigger
  // that well-formedness alone cannot see.
  const part = (n) => (parts instanceof Map ? parts.get(n) || '' : parts[n] || '');
  const documentXml = part('word/document.xml');
  const definedNums = new Set([...part('word/numbering.xml')
    .matchAll(/<w:num w:numId="(\d+)"/g)].map((m) => m[1]));
  const usedNums = [...documentXml.matchAll(/<w:numId w:val="(\d+)"/g)]
    .map((m) => m[1]);
  const danglingNumIds = [...new Set(usedNums.filter((id) => !definedNums.has(id)))];
  const definedFootnotes = new Set([...part('word/footnotes.xml')
    .matchAll(/<w:footnote[^>]* w:id="(-?\d+)"/g)].map((m) => m[1]));
  const usedFootnotes = [...documentXml
    .matchAll(/<w:footnoteReference w:id="(-?\d+)"/g)].map((m) => m[1]);
  const danglingFootnoteIds = [...new Set(
    usedFootnotes.filter((id) => !definedFootnotes.has(id)))];
  const definedStyles = new Set([...part('word/styles.xml')
    .matchAll(/w:styleId="([^"]+)"/g)].map((m) => m[1]));
  const usedStyles = [...(documentXml + part('word/footnotes.xml')
    + part('word/header1.xml') + part('word/footer1.xml'))
    .matchAll(/<w:(?:pStyle|rStyle) w:val="([^"]+)"/g)].map((m) => m[1]);
  const danglingStyles = [...new Set(usedStyles.filter((s) => !definedStyles.has(s)))];
  const relIds = [...relsXml.matchAll(/Id="(rId\d+)"/g)].map((m) => m[1]);
  const duplicateRelIds = [...new Set(
    relIds.filter((id, i) => relIds.indexOf(id) !== i))];
  const usedRelIds = [...documentXml
    .matchAll(/r:(?:embed|id)="(rId\d+)"/g)].map((m) => m[1]);
  const danglingRelIds = [...new Set(usedRelIds.filter((id) => !relIds.includes(id)))];
  const pass4 = {
    name: 'package',
    ok: xmlResults.every((r) => r.ok) && !missingTargets.length && !uncovered.length
      && !danglingNumIds.length && !danglingFootnoteIds.length
      && !danglingStyles.length && !duplicateRelIds.length
      && !danglingRelIds.length,
    xmlParts: xmlResults.length,
    xmlFailures: xmlResults.filter((r) => !r.ok),
    missingRelTargets: missingTargets,
    uncoveredParts: uncovered,
    danglingNumIds, danglingFootnoteIds, danglingStyles,
    duplicateRelIds, danglingRelIds,
    parts: partNames,
  };

  const pass5 = rendering
    ? { name: 'rendering', verified: true, ...rendering }
    : {
      name: 'rendering', verified: false,
      note: 'no renderer run in this environment; LibreOffice/Word/'
        + 'Pages compatibility unverified for this export',
    };

  const passes = [pass1, pass2, pass3, pass4, pass5];
  return {
    ok: pass1.ok && pass2.ok && pass3.ok && pass4.ok,
    passes,
    summary: `completeness ${pass1.exportedTokens}/${pass1.expectedTokens} tokens`
      + ` (missing ${pass1.missingCount}, extra ${pass1.extraCount}), `
      + `${pass1.exportedChars}/${pass1.expectedChars} chars `
      + `(missing ${pass1.charMissingCount}, extra ${pass1.charExtraCount}); `
      + `unicode NFC=${pass2.nfc} new-issues=${pass2.newIssuesIntroduced}; `
      + `structure headings=${pass3.headings} lists=${pass3.listItems} `
      + `tables=${pass3.tables} footnotes=${pass3.footnotes} `
      + `images=${pass3.images} page-breaks=${pass3.pageBreaks}; `
      + `package xml=${pass4.xmlParts} ok=${pass4.ok}; `
      + `rendering ${pass5.verified ? 'verified' : 'unverified'}`,
  };
}
