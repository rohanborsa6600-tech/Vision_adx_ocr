// This is a dedicated OCR worker. Only allow known language assets, with SRI.
// Do not put document data, credentials, referrers or user input in model requests.
const models = new Map(Object.entries({
  "mar.traineddata.gz": "sha256-5MINZJq2RuHUbaNfRdNX7qJbfyivSwp68+IFq69r54g=",
  "eng.traineddata.gz": "sha256-RbTLNGckrBd08cNvQvGCuIe82yjr5j5v/5CsQfP8/5E=",
  "hin.traineddata.gz": "sha256-87ag0yDfONiGF4zdcnuQ2/nfPbBTrbMr2c9z8EY82gc=",
  "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_fast@4.1.0/hin.traineddata": "sha256-THP/xZ1JfBhrGdHpD11yHWeOprLid7cZvuTirxInGCU=",
  "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_fast@4.1.0/mar.traineddata": "sha256-C6Py0RaXLnL+nhdryEw46B37ZnD07R9/bI4Won2ny2E=",
  "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_best@4.1.0/mar.traineddata": "sha256-eZQFRWUo/9aIvIFz6pF5wGRhIENqw1CZ3MsXXExw9lI=",
  "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_fast@4.1.0/eng.traineddata": "sha256-fUMivSp3SXJIeWg/w5EstULxmQbIO8waUhMlVkJxcLI=",
  "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_best@4.1.0/eng.traineddata": "sha256-goCu0Hgv4nJXpo6hD+fvMkyg+Nhb0v0UXRwrVgvLZro=",
  "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_best@4.1.0/hin.traineddata": "sha256-vS5lohhK8IoWewviQ56R+l7bxDlDmcovaSuEOuJueNY="
}).map(([url, hash]) =>
  [new URL(url, new URL("../vendor/ocr/", location.href)).href, hash]));
const fetchAsset = self.fetch.bind(self);
self.fetch = request => {
  // The pinned Emscripten core decodes its embedded WASM through a data URL.
  if (typeof request === "string" && request.startsWith("data:application/octet-stream;base64,")) return fetchAsset(request);
  const url = new URL(request.url || request, location.href).href;
  const integrity = models.get(url);
  if (!integrity) throw new Error("Unexpected OCR dependency");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  return fetchAsset(url, { integrity, credentials: "omit", redirect: "error",
    referrerPolicy: "no-referrer", signal: controller.signal }).then(response => {
    if (!response.ok) throw Error("Language file unavailable");
    return response;
  }).finally(() => clearTimeout(timer));
};
// v5.1.1 does not return a worker handle when bootstrap fails. Close the
// failed worker after forwarding its diagnostic, before the next attempt.
const send = self.postMessage.bind(self);
self.postMessage = (message, ...rest) => {
  send(message, ...rest);
  if (message?.status === "reject" && ["load", "loadLanguage", "initialize"].includes(message.action)) {
    self.close();
  }
};
importScripts("../vendor/ocr/worker.min.js");
