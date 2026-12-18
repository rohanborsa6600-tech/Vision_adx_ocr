"""CSP-enabled integration, failure injection and real PDF rendering with synthetic files."""
import argparse
from io import BytesIO
from pathlib import Path
import shutil
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import fitz
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

from browser_phase1 import CORPUS, W, check_download
from browser_wait import wait_until


def pdf(n=3, heavy=False):
    if not heavy:
        with fitz.open(CORPUS / "stress-251.pdf") as src:
            src.select(list(range(n)))
            return src.tobytes()
    with fitz.open() as doc:
        for i in range(n):
            canvas = Image.new("RGB", (2400, 3000), "white")
            original = Image.open(CORPUS / "clean.png").convert("RGB")
            canvas.paste(original.resize((2150, 980)), (100, 100))
            draw = ImageDraw.Draw(canvas)
            draw.rectangle((360, 1650, 1660, 2380), fill=(50, 120, 175))
            draw.ellipse((650, 1700, 1130, 2200), fill=(210, 185, 60+i))
            buf = BytesIO()
            canvas.save(buf, format="JPEG", quality=90)
            page = doc.new_page(width=600, height=750)
            page.insert_image(page.rect, stream=buf.getvalue())
        return doc.tobytes()


def upload(tab, data):
    tab.set_input_files("#fileInput", {"name": "private-234987.pdf", "mimeType": "application/pdf",
                                       "buffer": data})


def finished(tab):
    wait_until(tab, "state.queue.length && !state.isProcessing", 150000)


def clear(tab):
    tab.evaluate("removeQueueItem(state.queue[0].id)")
    wait_until(tab, "!state.isProcessing && !state.queue.length")


