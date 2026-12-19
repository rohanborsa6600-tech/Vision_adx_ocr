"""Linux Chromium OCR measurements. Install Playwright, regex and psutil first."""
import argparse
import json
import shutil
import threading
import time
import unicodedata
from collections import defaultdict
from pathlib import Path

import psutil
import regex
from browser_wait import wait_until
from playwright.sync_api import sync_playwright

from browser_phase1 import CORPUS, check_download


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a):
        nxt = [i + 1]
        for j, y in enumerate(b):
            nxt.append(min(row[j + 1] + 1, nxt[-1] + 1, row[j] + (x != y)))
        row = nxt
    return row[-1]


def units(text):
    text = " ".join(unicodedata.normalize("NFC", text).split())
    return text, text.split(), text.replace(" ", ""), regex.findall(r"\X", text)


def errors(ref, text):
    return [[distance(a, b), len(a)] for a, b in zip(units(ref), units(text))]


def summarize(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[row["group"]].append(row)
        groups[row["set"]].append(row)
        if row["set"] == "validation" and row["group"] != "scan-sa":
            groups["validation-without-Sanskrit"].append(row)
        # Secondary diagnostic only. Do not choose the lower-error transcription.
        if row["group"] == "charts" and row.get("page_errors"):
            groups["charts-review-only"].append({**row, "errors": row["page_errors"]})
    for name, group in groups.items():
        rates = []
        for k in range(4):
            pairs = [r["errors"][k] for r in group if r["errors"][k][1]]
            n = sum(p[1] for p in pairs)
            rates.append(round(100 * sum(p[0] for p in pairs) / n, 2) if n else None)
        print(name, len(group), rates, sum(r["ms"] for r in group),
              max(r["pss_mib"] for r in group), flush=True)


def sample_memory(samples, done):
    process = psutil.Process()
    while not done.is_set():
        try:
            samples.append(sum(p.memory_full_info().pss for p in process.children(recursive=True)
                               if "chromium" in p.name()) / 1048576)
        except (psutil.Error, FileNotFoundError, ProcessLookupError):
            pass
        done.wait(0.2)


def benchmark(page, args):
    page.goto(args.url)
    samples, done = [], threading.Event()
    sampler = threading.Thread(target=sample_memory, args=(samples, done), daemon=True)
    sampler.start()
    rows = []
    for folder in [CORPUS, CORPUS.parent / "validation"]:
        cases = json.loads((folder / "cases.json").read_text(encoding="utf-8"))
        for c in cases:
            name = c["name"]
            group = c.get("group") or ("charts" if name.startswith("letters") else
                                       "prose" if name in ("clean", "blur", "faint", "skew") else name)
            if not args.phase1:
                page.evaluate("""([model, eng]) => {
                  document.querySelector('#ocrModel').value = model;
                  document.querySelector('#engOCR').checked = eng;
                }""", [args.model, group == "mixed"])
            mark = len(samples)
            start = time.perf_counter()
            page.set_input_files("#fileInput", folder / (name + ".png"))
            wait_until(page, "state.queue.length === 1 && !state.isProcessing", timeout=180000)
            ms = round(1000 * (time.perf_counter() - start))
            info = page.evaluate("""() => {
              const item = state.queue[0], p = item.pages[0];
              if (!p || p.error) throw Error('Processing failed: ' + item.status);
              return {text:p.rawText, blank:p.isBlank, complete:canExport(item),
                mode:p.review?.kind, flags:p.review?.flags, choices:p.review?.choices};
            }""")
            assert info["blank"] == (not c["text"]), name
            if info["complete"]:
                check_download(page, [info["text"]])
            assert page.evaluate("localStorage.getItem(STORAGE_KEY)") is None
            row = dict(name=name, group=group, set=folder.name, ms=ms,
                       errors=errors(c["text"], info["text"]),
                       pss_mib=round(max(samples[mark:] or samples[-1:] or [0]), 1), **info)
            alternate = next((v for v in info.get("choices") or [] if v.get("page")), None)
            if alternate:
                row["page_errors"] = errors(c["text"], alternate["proposed"])
            rows.append(row)
            print(name, ms, row["pss_mib"], info["complete"], flush=True)
            page.evaluate("removeQueueItem(state.queue[0].id)")
    done.set()
    sampler.join()
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    parser.add_argument("--phase1", action="store_true")
    parser.add_argument("--model", choices=["standard", "fast", "best"], default="standard")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        rows = benchmark(browser.new_page(), args)
        browser.close()
    args.output.write_text(json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Group, count, [CER, WER, no-space CER, grapheme rate] %, total ms, peak PSS MiB")
    summarize(rows)
