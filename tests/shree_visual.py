"""Sensitivity probe only: different renders of the SAME visual 0708 word."""
import argparse
import io
import json
import shutil

from PIL import Image, ImageEnhance, ImageFilter
from browser_wait import wait_until
from playwright.sync_api import sync_playwright

from browser_phase1 import CORPUS


def variants(original):
    yield "original", original
    yield "rotate", original.rotate(2, resample=Image.Resampling.BICUBIC, expand=True, fillcolor="white")
    yield "blur", original.filter(ImageFilter.GaussianBlur(1.25))
    yield "faint", ImageEnhance.Contrast(original).enhance(0.3)
    for k in (2, 4, 6):
        yield f"1/{k}", original.resize((original.width // k, original.height // k), Image.Resampling.LANCZOS)


def run(tab, url):
    tab.goto(url)
    image = Image.open(CORPUS / "shree0708.png").convert("RGB")
    cases = json.loads((CORPUS / "cases.json").read_text(encoding="utf-8"))
    target = next(c["text"] for c in cases if c["name"] == "shree0708")
    for model in ("standard", "fast", "best"):
        tab.evaluate("m => document.querySelector('#ocrModel').value = m", model)
        count = 0
        for label, test in variants(image):
            data = io.BytesIO()
            test.save(data, format="PNG")
            tab.set_input_files("#fileInput", {
                "name": "visual.png", "mimeType": "image/png", "buffer": data.getvalue()
            })
            wait_until(tab, "state.queue.length && !state.isProcessing", timeout=120000)
            result = tab.evaluate("state.queue[0].pages[0]")
            assert not result["error"] and not result["isBlank"]
            text = result["rawText"].strip()
            count += text == target
            print(model, label, repr(text), text == target)
            tab.evaluate("removeQueueItem(state.queue[0].id)")
        print(model, count, "of 7 dependent renders")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser.new_page(), args.url)
        browser.close()
