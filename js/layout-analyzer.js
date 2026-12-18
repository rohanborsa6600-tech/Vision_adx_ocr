/**
 * layout-analyzer.js (v3.0 - Option A Core Engine)
 * Converts OCR bounding-box geometry + words into a Structured Editable Word Document Model:
 * - Page geometry & margins (twips)
 * - Headings / Subheadings (from relative font height & centering)
 * - Paragraphs with alignment (left/center/right/both), first-line indent, and spacing
 * - Editable word runs (bold / italic / font size)
 * - Native editable Tables (detected from multi-row horizontal column gaps)
 * - Inline figures merged in vertical reading order
 * - Transparent per-page comparison & fidelity report
 */

window.LayoutAnalyzer = {
  sourceText(ocr) {
    if (ocr.text?.trim()) return ocr.text;
    for (const entries of [ocr.blocks, ocr.paragraphs, ocr.lines, ocr.words]) {
      const text = (entries || []).map(entry => entry?.text).filter(Boolean)
        .join(entries === ocr.words ? " " : "\n");
      if (text.trim()) return text;
    }
    return ocr.text || "";
  },

  /**
   * Builds a structured editable page model from OCR output + rendered page metadata
   */
  analyzePage(ocrResult, pageMeta, extractedFigures = []) {
    const widthPx = pageMeta.widthPx || 1600;
    const heightPx = pageMeta.heightPx || 2260;
    const pageWidthPt = pageMeta.pageWidthPt || 595.28;
    const pageHeightPt = pageMeta.pageHeightPt || 841.89;
    const pxPerPt = widthPx / pageWidthPt;

    const lines = (ocrResult.lines || []).filter(line => line?.text?.trim());
    const rawText = this.sourceText(ocrResult);
    const confidence = rawText.trim() && Number.isFinite(ocrResult.confidence)
      ? ocrResult.confidence : null;
    const hasBox = entry => {
      const box = entry?.bbox;
      return box && [box.x0, box.x1, box.y0, box.y1].every(Number.isFinite) &&
        box.x1 > box.x0 && box.y1 > box.y0;
    };
    const figures = extractedFigures.map(fig => {
      const inches = Math.min(5.8, Math.max(0.8, fig.widthPx / pxPerPt / 72));
      return {
        type: "image", y0: fig.bbox.y0, y1: fig.bbox.y1, dataUrl: fig.dataUrl, blob: fig.blob,
        widthEmu: Math.round(inches * 914400),
        heightEmu: Math.round(inches * fig.heightPx / Math.max(1, fig.widthPx) * 914400),
        align: "center"
      };
    });

    // Never interpret raw OCR as markup, even when a line starts with # or |.
    const fallback = () => {
      const paragraphs = this.literalParagraphs(rawText);
      const warning = rawText.trim()
        ? "मांडणी अपूर्ण आहे. मूळ OCR मजकूर जतन केला आहे."
        : pageMeta.isBlank ? "पूर्ण पांढरे पान." : "मजकूर सापडला नाही. मूळ पान तपासा व पुन्हा प्रयत्न करा.";
      return {
        pageWidthTwips: Math.round(pageWidthPt * 20),
        pageHeightTwips: Math.round(pageHeightPt * 20),
        margins: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
        elements: [...paragraphs, ...figures],
        plainText: rawText,
        literal: true,
        report: {
          headings: 0, paragraphs: paragraphs.length, tables: 0, figures: figures.length,
          wordCount: (rawText.match(/\S+/g) || []).length,
          avgConfidence: confidence, bodyFontPt: 12,
          marginsInches: { top: 0.79, right: 0.79, bottom: 0.79, left: 0.79 },
          warnings: [warning]
        }
      };
    };
    if (!lines.length || !lines.every(hasBox)) return fallback();
    const rawLines = lines.map(line => {
      const words = (line.words || []).filter(word => word?.text?.trim());
      return { ...line, words: words.every(hasBox) ? words : [] };
    });

    // 1. Estimate page content bounding box & margins
    let minX = widthPx, maxX = 0, minY = heightPx, maxY = 0;
    const lineHeights = [];
    let lowConfWords = 0;
    let totalWords = 0;

    rawLines.forEach((ln) => {
      const b = ln.bbox;
      if (b.x0 < minX) minX = b.x0;
      if (b.x1 > maxX) maxX = b.x1;
      if (b.y0 < minY) minY = b.y0;
      if (b.y1 > maxY) maxY = b.y1;
      const h = Math.max(8, b.y1 - b.y0);
      lineHeights.push(h);

      (ln.words || []).forEach((w) => {
        if (w && w.text && w.text.trim()) {
          totalWords++;
          if (typeof w.confidence === "number" && w.confidence < 75) {
            lowConfWords++;
          }
        }
      });
    });

    const clampTwips = (val, minT, maxT) => Math.max(minT, Math.min(maxT, Math.round(val)));
    const leftMarginTwips = clampTwips((minX / pxPerPt) * 20, 540, 2160);
    const rightMarginTwips = clampTwips(((widthPx - maxX) / pxPerPt) * 20, 540, 2160);
    const topMarginTwips = clampTwips((minY / pxPerPt) * 20, 540, 2160);
    const bottomMarginTwips = clampTwips(((heightPx - maxY) / pxPerPt) * 20, 540, 2160);

    const contentWidthPx = Math.max(100, maxX - minX);
    const contentWidthTwips = Math.max(
      4000,
      Math.round(pageWidthPt * 20) - leftMarginTwips - rightMarginTwips
    );

    // 2. Median body line height -> estimate body font size in points
    lineHeights.sort((a, b) => a - b);
    const medianLineHeightPx =
      lineHeights.length > 0 ? lineHeights[Math.floor(lineHeights.length / 2)] : 24;
    const rawBodyPt = (medianLineHeightPx / pxPerPt) * 0.78;
    const bodyFontPt = Math.max(9, Math.min(16, Math.round(rawBodyPt * 2) / 2));

    // 3. Detect multi-column layout warning (horizontal overlap check)
    const warnings = [];
    let multiColLinePairs = 0;
    const sortedLines = [...rawLines].sort((a, b) => a.bbox.y0 - b.bbox.y0);
    for (let i = 1; i < sortedLines.length; i++) {
      const prev = sortedLines[i - 1].bbox;
      const curr = sortedLines[i].bbox;
      const yOverlap = Math.min(prev.y1, curr.y1) - Math.max(prev.y0, curr.y0);
      const minH = Math.min(prev.y1 - prev.y0, curr.y1 - curr.y0);
      const xGap = Math.max(curr.x0 - prev.x1, prev.x0 - curr.x1);
      if (yOverlap > minH * 0.45 && xGap > medianLineHeightPx * 1.6) {
        multiColLinePairs++;
      }
    }
    if (multiColLinePairs >= 3) {
      warnings.push(
        "दोन कॉलम किंवा तक्त्यासारखी आडवी रचना आढळली — पूर्ण Editable Word साठी टेबल किंवा क्रमानुसार पॅराग्राफमध्ये रूपांतरित केले आहे."
      );
    }

    // 4. Group lines into visual rows (by Y overlap) to detect native Tables vs Paragraphs
    const visualRows = [];
    sortedLines.forEach((ln) => {
      const h = Math.max(8, ln.bbox.y1 - ln.bbox.y0);
      const midY = (ln.bbox.y0 + ln.bbox.y1) / 2;
      const lastRow = visualRows[visualRows.length - 1];
      if (lastRow && Math.abs(midY - lastRow.midY) < h * 0.55) {
        lastRow.lines.push(ln);
        lastRow.y0 = Math.min(lastRow.y0, ln.bbox.y0);
        lastRow.y1 = Math.max(lastRow.y1, ln.bbox.y1);
      } else {
        visualRows.push({
          midY,
          y0: ln.bbox.y0,
          y1: ln.bbox.y1,
          lines: [ln]
        });
      }
    });

    // Split each visual row into horizontal cells if large internal word gaps exist
    const rowCells = visualRows.map((row) => {
      const allWords = [];
      row.lines.forEach((ln) => {
        if (ln.words && ln.words.length > 0) {
          ln.words.forEach((w) => {
            if (w.text && w.text.trim()) allWords.push(w);
          });
        } else {
          allWords.push({
            text: ln.text.trim(),
            bbox: ln.bbox,
            confidence: ln.confidence || 85
          });
        }
      });
      allWords.sort((a, b) => a.bbox.x0 - b.bbox.x0);

      const cells = [];
      const colGapThreshold = ocrResult.review?.kind === "table"
        ? Math.max(medianLineHeightPx * 1.25, contentWidthPx * 0.035)
        : Math.max(medianLineHeightPx * 2.2, contentWidthPx * 0.06);

      allWords.forEach((w) => {
        const lastCell = cells[cells.length - 1];
        if (!lastCell || w.bbox.x0 - lastCell.x1 > colGapThreshold) {
          cells.push({
            x0: w.bbox.x0,
            x1: w.bbox.x1,
            words: [w]
          });
        } else {
          lastCell.x1 = Math.max(lastCell.x1, w.bbox.x1);
          lastCell.words.push(w);
        }
      });

      return {
        y0: row.y0,
        y1: row.y1,
        height: Math.max(8, row.y1 - row.y0),
        cells,
        rawLines: row.lines
      };
    });

    // 5. Partition visual rows into Tables (2+ consecutive rows with >= 2 columns) and Paragraph blocks
    const elements = [];
    let i = 0;
    let headingCount = 0;
    let paraCount = 0;
    let tableCount = 0;

    while (i < rowCells.length) {
      // Check if starting a table block (at least 2 consecutive multi-cell rows)
      if (
        rowCells[i].cells.length >= 2 &&
        i + 1 < rowCells.length &&
        rowCells[i + 1].cells.length >= 2
      ) {
        const tableRows = [];
        const startY = rowCells[i].y0;
        let maxCols = 0;

        while (i < rowCells.length && rowCells[i].cells.length >= 2) {
          maxCols = Math.max(maxCols, rowCells[i].cells.length);
          tableRows.push(rowCells[i]);
          i++;
        }

        // Align to the most complete row. A missing middle value must not move
        // the following cells to the left. Match monotonically, without dropping text.
        const anchors = tableRows.find(row => row.cells.length === maxCols).cells;
        const gridRows = tableRows.map((tr) => {
          const aligned = new Array(maxCols);
          let next = 0;
          tr.cells.forEach((cell, index) => {
            const limit = maxCols - (tr.cells.length - index);
            while (next < limit && Math.abs(anchors[next + 1].x0 - cell.x0) <
              Math.abs(anchors[next].x0 - cell.x0)) next++;
            aligned[next++] = cell;
          });
          const rowArr = [];
          for (let c = 0; c < maxCols; c++) {
            const cell = aligned[c];
            const txt = cell
              ? cell.words.map((w) => w.text).join(" ")
              : "";
            rowArr.push({
              text: txt,
              bold: tr === tableRows[0] // First row as header bold hint
            });
          }
          return rowArr;
        });

        const colWidth = Math.floor(contentWidthTwips / maxCols);
        elements.push({
          type: "table",
          y0: startY,
          y1: tableRows[tableRows.length - 1].y1,
          colWidthsTwips: new Array(maxCols).fill(colWidth),
          rows: gridRows
        });
        tableCount++;
        continue;
      }

      // Single-column text row -> merge into heading or paragraph
      const row = rowCells[i];
      const lineObj = row.rawLines[0];
      const lineText = row.cells.map((c) => c.words.map((w) => w.text).join(" ")).join("  ");

      const x0 = row.cells[0] ? row.cells[0].x0 : minX;
      const x1 = row.cells[row.cells.length - 1] ? row.cells[row.cells.length - 1].x1 : maxX;
      const lineW = x1 - x0;
      const leftGap = x0 - minX;
      const rightGap = maxX - x1;

      // Alignment heuristic
      let align = "left";
      if (lineW < contentWidthPx * 0.78 && Math.abs(leftGap - rightGap) < contentWidthPx * 0.08) {
        align = "center";
      } else if (lineW < contentWidthPx * 0.65 && rightGap < contentWidthPx * 0.06 && leftGap > contentWidthPx * 0.25) {
        align = "right";
      }

      // Heading heuristic
      const heightRatio = row.height / medianLineHeightPx;
      let style = "Normal";
      let fontPt = bodyFontPt;
      let isHeadingBold = false;

      if (heightRatio >= 1.38 && lineText.length <= 120) {
        style = "Heading1";
        fontPt = Math.min(24, Math.round(bodyFontPt * 1.45));
        isHeadingBold = true;
      } else if ((heightRatio >= 1.18 || align === "center") && lineText.length <= 95 && (i === 0 || row.y0 - rowCells[i - 1].y1 > medianLineHeightPx * 0.65)) {
        style = "Heading2";
        fontPt = Math.min(18, Math.round(bodyFontPt * 1.2));
        isHeadingBold = true;
      }

      // Build word-level runs preserving bold / italic flags where OCR provides them
      const runs = [];
      row.cells.forEach((cell, cIdx) => {
        cell.words.forEach((w, wIdx) => {
          const t = w.text;
          if (!t) return;
          const prefix = wIdx === 0 && cIdx === 0 ? "" : " ";
          const bold = isHeadingBold || Boolean(w.is_bold);
          const italic = Boolean(w.is_italic);
          const lastRun = runs[runs.length - 1];
          if (lastRun && lastRun.bold === bold && lastRun.italic === italic) {
            lastRun.text += prefix + t;
          } else {
            runs.push({ text: prefix + t, bold, italic });
          }
        });
      });

      const prevEl = elements[elements.length - 1];
      const verticalGapPx = prevEl ? row.y0 - prevEl.y1 : 0;

      // Decide whether to merge with previous Normal paragraph or start a new paragraph
      const canMergeWithPrev =
        style === "Normal" &&
        prevEl &&
        prevEl.type === "paragraph" &&
        prevEl.style === "Normal" &&
        align === "left" &&
        prevEl.align !== "center" &&
        verticalGapPx >= -4 &&
        verticalGapPx < medianLineHeightPx * 0.72 &&
        leftGap < medianLineHeightPx * 1.4 &&
        prevEl.lastLineWidthRatio > 0.72;

      if (canMergeWithPrev) {
        // Add space and append runs
        if (runs.length > 0) {
          runs[0].text = " " + runs[0].text;
          runs.forEach((r) => {
            const lr = prevEl.runs[prevEl.runs.length - 1];
            if (lr && lr.bold === r.bold && lr.italic === r.italic) {
              lr.text += r.text;
            } else {
              prevEl.runs.push(r);
            }
          });
        }
        prevEl.y1 = row.y1;
        prevEl.lastLineWidthRatio = lineW / contentWidthPx;
        if (prevEl.lineCount >= 2 && lineW / contentWidthPx > 0.88) {
          prevEl.align = "both"; // Justified multi-line body paragraph
        }
        prevEl.lineCount++;
      } else {
        const spaceBeforeTwips = prevEl
          ? clampTwips(((row.y0 - prevEl.y1) / pxPerPt) * 20, 60, 480)
          : 0;
        const firstLineIndentTwips =
          style === "Normal" && align === "left" && leftGap > medianLineHeightPx * 1.4
            ? clampTwips((leftGap / pxPerPt) * 20, 240, 1440)
            : 0;

        elements.push({
          type: "paragraph",
          style,
          align,
          fontPt,
          spaceBeforeTwips,
          spaceAfterTwips: style === "Normal" ? 120 : 160,
          firstLineIndentTwips,
          y0: row.y0,
          y1: row.y1,
          lineCount: 1,
          lastLineWidthRatio: lineW / contentWidthPx,
          runs: runs.length > 0 ? runs : [{ text: lineText, bold: isHeadingBold, italic: false }]
        });
        if (style === "Normal") paraCount++;
        else headingCount++;
      }

      i++;
    }

    // 6. Merge extracted figures into reading order by Y coordinate
    elements.push(...figures);
    elements.sort((a, b) => a.y0 - b.y0);
    // Check reading order and content independently of the editor's markup.
    const reconstructed = elements.filter(el => el.type !== "image").map(el =>
      el.type === "table" ? el.rows.flat().map(cell => cell.text).join(" ") :
        el.runs.map(run => run.text).join("")
    ).join(" ");
    const tokens = text => text.trim().replace(/\s+/g, " ");
    if (tokens(reconstructed) !== tokens(rawText)) return fallback();

    // Build editable plain text representation for Live Editor
    const plainLines = elements.map((el) => {
      if (el.type === "paragraph") {
        const prefix = el.style === "Heading1" ? "# " : el.style === "Heading2" ? "## " : "";
        return prefix + el.runs.map((r) => r.text).join("");
      }
      if (el.type === "table") {
        return el.rows.map((r) => "| " + r.map((c) => c.text).join(" | ") + " |").join("\n");
      }
      if (el.type === "image") {
        return "[चित्र / आकृती — DOCX मध्ये मूळ जागी समाविष्ट]";
      }
      return "";
    });

    if (lowConfWords > 0) {
      warnings.push(
        `या पानावरील ${lowConfWords} शब्दांचा OCR कॉन्फिडन्स ७५% पेक्षा कमी आहे — कृपया मूळ इमेजशी तुलना करून तपासा.`
      );
    }
    if (tableCount > 0) {
      warnings.push(
        `${tableCount} तक्ता (Table) ओळखून Editable Word Table मध्ये रूपांतरित केला आहे — कॉलम रुंदी Word मध्ये सहज समायोजित करता येईल.`
      );
    }

    return {
      pageWidthTwips: Math.round(pageWidthPt * 20),
      pageHeightTwips: Math.round(pageHeightPt * 20),
      margins: {
        top: topMarginTwips,
        right: rightMarginTwips,
        bottom: bottomMarginTwips,
        left: leftMarginTwips
      },
      elements,
      plainText: plainLines.join("\n\n"),
      report: {
        headings: headingCount,
        paragraphs: paraCount,
        tables: tableCount,
        figures: extractedFigures.length,
        wordCount: totalWords,
        avgConfidence: confidence,
        bodyFontPt,
        marginsInches: {
          top: Number((topMarginTwips / 1440).toFixed(2)),
          right: Number((rightMarginTwips / 1440).toFixed(2)),
          bottom: Number((bottomMarginTwips / 1440).toFixed(2)),
          left: Number((leftMarginTwips / 1440).toFixed(2))
        },
        warnings
      }
    };
  },

  literalParagraphs(text) {
    if (!text) return [];
    // Each raw newline is already an explicit paragraph, including blank lines.
    // Extra 6 pt gaps can push the final page break onto a blank sheet in Writer.
    return text.split(/\r\n?|\n/).map(line => ({
      type: "paragraph", style: "Normal", align: "left", fontPt: 12, spaceAfterTwips: 40,
      runs: [{ text: line, bold: false, italic: false }]
    }));
  },

  syncUserEditsToElements(editedText, originalElements) {
    const blocks = (editedText || "").split(/\n{2,}/);
    const preservedImages = (originalElements || []).filter((e) => e.type === "image");
    let imgCursor = 0;

    const updated = [];

    blocks.forEach((rawBlock) => {
      const block = rawBlock.replace(/\r/g, "");
      if (!block.trim()) return;

      if (block.trim() === "[चित्र / आकृती — DOCX मध्ये मूळ जागी समाविष्ट]") {
        if (preservedImages[imgCursor]) {
          updated.push(preservedImages[imgCursor++]);
        }
        return;
      }

      // Markdown-style editable table lines (| col1 | col2 |)
      const lines = block.split("\n");
      if (lines.length >= 1 && lines.every((l) => l.trim().startsWith("|") && l.trim().endsWith("|"))) {
        const rows = lines.map((l, rIdx) => {
          const cells = l
            .trim()
            .slice(1, -1)
            .split("|")
            .map((c) => ({ text: c.trim(), bold: rIdx === 0 }));
          return cells;
        });
        const maxCols = Math.max(...rows.map((r) => r.length));
        rows.forEach((r) => {
          while (r.length < maxCols) r.push({ text: "", bold: false });
        });
        const colW = Math.floor(9600 / Math.max(1, maxCols));
        updated.push({
          type: "table",
          colWidthsTwips: new Array(maxCols).fill(colW),
          rows
        });
        return;
      }

      // Heading 1 / Heading 2 markers
      if (block.startsWith("# ")) {
        updated.push({
          type: "paragraph",
          style: "Heading1",
          align: "left",
          fontPt: 18,
          spaceBeforeTwips: 240,
          spaceAfterTwips: 160,
          firstLineIndentTwips: 0,
          runs: [{ text: block.slice(2), bold: true, italic: false }]
        });
        return;
      }
      if (block.startsWith("## ")) {
        updated.push({
          type: "paragraph",
          style: "Heading2",
          align: "left",
          fontPt: 14,
          spaceBeforeTwips: 180,
          spaceAfterTwips: 140,
          firstLineIndentTwips: 0,
          runs: [{ text: block.slice(3), bold: true, italic: false }]
        });
        return;
      }

      // Normal editable paragraph preserving exact spaces & internal line breaks
      updated.push({
        type: "paragraph",
        style: "Normal",
        align: "left",
        fontPt: 12,
        spaceBeforeTwips: 0,
        spaceAfterTwips: 120,
        firstLineIndentTwips: 0,
        runs: [{ text: block, bold: false, italic: false }]
      });
    });

    return updated;
  }
};
