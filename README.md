# VISION ADX • Marathi PDF & Image OCR Studio

A static browser app for turning rendered pages into editable Marathi DOCX files.
Serve the repository root over HTTP, for example with
`python -m http.server 8000 --bind 127.0.0.1`, and open the root page.
No build or backend OCR service is required.

## Processing and review

- This is an online static application. Serve the app, CSS, JS and vendor files
  from the same trusted HTTPS origin. Use loopback only for local testing.
  There is no upload endpoint or offline PWA. Do not publish tests, reports,
  Git data or recovery archives. See [Phase 3 measurements](PHASE3-MR.md).
- The browser reads documents locally. PDF.js 6.5.438 and its matching worker,
  Tesseract.js 5.1.1 and its LSTM WASM core, JSZip, Noto Sans Devanagari and
  the three standard languages are first-party static assets. Verify the
  [dependency manifest](vendor/README.md) before serving. Fast and Best
  still use jsDelivr for integrity-pinned model bytes. That host sees
  request metadata including the client's IP and selected model.
- Files are limited to 100 MiB each and the queue holds up to five. PDFs must
  start with `%PDF-`. Strict parsing may reject damaged PDFs. PDF rendering uses
  the selected DPI divided by 72, with a mode-specific canvas cap. The inspector
  shows the effective DPI for the rendered page. The selector applies to the
  next document or a retry. Image resizing is independent of PDF DPI.
- Only a completely white, opaque rendered canvas skips recognition. Otsu
  binarization is an optional comparison pass. Single-intensity inputs
  to the Otsu function are left unchanged. OCR confidence is a model estimate, not measured accuracy.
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

## Phase 3 resource controls

| Mode | Initial PDF DPI | Canvas cap | Preview cap | Default batch | Figure budget per job |
|---|---:|---:|---:|---:|---:|
| Low Memory | 220 | 4.8 MP | 0.48 MP | 5 | 16 MiB |
| Balanced | 260 | 14 MP | 1 MP | 10 | 48 MiB |
| High Performance | 300 | 14 MP | 1.6 MP | 25 | 80 MiB |

Coarse pointers, mobile user agents, touch-capable Macs, or constrained
hardware hints favor Low Memory. Other devices start Balanced. Selecting a
mode resets DPI and batch presets, which can then be overridden. All modes
process one page and run at most one OCR worker at a time. At batch boundaries
the PDF cache is cleaned. Low and Balanced recycle the OCR worker. High keeps
the same worker across batches. It can be slower on some devices.

Pause finishes the page in progress, then closes the document. Resume uses
the next unfinished page and the original settings while the tab remains
alive. Removing a queue entry with ✕ discards that job and cancels active
recognition. Allow opening and worker initialization to settle. Retry failed
pages from the inspector. For a model or document error use the queue's retry
control. Failure to retain figures within the budget marks a page incomplete.
Consider smaller documents or explicitly retry without figures if acceptable.

The app retains the source File, a single active preview, per-page text,
choices, structure and extracted figure blobs. Revisiting a page can require
another local render. Text and export memory grow with document content.
Browser decoders, PDF.js, WASM, ZIP buffers and tab overhead are outside
the pixel budget. The caps do not guarantee that the OS will keep a tab
alive. After a reload or crash, source files and in-flight work must be
reopened. Optional saved content cannot resume an interrupted document.

## OCR controls

Open **मराठी OCR • भाषा व मांडणी** before adding a file. A document uses
the settings captured at the start of processing. A retry reads the current
controls. The default uses Marathi integer weights from the Tesseract.js
language package. Fast and Best load the matching upstream Tesseract
`tessdata_fast` or `tessdata_best` files at tag 4.1.0. All three model families bypass
the language-only IndexedDB model cache. A restart can require another
download. Only one OCR worker is active. A model name does not guarantee a better
reading. Select English for mixed documents.

Automatic layout uses ink projections on a small copy. The first read always
covers the full image. Columns use automatic layout, sparse pages use sparse
text, and paragraph/table pages use a single block with interword spaces
preserved. Character, word and line modes additionally test a padded crop.
Regular glyph grids can trigger a second reading with expanded visual gutters.
These are heuristics. They can mistake headings, noise or verse for other layouts.

When indicated, a separate canvas tests rotation up to four degrees, local
contrast or adaptive binarization, conservative smoothing and at most 2×
magnification. The comparison budget is about 3.2 MP. At most two suspicious
word crops per page get another read. OCR and figure extraction use the
full bounded render. Keep the original file for review. The WASM heap can
still consume substantial memory.

For regular glyph grids or skewed paragraphs, automatic reading selection
is on by default. Turn it off before importing to keep a nonempty first pass
as primary. The automatic mode compares two complete readings without a
dictionary. It uses estimated confidence and warning counts with guards on
line count, digit and currency patterns, and length. These guards cannot prove
fidelity. An improved score can still hide worse characters. Otsu remains a
comparison. Empty readings can be recovered with a warning.

