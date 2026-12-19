import argparse
import os
import time
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("url")
parser.add_argument("sample", type=Path)
args = parser.parse_args()

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("VISION_CHROMIUM"))
    page = browser.new_page()
    errors, requests, failures, assets = [], [], [], {}
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: requests.append(request))
    page.on("requestfailed", lambda request: failures.append(request.url))
    page.on("response", lambda response: assets.update({response.url: response.status}))
    response = page.goto(args.url, wait_until="load")
    assert response and response.ok
    page.set_input_files("#fileInput", args.sample)
    deadline = time.monotonic() + 120
    while not page.evaluate("state.queue.length && !state.isProcessing && canExport(state.queue[0])"):
        assert time.monotonic() < deadline, "OCR did not reach export readiness"
        page.wait_for_timeout(200)
    texts = page.evaluate("state.queue[0].pages.map(p => p.rawText)")
    assert any(any("\u0900" <= ch <= "\u097f" for ch in text) for text in texts)
    with page.expect_download(timeout=30000) as download:
        page.click("#downloadDocxBtn")
    with ZipFile(download.value.path()) as docx:
        assert docx.testzip() is None
        xml = ElementTree.fromstring(docx.read("word/document.xml"))
        word = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        output = "".join(node.text or "" for node in xml.iter(word + "t"))
        assert "".join(output.split()) == "".join("".join(texts).split())
    for request in requests:
        dest = urlsplit(request.url)
        if dest.scheme in ("http", "https"):
            site = urlsplit(args.url)
            assert (dest.scheme, dest.netloc) == (site.scheme, site.netloc), request.url
            assert dest.path.startswith(site.path) and not dest.query, request.url
            assert request.method == "GET" and not request.post_data_buffer, request.url
    assert not errors and not failures, (errors, failures)
    assert all(code < 400 for code in assets.values()), assets
    for suffix in ("mar.traineddata.gz", ".wasm.js", "pdf.worker.min.mjs", ".css"):
        assert any(url.endswith(suffix) for url in assets), (suffix, assets)
    print(f"PASS {len(texts)} pages, Marathi OCR, asset requests and editable DOCX at {args.url}")
