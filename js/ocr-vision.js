// Geometry only. No dictionary, language-specific answers, or sample identifiers.
window.OCRVision = {
  modes: { paragraph: 6, columns: 3, table: 6, character: 10, sparse: 11, word: 8, line: 7 },

  canvas(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    return canvas;
  },

  async decode(source) {
    const image = new Image();
    const blob = source instanceof Blob;
    image.src = blob ? URL.createObjectURL(source) : source;
    try {
      await image.decode();
      return image;
    } finally {
      if (blob) URL.revokeObjectURL(image.src);
    }
  },

  // Projection profiles on a bounded thumbnail. Keep detached vowel signs near their base.
  analyze(image) {
    const scale = Math.min(1, 800 / Math.max(image.width, image.height));
    const small = this.canvas(image.width * scale, image.height * scale);
    const { width: w, height: h } = small;
    const ctx = small.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    small.width = small.height = 0;
    const gray = new Uint8Array(w * h);
    const hist = new Uint32Array(256);
    for (let i = 0; i < gray.length; i++) {
      const k = i * 4;
      gray[i] = (pixels[k] * 3 + pixels[k + 1] * 6 + pixels[k + 2]) / 10;
      hist[gray[i]]++;
    }
    const percentile = fraction => {
      let n = Math.max(1, Math.floor(gray.length * fraction));
      return hist.findIndex(count => (n -= count) <= 0);
    };
    const light = percentile(0.92);
    const dark = percentile(0.001);
    const cutoff = light - Math.max(6, (light - dark) * 0.35);
    const points = [];
    const rows = new Uint16Array(h);
    const cols = new Uint16Array(w);
    let left = w, right = 0, top = h, bottom = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (gray[y * w + x] >= cutoff) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        rows[y]++;
        cols[x]++;
        if (points.length < 32000) points.push(y * w + x);
      }
    }
    if (!points.length) return { kind: "sparse", angle: 0, faint: true, height: 0 };
    const width = right - left + 1;
    const height = bottom - top + 1;
    const bands = [];
    for (let y = top; y <= bottom; y++) {
      if (!rows[y]) continue;
      const last = bands.at(-1);
      if (!last || y - last.end > 3) bands.push({ start: y, end: y });
      else last.end = y;
    }
    const heights = bands.map(b => b.end - b.start + 1).sort((a, b) => a - b);
    const line = heights[Math.floor(heights.length / 2)];
    let gaps = 0, run = 0;
    for (let x = left; x <= right; x++) {
      if (!cols[x]) run++;
      else {
        if (run > Math.max(line * 1.4, width * 0.055)) gaps++;
        run = 0;
      }
    }
    // Repeated short islands separated by clear vertical gutters suggest a glyph grid.
    const strips = [];
    for (const band of bands) {
      const parts = [];
      for (let x = left; x <= right; x++) {
        let y = band.start;
        while (y <= band.end && gray[y * w + x] >= cutoff) y++;
        if (y > band.end) continue;
        const last = parts.at(-1);
        if (!last || x - last.end > Math.max(2, line * 0.14)) parts.push({ start: x, end: x });
        else last.end = x;
      }
      strips.push({ ...band, parts });
    }
    const grid = strips.length >= 2 && strips.every(row =>
      row.parts.length >= 5 && row.parts.length * line * 1.8 > width);
    const ruled = rows.some(n => n > width * 0.9) && cols.some(n => n > height * 0.9);
    let kind = "paragraph";
    if (bands.length === 1) {
      kind = width < height * 1.45 ? "character" : width < height * 5 && !gaps ? "word" : "line";
    } else if (grid || ruled || gaps >= 2) kind = "table";
    else if (gaps && bands.length >= 3) kind = "columns";
    else if (height > line * bands.length * 3) kind = "sparse";

    // A horizontal headline concentrates ink in fewer rows after deskew.
    const energy = angle => {
      const bins = new Uint16Array(h + 128);
      const slope = Math.tan(angle * Math.PI / 180);
      let sum = 0;
      for (const pos of points) {
        const row = 64 + Math.floor(pos / w) + Math.round((pos % w) * slope);
        sum += 2 * bins[row]++ + 1;
      }
      return sum;
    };
    let angle = 0, best = energy(0) * 1.12;
    if (width > 80) {
      for (let a = -4; a <= 4; a += 0.5) {
        const score = energy(a);
        if (score > best) { best = score; angle = a; }
      }
    }
    return {
      grid: grid ? { strips, scale, line } : null, kind, angle, faint: light - dark < 100, height: line / scale,
      box: { x0: left / scale, y0: top / scale, x1: (right + 1) / scale, y1: (bottom + 1) / scale }
    };
  },

  // Work on a separate white-backed canvas. Include padding around marks and rotated corners.
  crop(image, box, zoom, angle = 0, budget = 3200000) {
    const pad = box ? Math.max(6, (box.y1 - box.y0) * 0.15) : 0;
    const x = box ? box.x0 - pad : 0, y = box ? box.y0 - pad : 0;
    const w = box ? box.x1 - x + pad : image.width;
    const h = box ? box.y1 - y + pad : image.height;
    const rad = angle * Math.PI / 180;
    const rw = w + h * Math.abs(Math.sin(rad)), rh = h + w * Math.abs(Math.sin(rad));
    const scale = Math.min(zoom, Math.sqrt(budget / (rw * rh)), 8192 / Math.max(rw, rh));
    const canvas = this.canvas(Math.ceil(rw * scale), Math.ceil(rh * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.scale(scale, scale);
    ctx.drawImage(image, x, y, w, h, -w / 2, -h / 2, w, h);
    return canvas;
  },

  // Widen existing clear gutters, retaining the original order and all source columns.
  // OCR from this comparison canvas is always offered for review, never spliced into text.
  expandGrid(image, { strips, scale, line }) {
    const extra = Math.ceil(line * 0.6 / scale);
    const width = image.width + extra * Math.max(...strips.map(row => row.parts.length));
    const ratio = Math.min(1, Math.sqrt(3200000 / (width * image.height)), 8192 / width);
    const canvas = this.canvas(width * ratio, image.height * ratio);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(ratio, ratio);
    let top = 0;
    strips.forEach((row, i) => {
      const bottom = i + 1 === strips.length ? image.height :
        Math.round((row.end + strips[i+1].start) / (2 * scale));
      let x = 0;
      row.parts.forEach((part, j) => {
        const end = j + 1 === row.parts.length ? image.width :
          Math.round((part.end + row.parts[j+1].start) / (2 * scale));
        ctx.drawImage(image, x, top, end - x, bottom - top, x + j * extra, top, end - x, bottom - top);
        x = end;
      });
      top = bottom;
    });
    return canvas;
  },

  // Separable sliding local mean. The original pixels are never overwritten.
  enhance(canvas, binary) {
    const { width: w, height: h } = canvas;
    const ctx = canvas.getContext("2d");
    const frame = ctx.getImageData(0, 0, w, h);
    const data = frame.data;
    const gray = new Uint8Array(w * h);
    const sums = new Uint32Array(w);
    for (let i = 0; i < gray.length; i++) {
      gray[i] = (3 * data[4*i] + 6 * data[4*i+1] + data[4*i+2]) / 10;
    }
    const r = 15;
    for (let y = 0; y < h; y++) {
      for (let dy = y ? y + r : 0; dy <= Math.min(h - 1, y + r); dy++) {
        for (let x = 0; x < w; x++) sums[x] += gray[dy * w + x];
      }
      if (y > r) for (let x = 0; x < w; x++) sums[x] -= gray[(y - r - 1) * w + x];
      const count = Math.min(h, y + r + 1) - Math.max(0, y - r);
      let total = 0;
      for (let x = 0; x < w; x++) {
        for (let dx = x ? x + r : 0; dx <= Math.min(w - 1, x + r); dx++) total += sums[dx];
        if (x > r) total -= sums[x - r - 1];
        const mean = total / (count * (Math.min(w, x + r + 1) - Math.max(0, x - r)));
        const i = y * w + x;
        // Smooth low-amplitude noise only, keeping high-contrast dots intact.
        let g = gray[i];
        if (x && x + 1 < w && Math.abs(gray[i-1] - g) < 12 && Math.abs(gray[i+1] - g) < 12) {
          g = (gray[i-1] + 2 * g + gray[i+1]) / 4;
        }
        const out = binary ? (g < mean - 8 ? 0 : 255) : g + 1.2 * (g - mean);
        data[4*i] = data[4*i+1] = data[4*i+2] = out;
      }
    }
    ctx.putImageData(frame, 0, 0);
  }
};
