"""Fresh synthetic evaluation. Freeze before testing. Uses local SIL OFL fonts."""
import argparse
from io import BytesIO
from pathlib import Path
import shutil

from PIL import Image, ImageDraw, ImageFont
from browser_wait import wait_until
from playwright.sync_api import sync_playwright

from benchmark_phase2 import errors, summarize
from browser_phase1 import check_download


CASES = [
    ("receipt", "Sans", 0, 0, [
        "दिनांक १८/०६/२०२६ रोजी वर्गणी जमा झाली.",
        "पावती ३१७ प्रमाणे ₹ ७५२.५० इतकी रक्कम मिळाली.",
        "नवीन सभासदांना १५% सवलत देण्यात आली."]),
    ("verse", "Serif", -2.5, 0, [
        "शरद ऋतूत अंगणात स्वच्छ चांदणे पडते.",
        "पूर्वेकडील डोंगरावर वाऱ्याने गवत सळसळते.",
        "संध्याकाळी प्रार्थनेचे स्वर दरीत घुमतात.",
        "झऱ्याजवळच्या वृक्षावर चिमण्या थांबतात."]),
    ("forms", "Serif", 0, 78, [
        "द दा दि दी दु दू दृ दे दै दो दौ दं दः",
        "फ फा फि फी फु फू फृ फे फै फो फौ फं फः",
        "ळ ळा ळि ळी ळु ळू ळृ ळे ळै ळो ळौ ळं ळः",
        "ज्ञ ज्ञा ज्ञि ज्ञी ज्ञु ज्ञू ज्ञृ ज्ञे ज्ञै ज्ञो ज्ञौ ज्ञं ज्ञः"]),
    ("ledger", "Sans", 0, 310, [
        "जिल्हा नोंदी प्रती",
        "सातारा ८५ ३",
        "सांगली ६३ ८",
        "नाशिक २४ ९"]),
]


def render(family, angle, stride, lines):
    path = Path("/usr/share/fonts/truetype/noto") / f"Noto{family}Devanagari-Regular.ttf"
    font = ImageFont.truetype(str(path), 41, layout_engine=ImageFont.Layout.RAQM)
    image = Image.new("RGB", (1140, 100 + 89 * len(lines)), "white")
    draw = ImageDraw.Draw(image)
    for row, text in enumerate(lines):
        for column, value in enumerate(text.split() if stride else [text]):
            point = (48 + column * stride, 44 + 89 * row)
            assert draw.textbbox(point, value, font=font)[2] < image.width
            draw.text(point, value, fill="black", font=font)
    if angle:
        image = image.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True, fillcolor="white")
    data = BytesIO()
    image.save(data, format="PNG")
    return data.getvalue()


def run(page, url):
    page.goto(url)
    rows = []
    for name, family, angle, stride, lines in CASES:
        page.set_input_files("#fileInput", {"name": name + ".png", "mimeType": "image/png",
                                            "buffer": render(family, angle, stride, lines)})
        wait_until(page, "state.queue.length && !state.isProcessing", timeout=120000)
        assert page.evaluate("canExport(state.queue[0])")
        raw = page.evaluate("state.queue[0].pages[0].rawText")
        check_download(page, [raw])
        print(name, repr(raw))
        rows.append(dict(group=name, set="fresh", errors=errors("\n".join(lines), raw),
                         ms=0, pss_mib=0))
        page.evaluate("removeQueueItem(state.queue[0].id)")
    print("CER, WER, no-space CER, grapheme rate %. Timing and memory not sampled.")
    summarize(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser.new_page(), parser.parse_args().url)
        browser.close()
