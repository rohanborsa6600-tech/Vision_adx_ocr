// Device hints only lower the initial allocation. Every profile uses one OCR worker.
const profiles = {
  low:      { batch: 5,  pixels: 4800000,  preview: 480000,  figuresMiB: 16, dpi: 220 },
  balanced: { batch: 10, pixels: 14000000, preview: 1000000, figuresMiB: 48, dpi: 260 },
  high:     { batch: 25, pixels: 14000000, preview: 1600000, figuresMiB: 80, dpi: 300 }
};

function initialMode(nav = navigator, coarse = matchMedia("(pointer: coarse)").matches) {
  const mobile = coarse || /Android|iPad|iPhone|Mobile/i.test(nav.userAgent) ||
    (nav.maxTouchPoints > 1 && /Mac/.test(nav.platform));
  const constrained = (nav.deviceMemory > 0 && nav.deviceMemory <= 4) ||
    (nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2);
  return mobile || constrained ? "low" : "balanced";
}

function performanceSettings() {
  const mode = document.getElementById("performanceMode").value;
  const batch = Number(document.getElementById("batchSize").value);
  return { ...profiles[mode], mode, batch: [1, 5, 10, 25].includes(batch) ? batch : 5 };
}

function configureMode() {
  const profile = performanceSettings();
  const selected = profiles[profile.mode];
  document.getElementById("batchSize").value = selected.batch;
  document.getElementById("dpiSelect").value = selected.dpi;
  document.getElementById("dpiSelect").dispatchEvent(new Event("change"));
}

function yieldToBrowser(delay = 0) {
  return new Promise(resolve => setTimeout(resolve, delay));
}
