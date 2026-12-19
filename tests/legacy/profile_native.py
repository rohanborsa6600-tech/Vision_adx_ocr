"""Local feasibility probe only. No listener, uploads, real files or production service."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import resource
import subprocess
import tempfile
import threading
import time

import psutil

PDF = Path(__file__).parent / "corpus" / "stress-251.pdf"


def cpu_time():
    used = resource.getrusage(resource.RUSAGE_CHILDREN)
    return used.ru_utime + used.ru_stime


def sample(done, samples):
    root = psutil.Process()
    while not done.is_set():
        total = 0
        for proc in [root, *root.children(recursive=True)]:
            try:
                total += proc.memory_full_info().pss
            except psutil.Error:
                continue
        samples.append(total / 1048576)
        done.wait(.06)


def run(job, args, samples):
    start = time.monotonic()
    blanks = []
    with tempfile.TemporaryDirectory() as folder:
        prefix = Path(folder) / "page"
        for page in range(1, args.pages + 1):
            subprocess.run(["pdftoppm", "-f", str(page), "-l", str(page), "-singlefile",
                            "-r", "220", "-gray", PDF, prefix], check=True, timeout=25)
            text = subprocess.check_output([
                "tesseract", "--tessdata-dir", args.models, prefix.with_suffix(".pgm"),
                "stdout", "-l", "mar", "--psm", "6"
            ], timeout=40, env={**os.environ, "OMP_THREAD_LIMIT": "1"})
            if not text.strip():
                blanks.append(page)
            if page in (1, 5, 10, 50, 251):
                print(job, page, round(time.monotonic() - start, 2), round(cpu_time(), 2),
                      round(max(samples), 1), len(blanks), flush=True)
    assert not Path(folder).exists()
    assert blanks == list(range(7, args.pages + 1, 10)), blanks


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("models", type=Path, help="local directory containing mar.traineddata")
    parser.add_argument("--pages", type=int, choices=(1, 5, 10, 50, 251), default=251)
    parser.add_argument("--jobs", type=int, choices=(1, 2), default=1)
    options = parser.parse_args()
    results = [0]
    stop = threading.Event()
    sampler = threading.Thread(target=sample, args=(stop, results), daemon=True)
    sampler.start()
    print("job pages wall_s aggregate_child_cpu_s sampled_total_peak_pss_mib blanks")
    try:
        with ThreadPoolExecutor(options.jobs) as pool:
            tasks = [pool.submit(run, i, options, results) for i in range(options.jobs)]
            for task in tasks:
                task.result()
    finally:
        stop.set()
        sampler.join()
