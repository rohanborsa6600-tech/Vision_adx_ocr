"""Profile the actual UI, worker lifetimes, page order and exported DOCX on Linux."""
import argparse
import json
from pathlib import Path
import shutil
import threading
import time
from zipfile import ZipFile
from xml.etree import ElementTree

import psutil
from browser_wait import wait_until
from playwright.sync_api import sync_playwright

from browser_phase1 import CORPUS, W, check_download


def sample(stop, readings):
    process = psutil.Process()
    while not stop.is_set():
        try:
            readings.append(round(sum(p.memory_full_info().pss for p in process.children(recursive=True)
                                      if "chromium" in p.name()) / 1048576, 1))
        except (psutil.Error, ProcessLookupError):
            pass
        stop.wait(1)


def profile(page, args):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(args.url)
    if args.mode:
        page.select_option("#performanceMode", args.mode)
    page.select_option("#dpiSelect", "220")
    assert page.evaluate("selectedScale() === 220 / 72")
    page.evaluate("""() => {
      window.stats = {workers:0, active:0, peak:0, ocrMs:0, calls:0, times:{}};
      const create = Tesseract.createWorker;
      Tesseract.createWorker = async (...args) => {
        const worker = await create(...args);
        stats.workers++;
        stats.peak = Math.max(stats.peak, ++stats.active);
        const stop = worker.terminate.bind(worker);
        worker.terminate = async () => {await stop(); stats.active--;};
        return worker;
      };
      const read = LocalOCREngine.read;
      LocalOCREngine.read = async function(...args) {
        const start = performance.now();
        stats.calls++;
        try {return await read.apply(this, args);}
        finally {stats.ocrMs += performance.now()-start;}
      };
      const process = processSinglePage;
      window.processSinglePage = async (...args) => {
        const result = await process(...args);
        if ([1,10,50,100,251].includes(args[1])) {
          stats.times[args[1]] = (performance.now()-stats.start)/1000;
        }
        return result;
      };
      stats.start = performance.now();
    }""")
    samples, done = [], threading.Event()
    thread = threading.Thread(target=sample, args=(done, samples), daemon=True)
    thread.start()
    start = time.monotonic()
    try:
        page.set_input_files("#fileInput", args.pdf)
        wait_until(page, "state.queue.length === 1")
        while page.evaluate("state.isProcessing"):
            page.wait_for_timeout(1000)
            n = page.evaluate("state.queue[0].donePages")
            if len(samples) % 10 == 0:
                print(n, samples[-1:], flush=True)
            assert time.monotonic() - start < 2400
        elapsed = time.monotonic() - start
        metrics = page.evaluate("""() => ({...stats,active:stats.active,
          retainedPreviews:state.queue[0].pages.filter(p=>p.previewUrl).length,
          dpi:[...new Set(state.queue[0].pages.map(p=>p.effectiveDpi))],
          status:state.queue[0].status})""")
        rows = page.evaluate("state.queue[0].pages.map(p=>[p.pageNum,p.rawText,p.isBlank])")
        print(metrics, len(rows), flush=True)
        assert metrics["dpi"] == [220], metrics
        assert len(rows) == args.pages and page.evaluate("canExport(state.queue[0])")
        for i, (number, text, blank) in enumerate(rows, 1):
            assert number == i and blank == (i % 10 == 7) and bool(text.strip()) != blank, i
        docx = args.output.with_suffix(".docx")
        page.on("download", lambda d: d.save_as(docx))
        export = time.monotonic()
        check_download(page, [row[1] for row in rows])
        export = time.monotonic() - export
        with ZipFile(docx) as z:
            xml = ElementTree.fromstring(z.read("word/document.xml"))
        pages = [""]
        for node in xml.iter():
            if node.tag == W+"br" and node.get(W+"type") == "page":
                pages.append("")
            if node.tag in (W+"p", W+"tc", W+"tab", W+"br"):
                pages[-1] += " "
            if node.tag == W+"t":
                pages[-1] += node.text or ""
        assert [s.split() for s in pages] == [r[1].split() for r in rows]
        assert page.evaluate("localStorage.getItem(STORAGE_KEY)===null")
        assert not errors, errors
        metrics.update(seconds=elapsed, export=export, peakPss=max(samples))
        print("PASS", metrics, flush=True)
        args.output.write_text(json.dumps(dict(metrics=metrics, samples=samples, pages=rows),
                                          ensure_ascii=False))
    finally:
        done.set()
        thread.join()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    parser.add_argument("--pdf", type=Path, default=CORPUS / "stress-251.pdf")
    parser.add_argument("--pages", type=int, default=251)
    parser.add_argument("--mode", choices=["low", "balanced", "high"])
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        profile(browser.new_page(), args)
        browser.close()