def run(tab, url, out):
    events, errors, dialogs = [], [], []
    tab.context.on("request", lambda r: events.append((r.method, r.url, r.post_data_buffer)))
    tab.on("pageerror", lambda error: errors.append(str(error)))
    tab.on("dialog", lambda d: (dialogs.append(d.message), d.dismiss()))
    tab.goto(url)
    assert tab.evaluate("""() => {
      const low = (userAgent, platform, maxTouchPoints) =>
        initialMode({userAgent,platform,maxTouchPoints},false)==="low";
      return low("Safari","MacIntel",5) && low("iPhone Safari","iPhone",1)
        && low("Android Chrome","Linux",4) && !low("Firefox","Linux",0)
        && !low("Chrome","Win32",0) && !low("Safari","MacIntel",0)
        && initialMode({deviceMemory:2,userAgent:"Chrome"},false)==="low";
    }""")
    for mode, dpi, batch in [("high", "300", "25"), ("balanced", "260", "10"), ("low", "220", "5")]:
        tab.select_option("#performanceMode", mode)
        assert tab.input_value("#dpiSelect") == dpi and tab.input_value("#batchSize") == batch
    tab.select_option("#batchSize", "1")
    assert tab.evaluate("performanceSettings().batch === 1")
    assert not tab.is_checked("#persistSession")
    assert tab.evaluate("""() => {
      const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
      return !policy.includes("'unsafe-eval'") && policy.includes("object-src 'none'")
        && [...document.querySelectorAll("script[src^='vendor']")].every(s=>s.integrity.startsWith("sha384-"))
        && !ocrTextEditor.spellcheck;
    }""")
    print("PASS profiles, overrides, spellcheck, persistence and CSP")
    upload(tab, b"%PDF-1.5\n%%EOF")
    finished(tab)
    assert tab.evaluate("state.queue[0].status==='error' && !canExport(state.queue[0])")
    clear(tab)
    upload(tab, b"plain text pretending to be PDF")
    finished(tab)
    assert tab.evaluate("!canExport(state.queue[0]) && !state.queue[0].docHandle")
    clear(tab)
    print("PASS malformed PDF and bad header block export")
    # Pause at the boundary of actual page 1. Recover with the original file in memory.
    tab.evaluate("""() => {
      window.originalPage=processSinglePage;
      window.processSinglePage=async (...args)=>{
        const page=await originalPage(...args);
        if(args[1]===1) document.querySelector("#pauseResumeBtn").click();
        return page;
      };
    }""")
    upload(tab, pdf())
    finished(tab)
    assert tab.evaluate("""state.isPaused && state.queue[0].donePages===1 &&
      !state.queue[0].docHandle && !LocalOCREngine.worker && !canExport(state.queue[0])""")
    first = tab.evaluate("state.queue[0].pages[0].rawText")
    tab.fill("#ocrTextEditor", "माझी दुरुस्ती ४२")
    tab.evaluate("""() => {
      window.processSinglePage=async (...args)=>{
        if(args[1]===2) throw Error("controlled failure");
        return originalPage(...args);
      };
    }""")
    tab.click("#pauseResumeBtn")
    finished(tab)
    assert tab.evaluate("""state.queue[0].pages[1].error && state.queue[0].pages[2].pageNum===3 &&
      state.queue[0].donePages===3 && !canExport(state.queue[0])""")
    tab.click("#downloadDocxBtn")
    assert "सर्व पाने" in dialogs.pop()
    tab.evaluate("() => {window.processSinglePage=originalPage;}")
    tab.click("#nextPageBtn")
    tab.click("#retryPageBtn")
    wait_until(tab, "canExport(state.queue[0])", 120000)
    assert tab.evaluate("state.queue[0].pages[0].rawText") == first
    assert tab.evaluate("state.queue[0].pages[0].text") == "माझी दुरुस्ती ४२"
    tab.click("#nextPageBtn")
    wait_until(tab, "state.queue[0].pages[2].previewUrl && pagePreviewImg.naturalWidth>0")
    assert tab.evaluate("state.queue[0].pages.filter(p=>p.previewUrl).length===1")
    assert tab.evaluate("state.queue[0].pages.every(p=>!p.preview && !p.canvas && !p.ocrBlob)")
    check_download(tab, ["माझी दुरुस्ती ४२"] +
                   tab.evaluate("state.queue[0].pages.slice(1).map(p=>p.rawText)"))
    clear(tab)
    assert tab.evaluate("!viewedPage && !pagePreviewImg.hasAttribute('src')")
    print("PASS real pause/resume, injected page failure, guarded export, retry and preview release")

    # Cancel with an active worker and a pending recognition promise.
    tab.evaluate("""() => {
      window.readPage=LocalOCREngine.read;
      LocalOCREngine.read=()=>{window.inRead=true;return new Promise(()=>{});};
    }""")
    upload(tab, pdf(1))
    wait_until(tab, "window.inRead")
    clear(tab)
    assert tab.evaluate("!LocalOCREngine.worker && !state.queue.length")
    tab.evaluate("() => {LocalOCREngine.read=readPage;}")
    print("PASS in-flight OCR cancellation does not block the queue")
    model_requests = []

    def interrupt_model(route):
        model_requests.append(route.request.url)
        if len(model_requests) == 1:
            route.continue_()
        else:
            route.fulfill(status=200, body=b"wrong SHA-256")

    # One-page batches force a fresh worker between pages. Check SRI rejection,
    # bounded retry and resume on page 2 without losing page 1 or user changes.
    tab.context.route("**/mar.traineddata.gz", interrupt_model)
    upload(tab, pdf(2))
    finished(tab)
    assert len(model_requests) == 3, model_requests
    assert tab.evaluate("""state.queue[0].status==='error' && state.queue[0].donePages===1 &&
      !state.queue[0].docHandle && !canExport(state.queue[0]) && !LocalOCREngine.worker""")
    tab.fill("#ocrTextEditor", "जतन केलेले संपादन")
    tab.context.unroute("**/mar.traineddata.gz", interrupt_model)
    tab.locator("#queueList button", has_text="पुन्हा प्रयत्न").click()
    finished(tab)
    assert tab.evaluate("""canExport(state.queue[0]) && state.queue[0].pages.length===2 &&
      state.queue[0].pages[0].text==='जतन केलेले संपादन'""")
    clear(tab)
    print("PASS corrupted model rejected, one retry, resumed after last completed page")

    upload(tab, pdf(2, heavy=True))
    finished(tab)
    assert tab.evaluate("canExport(state.queue[0]) && state.queue[0].figureBytes>0")
    texts = tab.evaluate("state.queue[0].pages.map(p=>p.rawText)")
    with tab.expect_download() as download:
        check_download(tab, texts)
    download.value.save_as(out / "heavy.docx")
    with ZipFile(out / "heavy.docx") as doc:
        assert len([n for n in doc.namelist() if n.startswith("word/media/image")]) >= 2
        xml = ET.fromstring(doc.read("word/document.xml"))
        assert len(xml.findall(".//"+W+"drawing")) >= 2
    print("PASS two 7.2 MP source images, real figure blobs and editable DOCX")
    clear(tab)
    upload(tab, pdf(1))
    finished(tab)
    tab.fill("#ocrTextEditor", "# मराठी अहवाल\n\n१. पहिली नोंद\n२. दुसरी नोंद\n\n| नाव | दर |\n| तांदूळ | ४८ |\n\n<script>चाचणी</script> & 25%")
    with tab.expect_download() as download:
        tab.click("#downloadDocxBtn")
    download.value.save_as(out / "edited.docx")
    with ZipFile(out / "edited.docx") as doc:
        xml = ET.fromstring(doc.read("word/document.xml"))
        assert xml.find(".//"+W+"tbl") is not None
        assert any(x.get(W+"val") == "Heading1" for x in xml.iter(W+"pStyle"))
        joined = "".join(n.text or "" for n in xml.iter(W+"t"))
        assert joined == "मराठी अहवाल१. पहिली नोंद२. दुसरी नोंदनावदरतांदूळ४८<script>चाचणी</script> & 25%"
        assert xml.find(".//script") is None
    print("PASS heading, numbered text, breaks, table, XML escaping and user corrections")
    assert tab.evaluate("localStorage.getItem(STORAGE_KEY)===null")
    for method, dest, body in events:
        parsed = urlsplit(dest)
        if parsed.scheme in ("data", "blob"):
            continue
        assert parsed.netloc == urlsplit(url).netloc and not parsed.query, dest
        assert method == "GET" and not body and "private-234987" not in dest, dest
        assert parsed.path == "/" or parsed.path.startswith(("/css/", "/js/", "/vendor/")), dest
    assert not errors, errors
    print("PASS network, no document or editor submission observed,", len(events), "requests")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser.new_page(), args.url, args.output)
        browser.close()
