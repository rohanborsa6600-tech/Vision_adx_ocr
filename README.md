# VISION ADX • Marathi PDF & Image OCR Studio (Option A — Fully Editable DOCX)

Online-Only GitHub Pages Web App that converts Marathi Devanagari & Shree-Dev7 PDFs/Images into **Option A: Fully Editable Native Microsoft Word & Apple Pages `.docx` Documents**.

## Option A Architecture Rules Enforced
1. **Image-First Processing:** Every PDF page is rendered to a high-DPI canvas (220/260/300 DPI) strictly as a temporary visual reference — **never embedded as a flattened page background**.
2. **Native Word Reconstruction (`js/layout-analyzer.js` + `js/docx-builder.js`):**
   - Reconstructs genuine editable `<w:p>` paragraphs, `Heading1` / `Heading2`, bold/italic `<w:r>` runs, alignment, indents, margins, spacing, and `<w:br w:type="page"/>` breaks.
   - Detects multi-column tabular grids and emits genuine editable `<w:tbl>` Word tables.
   - Extracts distinct partial-page non-text figures/illustrations (2%–52% area) as native inline `<w:drawing>` pictures.
3. **Per-Page Visual & Layout Comparison Report:** Every page reports Headings, Paragraphs, Tables, Figures, estimated font size, OCR confidence, and explicit layout warnings, exportable as JSON.
4. **Verified Shree-Dev7 Guard (`js/shree-dev-adapter.js`):** Never invents unverified character mappings; processes Shree-Dev7 PDFs visually via Image-First OCR until a verified table is registered.
5. **Online-Only (No Offline Service Worker Cache):** Actively unregisters stale Service Workers so GitHub Pages updates apply immediately.

## Deploy on GitHub Pages
1. Upload all files to your GitHub repository root.
2. Enable **Settings → Pages → Deploy from a branch** (`main` / `/ (root)`).
3. Open `/tests/test-runner.html` in your browser to run the 24 automated QA tests.

---
**MADE BY ADX**

## OCR review build
- PDF resolution is target DPI / 72, limited to 14 megapixels. Image input uses a separate resizing heuristic. Binarization is optional and defaults off.
- Only a fully white canvas skips OCR. Non-white pages without recognized text require review. Missing layout data falls back to plain OCR text.
- Check warnings and compare the original with the editor. JSON reports contain raw OCR text and may include sensitive document content. Keep them private.
- Incomplete or failed pages prevent DOCX export. Retry failed pages. Restored sessions lack original previews and figures. Export before closing the tab.
- The 24 checks use synthetic data. They passed under Node with simulated canvas/PDF APIs, JSZip and Python XML parsing. Browser, live Marathi recognition, iPad memory limits and Word pagination remain unverified. Confidence is a model estimate. To measure character and word error rates, compare representative scans against manually verified transcripts.

## Marathi benchmark v2
Open tests/ocr.html on the hosted site and press Start to measure the live Tesseract.js character error rate on ten PNGs. Internet required. Blank-page insertions reported separately. tests/corpus/stress-251.pdf cycles through the same ten samples in cases.json order. The Shree-Dev7 0708 sample covers only भाषा.
Local checks: PyMuPDF rendered all 251 pages at half scale. With supplied reference lines and synthetic coordinates, LayoutAnalyzer and DocxBuilder preserved all 251 logical pages in document.xml after NFC and removal of whitespace. This does not verify OCR, Word pagination, actual browser memory use, or visual formatting. Live Marathi traineddata was unavailable.
