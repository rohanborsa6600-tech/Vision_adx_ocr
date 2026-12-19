(async () => {
  const tests = [];
  const check = (name, value) => tests.push({ name, pass: !!value });
  const engine = LocalOCREngine;
  const vision = OCRVision;
  const canvas = vision.canvas(600, 300);
  const ctx = canvas.getContext("2d");
  function pattern(rects, shade = 0) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 600, 300);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    for (const rect of rects) ctx.fillRect(...rect);
    return vision.analyze(canvas);
  }

  const lines = [30, 65, 100].map(y => [20, y, 540, 18]);
  const cells = [30, 65, 100].flatMap(y => [20, 200, 380].map(x => [x, y, 85, 18]));
  const columns = [30, 65, 100].flatMap(y => [20, 350].map(x => [x, y, 200, 18]));
  const glyphs = [30, 70].flatMap(y =>
    Array.from({ length: 10 }, (_, i) => [20 + i * 30, y, 20, 24]));
  const samples = {
    paragraph: lines, columns, table: cells, character: [[80, 20, 20, 20]],
    word: [[80, 20, 70, 20]], line: [lines[0]], sparse: [lines[0], [20, 250, 480, 15]]
  };
  for (const [kind, rects] of Object.entries(samples)) {
    check("classify " + kind, pattern(rects).kind === kind);
  }

  check("low contrast", pattern(lines, 210).faint);
  pattern([]);
  ctx.fillStyle = "black";
  ctx.rotate(2 * Math.PI / 180);
  for (const rect of lines) ctx.fillRect(...rect);
  ctx.resetTransform();
  check("estimate opposing rotation", Math.abs(vision.analyze(canvas).angle + 2) <= 0.5);
  const info = pattern(glyphs);
  check("isolate repeated glyph bands", info.grid?.strips.length === 2);
  const expanded = vision.expandGrid(canvas, info.grid);
  check("expand clear gutters", expanded.width > canvas.width);
  const original = canvas.toDataURL();
  const copy = vision.crop(canvas, null, 2, 3, 200000);
  check("controlled pixels", copy.width * copy.height <= 202000);
  vision.enhance(copy, true);
  check("adaptive threshold binary", copy.getContext("2d").getImageData(0, 0, copy.width, copy.height)
    .data.every(v => v === 0 || v === 255));
  const mark = vision.crop(canvas, {x0: 20, y0: 30, x1: 40, y1: 54}, 2);
  check("padded zoom", mark.width > 40 && mark.height > 48);
  vision.enhance(mark, false);
  check("non-destructive preprocessing", original === canvas.toDataURL());
  check("script switching", engine.flags("संपर्क abc").includes("लिपी बदल"));
  check("digits are not Latin script", !engine.flags("मूल्य 123").includes("लिपी बदल"));
  check("detached matra", engine.flags("क ी").length);
  check("visarga", engine.flags("दु:ख").length);
  check("do not score empty confidence", engine.score({ text: "", confidence: 100 }) === -Infinity);
  const word = text => ({
    text, bbox: { y0: 0, y1: 20 },
    symbols: Array.from(text, (s, i) => ({ text:s, bbox:{ x0:i*24, x1:i*24+8 } }))
  });
  check("space at grapheme boundary", engine.spacing(word("घट")) === "घ ट");
  check("protect numeric values", !engine.spacing(word("१२३")));
  check("keep terminal punctuation", !engine.spacing(word("घर.")));
  for (const text of ["की", "कृ", "र्क", "क्र", "कं", "कः", "कँ", "ज्ञ", "क्ष", "त्र", "ळू", "क्"]) {
    check("preserve " + text, !engine.spacing(word(text)));
  }

  // Inject recognition responses only in this test page. Live tests exercise actual models.
  pattern(lines);
  const url = canvas.toDataURL();
  const source = "मूळ काेणाचे";
  const low = { text:source, confidence:45, words:[], lines:[], blocks:[], paragraphs:[] };
  engine.read = async () => ({...low});
  engine.candidate = async () => ({text:"दुसरे", confidence:99});
  const comparison = await engine.scan(url, { otsu:true });
  check("higher scoring alternate needs consent", comparison.text === source &&
    comparison.review.choices[0]?.proposed === "दुसरे");
  engine.read = async () => ({...low, text:"", lines:[{text:source}]});
  const partial = await engine.scan(url, {otsu:true});
  check("protect structured OCR", LayoutAnalyzer.sourceText(partial) === source);
  engine.read = async () => ({...low, text:""});
  const recovered = await engine.scan(url, {});
  check("recover empty reading without stale coordinates", recovered.text === "दुसरे" &&
    recovered.review.firstText === "" && !recovered.lines.length);
  let attempts = 0;
  engine.read = async () => ({...low, words:["ज्ञ","ळ","क्ष","घ"].map(text =>
    ({text, confidence:20, bbox:{x0:20,x1:42,y0:30,y1:55}}))});
  engine.candidate = async () => { attempts++; return {text:"क", confidence:75}; };
  const retry = await engine.scan(url, {});
  check("bounded word retries", attempts === 2 && retry.review.choices.length === 2);
  engine.candidate = async () => {throw Error("retry failed");};
  check("failure preserves primary", (await engine.scan(url, {})).text === source);

  const calls = [];
  window.Tesseract = {createWorker: async (langs, oem, options) => {
    calls.push({langs, options});
    return { terminate: async () => {} };
  }};
  await engine.init({});
  await engine.init({});
  check("reuse Marathi-only worker", calls.length === 1 && calls[0].langs.join() === "mar");
  await engine.init({model:"fast", hindi:true});
  await engine.init({model:"best", english:true});
  check("ordered language selection", calls[1].langs.join() === "mar,hin" &&
    calls[2].langs.join() === "mar,eng");
  check("distinct model paths and no cross-model cache",
    calls[1].options.langPath.includes("tessdata_fast") &&
    calls[2].options.langPath.includes("tessdata_best") &&
    calls.slice(1).every(c => c.options.cacheMethod === "none"));

  const failed = tests.filter(t => !t.pass).length;
  document.querySelector("#results").textContent = tests.map(t =>
    (t.pass ? "PASS " : "FAIL ") + t.name).join("\n") +
    `\nSUMMARY: Total=${tests.length}, Failed=${failed}`;
})().catch(error => { document.querySelector("#results").textContent = "ERROR " + error.stack; });
