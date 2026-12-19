/**
 * docx-builder.js (v3.0 - OPTION A: FULLY EDITABLE WORD DOCX)
 * Reconstructs native Microsoft Word & Apple Pages OpenXML elements:
 * - Native Headings (Heading1, Heading2) & Paragraphs (<w:p>) with alignment, spacing, indents
 * - Native Runs (<w:r>) with bold (<w:b/>), italic (<w:i/>), font size (<w:sz>, <w:szCs>)
 * - Native Editable Tables (<w:tbl>, <w:tblGrid>, <w:tr>, <w:tc>, borders, padding)
 * - Native Inline Figures (<w:drawing>) for cropped illustrations (NEVER full-page backgrounds!)
 * - XML escaping without changing Unicode normalization
 */

window.DocxBuilder = {
  sanitizeXmlText(str) {
    if (!str) return "";
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/u.test(str)) {
      throw new Error("मजकुरात XML मध्ये न चालणारे चिन्ह आहे. संपादकात तपासा.");
    }
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  },

  _base64ToUint8Array(dataUrl) {
    const base64 = dataUrl.split(",")[1] || "";
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  },

  _buildRunXml(run, fontPt) {
    const szHalfPt = Math.max(14, Math.min(72, Math.round((fontPt || 12) * 2)));
    const text = run.text || "";
    const lines = text.split(/\r?\n/);

    const rPr = [
      `<w:rFonts w:ascii="Noto Sans Devanagari" w:hAnsi="Noto Sans Devanagari" w:cs="Noto Sans Devanagari"/>`,
      run.bold ? `<w:b/><w:bCs/>` : "",
      run.italic ? `<w:i/><w:iCs/>` : "",
      `<w:sz w:val="${szHalfPt}"/><w:szCs w:val="${szHalfPt}"/>`,
      `<w:lang w:val="mr-IN" w:bidi="mr-IN"/>`
    ].join("");

    const parts = [];
    lines.forEach((ln, idx) => {
      const safe = this.sanitizeXmlText(ln);
      parts.push(`<w:t xml:space="preserve">${safe}</w:t>`);
      if (idx < lines.length - 1) parts.push(`<w:br/>`);
    });

    return `<w:r><w:rPr>${rPr}</w:rPr>${parts.join("")}</w:r>`;
  },

  _buildParagraphXml(el) {
    const pPrParts = [];
    if (el.style && el.style !== "Normal") {
      pPrParts.push(`<w:pStyle w:val="${this.sanitizeXmlText(String(el.style))}"/>`);
    }
    if (el.align && el.align !== "left") {
      pPrParts.push(`<w:jc w:val="${this.sanitizeXmlText(String(el.align))}"/>`);
    }
    const before = el.spaceBeforeTwips || 0;
    const after = el.spaceAfterTwips !== undefined ? el.spaceAfterTwips : 120;
    pPrParts.push(`<w:spacing w:before="${this.sanitizeXmlText(String(before))}" w:after="${this.sanitizeXmlText(String(after))}" w:line="276" w:lineRule="auto"/>`);

    if (el.firstLineIndentTwips && el.firstLineIndentTwips > 0) {
      pPrParts.push(`<w:ind w:firstLine="${this.sanitizeXmlText(String(el.firstLineIndentTwips))}"/>`);
    }

    const runsXml = (el.runs || []).map((r) => this._buildRunXml(r, el.fontPt || 12)).join("");
    return `<w:p><w:pPr>${pPrParts.join("")}</w:pPr>${runsXml}</w:p>`;
  },

  _buildTableXml(el) {
    const colWidths = el.colWidthsTwips || [];
    const gridCols = colWidths.map((w) => `<w:gridCol w:w="${this.sanitizeXmlText(String(w))}"/>`).join("");

    const rowsXml = (el.rows || [])
      .map((row) => {
        const cellsXml = row
          .map((cell, cIdx) => {
            const w = colWidths[cIdx] || 2400;
            const runXml = this._buildRunXml(
              { text: cell.text || "", bold: Boolean(cell.bold), italic: false },
              11
            );
            return `<w:tc><w:tcPr><w:tcW w:w="${this.sanitizeXmlText(String(w))}" w:type="dxa"/><w:tcMar><w:top w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tcMar></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="40"/></w:pPr>${runXml}</w:p></w:tc>`;
          })
          .join("");
        return `<w:tr>${cellsXml}</w:tr>`;
      })
      .join("");

    return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/><w:left w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/><w:right w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl>`;
  },

  _buildImageParagraphXml(rId, docPrId, widthEmu, heightEmu) {
    return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${this.sanitizeXmlText(String(widthEmu))}" cy="${this.sanitizeXmlText(String(heightEmu))}"/><wp:docPr id="${docPrId}" name="Figure ${docPrId}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="Figure${docPrId}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${this.sanitizeXmlText(String(widthEmu))}" cy="${this.sanitizeXmlText(String(heightEmu))}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  },

  /**
   * Accepts an array of structured page models (or plain strings for backward compatibility)
   */
  async buildDocxBlob(pagesInput) {
    if (!Array.isArray(pagesInput) || pagesInput.length === 0) {
      throw new Error("DOCX तयार करण्यासाठी किमान एक पान आवश्यक आहे.");
    }

    const zip = new JSZip();
    const wordFolder = zip.folder("word");
    const mediaFolder = wordFolder.folder("media");

    const imageRels = [];
    let imgCounter = 0;

    // Determine document page geometry from first structured page
    const firstModel = typeof pagesInput[0] === "object" ? pagesInput[0] : null;
    const pgW = firstModel && firstModel.pageWidthTwips ? firstModel.pageWidthTwips : 11906;
    const pgH = firstModel && firstModel.pageHeightTwips ? firstModel.pageHeightTwips : 16838;
    const margins = (firstModel && firstModel.margins) || {
      top: 1134,
      right: 1134,
      bottom: 1134,
      left: 1134
    };

    const bodyParts = [];

    for (const [pageIdx, pageEntry] of pagesInput.entries()) {
      if (pageIdx && pageIdx % 10 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      if (typeof pageEntry === "string") {
        // Backward-compatible plain string mode
        const lines = pageEntry.split(/\r?\n/);
        lines.forEach((line) => {
          if (line.length === 0) {
            bodyParts.push(`<w:p/>`);
          } else {
            bodyParts.push(
              this._buildParagraphXml({
                style: "Normal",
                align: "left",
                fontPt: 12,
                runs: [{ text: line, bold: false, italic: false }]
              })
            );
          }
        });
      } else if (pageEntry && Array.isArray(pageEntry.elements)) {
        pageEntry.elements.forEach((el) => {
          if (el.type === "paragraph") {
            bodyParts.push(this._buildParagraphXml(el));
          } else if (el.type === "table") {
            bodyParts.push(this._buildTableXml(el));
          } else if (el.type === "image" && (el.blob || el.dataUrl)) {
            imgCounter++;
            const rId = `rIdImg${imgCounter}`;
            const fileName = `image${imgCounter}.png`;
            // Stored entries with streamed ZIP data descriptors fail to open in Writer.
            mediaFolder.file(fileName, el.blob || this._base64ToUint8Array(el.dataUrl),
              { compression: "DEFLATE", compressionOptions: { level: 1 } });
            imageRels.push(
              `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fileName}"/>`
            );
            bodyParts.push(
              this._buildImageParagraphXml(
                rId,
                imgCounter,
                el.widthEmu || 3657600,
                el.heightEmu || 2286000
              )
            );
          }
        });
      }

      if (pageIdx < pagesInput.length - 1) {
        bodyParts.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
      }
    }

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${imageRels.join("\n  ")}
</Relationships>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Noto Sans Devanagari" w:hAnsi="Noto Sans Devanagari" w:cs="Noto Sans Devanagari"/>
        <w:sz w:val="24"/>
        <w:szCs w:val="24"/>
        <w:lang w:val="mr-IN" w:bidi="mr-IN"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="240" w:after="140"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="200" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>
  </w:style>
</w:styles>`;

    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParts.join("\n    ")}
    <w:sectPr>
      <w:pgSz w:w="${this.sanitizeXmlText(String(pgW))}" w:h="${this.sanitizeXmlText(String(pgH))}"/>
      <w:pgMar w:top="${this.sanitizeXmlText(String(margins.top))}" w:right="${this.sanitizeXmlText(String(margins.right))}" w:bottom="${this.sanitizeXmlText(String(margins.bottom))}" w:left="${this.sanitizeXmlText(String(margins.left))}"/>
    </w:sectPr>
  </w:body>
</w:document>`;

    zip.file("[Content_Types].xml", contentTypes);
    zip.folder("_rels").file(".rels", rels);
    wordFolder.file("document.xml", documentXml);
    wordFolder.file("styles.xml", stylesXml);
    wordFolder.folder("_rels").file("document.xml.rels", docRels);

    return await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
      streamFiles: true,
      compressionOptions: { level: 3 },
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });
  }
};
