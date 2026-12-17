# VISION ADX • Marathi PDF & Image OCR Studio

A static browser app for turning rendered pages into editable Marathi DOCX files.
Serve the repository root over HTTP, for example with
`python -m http.server 8000 --bind 127.0.0.1`, and open the root page.
No build or backend OCR service is required.

## Processing and review

- The browser reads files locally. PDF.js 6.5.438 and its matching module worker
  load on first PDF use. Tesseract.js v5 runs Marathi, Hindi and English OCR in
  a local worker. JSZip packages WordprocessingML locally. The network is still
  needed for jsDelivr scripts, workers and language data. Google Fonts is optional.
  Third-party scripts run with page privileges. This is not an offline or independently
  security-certified installation.
- Files are limited to 100 MiB each and the queue holds up to five. PDFs must
  start with `%PDF-`. Strict parsing may reject damaged PDFs. PDF rendering uses
  the selected DPI divided by 72, with a 14 megapixel canvas cap. The inspector
  shows the effective DPI for the rendered page. The selector applies to the
  next document or a retry. Image resizing is independent of PDF DPI.
- Only a completely white, opaque rendered canvas skips recognition. Otsu
  binarization is optional and defaults off. Single-intensity images are left
  unchanged. OCR confidence is a model estimate, not measured accuracy.
- Compare each page with the preview. Use **मूळ OCR पहा** for the recognition
  result before editing. Automatic layout can reflow spacing and line breaks.
  Missing coordinates or differences in reconstructed text trigger literal
  paragraphs. Unicode and spelling suggestions require acceptance. No
  Shree-Dev7 mapping tables are registered. These pages use visual OCR.
- Editable headings, paragraphs, tables and inline figure crops are heuristic.
  In structured pages the editor understands `#`, `##` and pipe tables. Literal
  fallback pages retain these characters. Page breaks preserve logical page
  boundaries. Word or Pages can repaginate, substitute fonts or change layout.
- Export requires a completed job with one ordered, successful result per
  page. Retry errors. For nonwhite pages with no recognized text, check the
  original, retry or manually transcribe the page. A nonwhite page containing
  only graphics may still require review. Export before closing the tab.

## Privacy

Document persistence is off on each fresh page load. Enabling the storage
checkbox explicitly allows unencrypted storage of filenames, text (including
raw OCR), edits and layout data in this browser. To restore, enable the checkbox
with an empty queue. Enabling it with files already loaded saves the current
queue. Unchecking it or using the clear button deletes the app's saved session.
Previously saved sessions are not automatically read or deleted.

Saved sessions exclude previews, source files and images. Old sessions without
completion evidence, incomplete jobs and documents with omitted figures must be
reprocessed from the original before normal export. JSON reports contain file
names, page flags and layout metrics. Treat reports and downloads as private.
Clearing the session does not erase downloaded files.

## Validation

1. Open `tests/test-runner.html` and check the final pass/fail summary. It
   exercises synthetic canvas, layout, Unicode, PDF scaling and DOCX checks.
2. Open `tests/ocr.html` and press Start. This sends the ten local PNG fixtures
   directly to Tesseract, bypassing app preprocessing. CER sums Levenshtein
   distances over NFC Unicode code points with whitespace collapsed, divided
   by total nonblank reference length. Blank-page insertions are separate.
   Four fixtures repeat one passage. The three letter charts are not typical
   prose, and Shree-Dev7 0708 covers only भाषा.
3. With Python Playwright and Chromium available, run
   `python tests/browser_phase1.py` against the local server. Use `--url` for a
   different server root. This uses a fresh browser context, simulated failures
   and real file imports. It verifies editable XML text ignoring whitespace,
   opt-in storage, retry, export guards and a real PDF worker. Add `--stress`
   for recognition and DOCX verification of all 251 pages, including 25 blanks.
   The stress PDF repeats the ten examples in corpus order.

Browser tests do not establish device-specific memory safety, Word pagination
or OCR accuracy on unseen documents. Test representative scans and target
devices separately.
