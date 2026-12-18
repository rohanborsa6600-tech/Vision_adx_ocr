"""Browser integration for language, consent, provenance, and outbound requests."""
import argparse
import shutil
from urllib.parse import urlsplit

from browser_wait import wait_until
from playwright.sync_api import sync_playwright

from browser_phase1 import CORPUS, check_download


def run(tab, url):
    failures = []
    requests = []
    tab.on("pageerror", lambda error: failures.append(str(error)))
    tab.on("request", lambda request: requests.append(
        (request.method, request.url, request.post_data_buffer)))
    tab.goto(url)
    tab.locator("details summary").click()
    tab.check("#hinOCR")
    tab.check("#engOCR")
    tab.check("#binarizeToggle")
    tab.select_option("#ocrKind", "word")
    tab.set_input_files("#fileInput", {
        "name": "private-canary-958.png", "mimeType": "image/png",
        "buffer": (CORPUS / "shree0708.png").read_bytes()
    })
    wait_until(tab, "state.queue.length && !state.isProcessing", timeout=120000)
    assert tab.evaluate("canExport(state.queue[0])")
    assert tab.evaluate("state.queue[0].pages[0].review.model") == "standard:mar+hin+eng"
    assert tab.evaluate("state.queue[0].pages[0].review.kind") == "word"
    raw = tab.evaluate("state.queue[0].pages[0].rawText")
    assert raw.strip() == "भाषा"
    check_download(tab, [raw])
    print("PASS: live Marathi + Hindi + English, Otsu comparison, visual OCR and export")
    tab.evaluate("removeQueueItem(state.queue[0].id)")
    tab.uncheck("#hinOCR")
    tab.uncheck("#engOCR")
    tab.uncheck("#binarizeToggle")
    tab.select_option("#ocrKind", "auto")
    tab.set_input_files("#fileInput", CORPUS / "letters0.png")
    wait_until(tab, "state.queue.length && !state.isProcessing", timeout=120000)
    assert tab.evaluate("state.queue[0].pages[0].review.model") == "standard:mar"
    original = tab.input_value("#ocrTextEditor")
    raw = tab.evaluate("state.queue[0].pages[0].rawText")
    proposed = tab.evaluate("state.queue[0].pages[0].review.choices.find(c => c.page).proposed")
    tab.click("#runAuditBtn")
    assert tab.input_value("#ocrTextEditor") == original
    accept = tab.locator("#auditList button").filter(has_text="स्वीकारा").first
    tab.once("dialog", lambda dialog: dialog.dismiss())
    accept.click()
    assert tab.input_value("#ocrTextEditor") == original
    tab.once("dialog", lambda dialog: dialog.accept())
    accept.click()
    assert tab.input_value("#ocrTextEditor") == proposed
    assert tab.evaluate("state.queue[0].pages[0].rawText") == raw
    assert tab.evaluate("""() => {
      const p = state.queue[0].pages[0];
      return p.normalizedText === p.rawText.normalize('NFC') && p.userEdited;
    }""")
    check_download(tab, [proposed])
    assert tab.evaluate("localStorage.getItem(STORAGE_KEY)") is None
    print("PASS: language reset, no silent rewrite, dismiss and accept, DOCX of alternate")
    for method, dest, body in requests:
        parsed = urlsplit(dest)
        if parsed.scheme not in ("http", "https") or parsed.netloc == urlsplit(url).netloc:
            continue
        assert method == "GET" and not body, dest
        assert parsed.hostname in ("cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com")
        assert "private-canary-958" not in dest
        if parsed.hostname == "cdn.jsdelivr.net":
            assert not parsed.query and parsed.path.startswith("/npm/")
    assert not failures, failures
    print("PASS: observed external requests limited to asset GETs, default storage empty")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser.new_page(), args.url)
        browser.close()