The queue button **दोन्ही वाचने तपासा** cycles through automatically selected
pages. **मूळ OCR पहा** shows both first and selected raw text on these pages.
The selected raw text, NFC and editable text are separate. The first pass is
kept in review metadata when another is selected. The enlarged line inspector
uses coordinates from the unprocessed render for recognized numbers and
uncertain Devanagari clusters. It is limited by preview resolution and available
boxes. Compare dates, prices and percentages with the source before export.
A missed digit may never be flagged. The inspector does not validate values.

**देवनागरी ऑडिट** offers whole-page alternatives with explicit confirmation.
Selecting a different reading uses literal paragraphs. Word changes require
acceptance and an unambiguous target. A competing page reading skips extra
word retries. Clear short readings can skip a crop. Do not assume the
model or an alternative is correct.

## Privacy

The HTML CSP permits same-origin scripts, WebAssembly and inline styles for
the Liquid Glass UI. Dedicated workers have their own execution context.
An HTTPS host should add HSTS, nosniff, no-referrer and frame-ancestors
'none' via response headers. Serve model files with their original bytes.
Keep other applications off this origin. No deployment was performed.
Avoid browser extensions and third-party keyboards for sensitive files.

Document persistence is off on each fresh page load. Enabling the storage
checkbox explicitly allows unencrypted storage of filenames, text (including
raw OCR, NFC and alternate readings), edits and layout data in this browser. To restore, enable the checkbox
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
   to the local engine, bypassing the PDF/image renderer and layout builder. CER sums Levenshtein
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

4. Open `tests/phase2.html` for deterministic segmentation, preprocessing,
   script, candidate and worker tests. Run `python tests/browser_phase2.py`
   for live language switches, acceptance, actual DOCX and request checks.
5. For Linux Chromium measurements, install Python dependencies
   `playwright psutil regex Pillow` in a test environment. Use
   `python tests/benchmark_phase2.py /tmp/standard.json` and repeat with
   `--model fast` or `--model best` and different output paths. Use
   `--phase1 --url http://127.0.0.1:8001/` to benchmark an independently
   served copy of commit a967db8. Each run imports all 28 files through the UI,
   enables English for the two mixed validation pages in Phase 2, attempts
   export on completed pages and checks the editable XML. Inspect the
   completion flags. Output JSON includes test OCR text and review candidates.
   `python tests/shree_visual.py` runs a separate one-word sensitivity probe.
   See [validation provenance](tests/validation/README.md).

Metrics are micro-averaged edit distances after NFC and whitespace collapse.
WER splits on whitespace, retains punctuation and counts chart cells as words.
No-space CER removes all whitespace. Grapheme rate uses Unicode extended
grapheme clusters (Python regex `\X`). Timings span file selection through
queue completion, including model initialization and optional rereads, excluding
DOCX download. Memory samples sum Chromium child-process proportional set size
(PSS) every ~200 ms including browser overhead. The sampled maximum is not a
hard upper bound. For small samples, timing and memory can vary considerably.

Browser tests do not establish device-specific memory safety, Word pagination
or OCR accuracy on unseen documents. Test representative scans and target
devices separately.

[दुसऱ्या टप्प्याचा मराठी अहवाल](PHASE2-MR.md)


## Stabilization evidence

See [Marathi implementation results](PHASE2.1-MR.md) and
[the separate hosting study](HOSTING-MR.md). No server upload was added.
Run the existing tests above and then `python tests/browser_stabilization.py`.
For a separate four-page synthetic evaluation run
`python tests/holdout_stabilization.py` with Noto Sans and Serif Devanagari
installed in the Linux system font directory and Pillow built with RAQM.
Both accept `--url`.

For the optional Linux feasibility probes use a local directory containing
`mar.traineddata` matching the standard model, Poppler and native Tesseract.
Run `python tests/compare_engines.py MODEL_DIRECTORY` for the ten single-pass
images and `python tests/profile_native.py MODEL_DIRECTORY` for the local
251-page PDF. Append `--jobs 2 --pages 10` for two concurrent native jobs.
These probes only process test fixtures. They do not serve HTTP requests.


## Phase 3 verification

Start the loopback server as above. Install PyMuPDF for the additional
synthetic test. In addition to the original tests run:

```sh
python tests/browser_phase3.py /tmp/vision-phase3
python tests/profile_browser.py /tmp/vision-phase3/run.json --mode balanced
sha256sum -c vendor/SHA256SUMS
```

The profiler uses the 251-page fixture at 220 DPI by default and stores the
actual DOCX beside the metrics. It also accepts the first N pages of that
same fixture via `--pdf FILE --pages N`. Omit `--mode` against the historical
Phase 2.1 checkout. Each browser harness accepts `--url`. The CSP-safe wait
helper polls the original predicates through Playwright without enabling
JavaScript string evaluation in the application.

To validate real Writer rendering with a local LibreOffice installation
and PyMuPDF, first generate the browser test artifacts, then run
`python tests/render_docx.py /tmp/vision-phase3/pdf /tmp/vision-phase3/{edited,heavy,run}.docx`
in Bash. The check compares the fixture's rendered page count and blank
positions with its DOCX XML. Other documents may reflow in different readers.
