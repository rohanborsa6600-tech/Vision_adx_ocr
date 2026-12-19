"""Additional Phase 2.1 checks. Run with the same server as browser_phase2.py."""
import argparse
import shutil
from xml.etree import ElementTree
from zipfile import ZipFile

from browser_wait import wait_until
from playwright.sync_api import sync_playwright

from browser_phase1 import CORPUS, W, check_download


def check_logic(page):
    passed = page.evaluate(r"""async () => {
      const passed = [], check = (key, ok) => {
        if (!ok) throw Error(key);
        passed.push(key);
      };
      const engine = Object.create(LocalOCREngine);
      const grid = counts => ({strips:counts.map(n => ({parts:Array(n)}))});
      check("regular chart", engine.regularGrid(grid([10,9,10])));
      check("uneven text", !engine.regularGrid(grid([10,4,10])));
      check("short table", !engine.regularGrid(grid([5,5])));
      check("clipping guard", !engine.canSelect("दुःख वाङ्मय", "दुःख"));
      check("missing line", !engine.canSelect("पहिली\nदुसरी", "पहिली दुसरी"));
      check("digit loss", !engine.canSelect("रक्कम १२३", "रक्कम १२क"));
      check("currency loss", !engine.canSelect("₹ 123", "$ 123"));
      check("script loss", !engine.canSelect("१२३", "123"));
      check("changed digit needs review", engine.canSelect("२५%", "२९%"));
      const bbox = {x0:10, y0:10, x1:90, y1:30};
      const lines = ["प्रकाश", "१२/१०/२०२५", "2026-05-01", "२५%", "25%", "₹५,०००.१२", "$2.50"]
        .map(text => ({text,bbox}));
      lines.push({text:"क्षेत्र",bbox,words:[{text:"क्षेत्र",confidence:30}]},
        {text:"3",bbox:{}},{text:"९"});
      const visual = engine.verificationLines(lines, {width:100,height:50});
      check("dates, percentages, amounts and clusters",
        visual.length === 7 && visual.every((v,i) => v.text === lines[i+1].text));
      check("normalized source box", visual[0].x === .1 && visual[0].h === .4);
      const c = OCRVision.canvas(140,70), ctx = c.getContext("2d");
      ctx.fillStyle = "white"; ctx.fillRect(0,0,140,70); ctx.fillStyle = "black";
      ctx.fillRect(15,15,60,24);
      const text = "कि की कृ ळ ऱ्हास ङ ञ वाङ्मय ऋतू र्‍हस्व कर्म क्र क् ज्ञ त्र क्ष २५%";
      const out = {text,lines:[],words:[],blocks:[],paragraphs:[],confidence:98};
      let attempts = 0;
      engine.read = async () => ({...out});
      engine.candidate = async () => { attempts++; return {text:"दुसरे",confidence:99}; };
      const source = c.toDataURL();
      const reading = await engine.scan(source, {kind:"line"});
      check("confident short line skips crop", attempts === 0);
      check("raw marks, joiners, conjuncts unchanged", reading.text === text);
      const forced = await engine.scan(source, {kind:"line",otsu:true});
      check("explicit comparison still runs", attempts === 1 && forced.text === text);
      const make = (y, pairs) => ({
        text:pairs.map(p => p[0]).join(" "),
        bbox:{x0:10,y0:y,x1:139,y1:y+20},
        words:pairs.map(([text,x]) => ({text,confidence:92,bbox:{x0:x,x1:x+20,y0:y,y1:y+20}})).reverse()
      });
      const top = make(10,[["नाव",10],["दर",62],["वजन",115]]);
      const lower = make(45,[["गहू",10],["२",115]]);
      const end = make(80,[["४८",62],["५",115]]);
      const raw = [top,lower,end].map(l => l.text).join("\n");
      const data = {text:raw,lines:[end,lower,top],review:{kind:"table"}};
      const model = LayoutAnalyzer.analyzePage(data, {});
      const cells = model.elements[0].rows?.map(row => row.map(cell => cell.text));
      check("column order", cells?.[0].join() === "नाव,दर,वजन");
      check("blank middle cell", cells[1].join() === "गहू,,२");
      check("blank first cell", cells[2].join() === ",४८,५");
      check("disputed order uses literal OCR",
        LayoutAnalyzer.analyzePage({...data,text:raw+" क्"},{}).literal);
      return passed;
    }""")
    for check in passed:
        print("PASS", check)


def load(page, path):
    page.set_input_files("#fileInput", path)
    wait_until(page, "state.queue.length === 1 && !state.isProcessing", timeout=120000)
    assert page.evaluate("canExport(state.queue[0])")
    return page.evaluate("state.queue[0].pages[0].rawText")


def clear(page):
    page.evaluate("removeQueueItem(state.queue[0].id)")
    assert page.is_hidden("#numberReview")
    assert page.evaluate("numberCrop.width === 0 && !numberRows.length && !numberText.textContent")


def run(page, url):
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    page.goto(url)
    check_logic(page)
    skew = load(page, CORPUS / "skew.png")
    first = page.evaluate("state.queue[0].pages[0].review.firstText")
    assert "२९%" in first and "२५%" in skew
    assert "दोन्ही वाचनांत वेगळी" in page.inner_text("#reportWarnings")
    page.locator("#queueList button", has_text="दोन्ही वाचने").click()
    page.click("#toggleNumbers")
    wait_until(page, "numberCrop.width > 0 && numberCrop.height > 0")
    assert "२९%" in page.locator("#numberRows option").first.text_content()
    assert "२५%" in page.inner_text("#numberText")
    assert page.evaluate("""() => {
      const c = numberCrop, pixels = c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      return c.width <= 3200 && c.height <= 400 && pixels.some((v,i) => i%4===0 && v<100);
    }""")
    page.click("#toggleNumbers")
    assert page.evaluate("numberCrop.width === 0")
    check_download(page, [skew])
    clear(page)
    print("PASS live deskew, disagreement, enlarged source pixels, DOCX and cleanup")
    page.uncheck("#selectReading")
    assert load(page, CORPUS / "skew.png") == first
    choice = page.evaluate("state.queue[0].pages[0].review.choices[0]")
    assert choice["page"] and choice["original"] == first and choice["proposed"] == skew
    check_download(page, [first])
    clear(page)
    print("PASS user opts out of automatic reading, first OCR exported")
    page.check("#selectReading")
    table = load(page, CORPUS.parent / "validation" / "market.png")
    assert "२" in page.evaluate("state.queue[0].pages[0].review.choices.map(c=>c.proposed)")
    assert "रे" in table
    with page.expect_download() as downloaded:
        check_download(page, [table])
    with ZipFile(downloaded.value.path()) as archive:
        xml = ElementTree.fromstring(archive.read("word/document.xml"))
    rows = xml.findall(".//" + W + "tr")
    cells = [["".join(t.text or "" for t in cell.iter(W+"t")) for cell in row.findall(W+"tc")]
             for row in rows]
    assert cells == [line.split() for line in table.splitlines() if line.strip()], cells
    assert len(cells) == 4 and all(len(row) == 3 for row in cells)
    print("PASS live editable 4x3 table, cell order, uncertain digit remains a suggestion")
    assert not failures, failures
    assert page.evaluate("localStorage.getItem(STORAGE_KEY)") is None


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser.new_page(), parser.parse_args().url)
        browser.close()
