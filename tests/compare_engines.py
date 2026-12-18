"""Compare single-pass OCR on the same ten PNGs. No renderer, reviews or DOCX."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import time

from playwright.sync_api import sync_playwright

from benchmark_phase2 import CORPUS, errors


def summarize(name, start, cases, texts):
    elapsed = time.perf_counter() - start
    pairs = [errors(c["text"], text)[0] for c, text in zip(cases, texts, strict=True) if c["text"]]
    print(name, "s", round(elapsed, 3), "CER %", round(
        100 * sum(e for e, n in pairs) / sum(n for e, n in pairs), 2), flush=True)


def compare(args):
    cases = json.loads((CORPUS / "cases.json").read_text())
    paths = [CORPUS / (c["name"] + ".png") for c in cases]
    print("native mar.traineddata SHA256",
          hashlib.sha256((args.models / "mar.traineddata").read_bytes()).hexdigest())
    start = time.perf_counter()
    native = [subprocess.check_output([
        "tesseract", "--tessdata-dir", args.models, path, "stdout", "-l", "mar",
        "--oem", "1", "--psm", "6", "-c", "preserve_interword_spaces=1"
    ], timeout=45, env={**os.environ, "OMP_THREAD_LIMIT": "1"}).decode() for path in paths]
    summarize("native (CLI per image)", start, cases, native)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        page = browser.new_page()
        page.goto(args.url)
        page.evaluate("""async names => {
          window.images = await Promise.all(names.map(async n =>
            (await fetch("tests/corpus/" + n)).blob()));
        }""", [p.name for p in paths])
        start = time.perf_counter()
        page.evaluate("LocalOCREngine.init({})")
        print("WASM init s", round(time.perf_counter() - start, 3))
        start = time.perf_counter()
        wasm = page.evaluate("""async () => {
          const texts = [];
          for (const image of images) texts.push((await LocalOCREngine.read(image, 6)).text);
          return texts;
        }""")
        summarize("WASM (warm worker)", start, cases, wasm)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("models", type=Path)
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    compare(parser.parse_args())
