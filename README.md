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
3. Open `/tests/test-runner.html` in your browser to run the 14 automated QA tests.

---
**MADE BY ADX**
