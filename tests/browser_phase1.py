"""Run against a locally served checkout in a fresh Playwright context."""
import argparse
import json
import shutil
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from browser_wait import wait_until
from playwright.sync_api import sync_playwright

CORPUS = Path(__file__).parent / "corpus"
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def check_download(page, expected):
    with page.expect_download(timeout=120000) as download:
        page.click("#downloadDocxBtn")
    with ZipFile(download.value.path()) as archive:
        assert archive.testzip() is None
        document = ElementTree.fromstring(archive.read("word/document.xml"))
        ElementTree.fromstring(archive.read("word/styles.xml"))
    pages = [""]
    for node in document.iter():
        if node.tag == W + "br" and node.get(W + "type") == "page":
            pages.append("")
        if node.tag == W + "t":
            pages[-1] += node.text or ""
    assert len(pages) == len(expected)
    for number, (actual, raw) in enumerate(zip(pages, expected), 1):
        # Word paragraph, run and table boundaries can replace whitespace.
        assert "".join(actual.split()) == "".join(raw.split()), number


def check_controls(page, url):
    page.goto(url)
    dialogs = []
    page.on("dialog", lambda dialog: (dialogs.append(dialog.message), dialog.dismiss()))
    assert not page.is_checked("#persistSession")
    for dpi in (220, 260, 300):
        page.select_option("#dpiSelect", str(dpi))
        assert page.evaluate("selectedScale()") == dpi / 72
        assert page.inner_text("#dpiLabel") == f"{dpi} DPI"

    # Exercise the actual renderer and the inspector with a capped viewport.
    page.evaluate("""async () => {
      const pdf = { type: 'pdf', pdfDoc: { getPage: async () => ({
        getViewport: ({scale}) => ({width: 1440 * scale, height: 1440 * scale}),
        render: () => ({promise:Promise.resolve()}), cleanup() {}
      })}};
      const item = { id:'test', status:'done', donePages:1, totalPages:1, docHandle:pdf };
      item.pages = [await processSinglePage(item, 1, selectedScale())];
      state.queue = [item]; state.activeItemId = item.id;
      updateInspector();
    }""")
    assert page.evaluate("canExport(state.queue[0])")
    assert page.evaluate("state.queue[0].pages[0].effectiveDpi") == 187
    assert "187 DPI" in page.inner_text("#dpiLabel")
    assert "100%" not in page.inner_text("#reportChips")
    for change in [
        "{status:'processing'}", "{status:'error'}", "{totalPages:2}",
        "{donePages:0}", "{retrying:true}", "{pages:[{...p,error:true}]}",
        "{pages:[{...p,pageNum:2}]}", "{pages:[{...p,isBlank:false}]}",
        "{pages:[{...p,pageModel:null}]}", "{pages:Array(1)}",
        "{totalPages:2,donePages:2,pages:[p,p]}",
    ]:
        page.evaluate("""() => {
          window.original = state.queue[0];
          const p = original.pages[0];
          state.queue[0] = {...original, ...""" + change + """};
        }""")
        page.click("#downloadDocxBtn")
        assert dialogs and "सर्व पाने" in dialogs.pop(), change
        page.evaluate("state.queue[0] = original")
    print("PASS: DPI controls, capped page, blank confidence and 11 export guards")

    page.reload()
    page.evaluate("""async () => {
      const extract = PDFSlicer.extractNonTextFigures;
      PDFSlicer.extractNonTextFigures = async () => {throw Error('figure failure')};
      LocalOCREngine.recognizePage = async () => ({text:'श्री', lines:[]});
      const file = new File([await (await fetch('tests/corpus/clean.png')).blob()], 'test.png');
      window.failedLayout = await processSinglePage({docHandle:{type:'image',file}},1,selectedScale());
      PDFSlicer.extractNonTextFigures = extract;
    }""")
    assert page.evaluate("failedLayout.error && failedLayout.rawText === 'श्री'")
    page.evaluate("""() => {
      LocalOCREngine.recognizePage = async () => {throw Error('test failure')};
    }""")
    page.set_input_files("#fileInput", CORPUS / "clean.png")
    wait_until(page, "state.queue[0]?.status === 'review'")
    page.click("#downloadDocxBtn")
    assert "सर्व पाने" in dialogs.pop()
    literal = "# काेणाचे\n| भाषा |\nश्री"
    page.evaluate("""text => {
      LocalOCREngine.recognizePage = async () => ({text, lines:[], confidence:81});
    }""", literal)
    page.click("#retryPageBtn")
    wait_until(page, "canExport(state.queue[0])")
    page.click("#runAuditBtn")
    assert page.input_value("#ocrTextEditor") == literal
    check_download(page, [literal])
    page.fill("#ocrTextEditor", "बदल")
    assert page.evaluate("state.queue[0].pages[0].rawText") == literal
    assert page.evaluate("localStorage.getItem(STORAGE_KEY)") is None
    page.check("#persistSession")
    assert page.evaluate("JSON.parse(localStorage.getItem(STORAGE_KEY)).items[0].complete")
    page.reload()
    assert page.evaluate("state.queue.length") == 0
    page.check("#persistSession")
    assert page.input_value("#ocrTextEditor") == "बदल"
    page.click("#clearSession")
    assert page.evaluate("localStorage.getItem(STORAGE_KEY)") is None
    assert not page.is_checked("#persistSession")
    print("PASS: failed OCR, retry, literal DOCX, audit, opt-in storage, restore and clear")


def check_live(page, url, stress):
    page.goto(url)
    cases = json.loads((CORPUS / "cases.json").read_text(encoding="utf-8"))
    for case in cases:
        page.set_input_files("#fileInput", CORPUS / (case["name"] + ".png"))
        wait_until(page, "state.queue.length && !state.isProcessing", timeout=120000)
        result = page.evaluate("state.queue[0].pages[0]")
        assert not result["error"] and result["isBlank"] == (not case["text"])
        assert bool(result["rawText"].strip()) == bool(case["text"])
        if case["name"] in ("sparse", "shree0708"):
            assert result["rawText"].strip() == case["text"].strip()
        check_download(page, [result["rawText"]])
        assert page.evaluate("localStorage.getItem(STORAGE_KEY)") is None
        page.evaluate("removeQueueItem(state.queue[0].id)")
    print("PASS: ten PNG imports and editable DOCX downloads")
    page.select_option("#dpiSelect", "220")
    page.set_input_files("#fileInput", CORPUS / "stress-251.pdf")
    wait_until(page, "state.queue[0]?.pages.length > 0 || state.queue[0]?.status === 'error'",
                           timeout=120000)
    assert page.evaluate("state.queue[0].totalPages") == 251
    assert page.evaluate("state.queue[0].pages[0].effectiveDpi") == 220
    assert not page.evaluate("canExport(state.queue[0])")
    print("PASS: real PDF.js worker, page count, DPI and incomplete export guard")
    if stress:
        wait_until(page, "!state.isProcessing", timeout=1800000)
        rows = page.evaluate("state.queue[0].pages.map(p => [p.pageNum,p.rawText,p.isBlank])")
        assert len(rows) == 251 and page.evaluate("canExport(state.queue[0])")
        for i, (number, text, blank) in enumerate(rows, 1):
            assert number == i and blank == (i % 10 == 7) and bool(text.strip()) != blank
        check_download(page, [row[1] for row in rows])
        print("PASS: 251 logical pages including 25 blank pages")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    parser.add_argument("--stress", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        tab = browser.new_page()
        check_controls(tab, args.url)
        check_live(tab, args.url, args.stress)
        browser.close()
