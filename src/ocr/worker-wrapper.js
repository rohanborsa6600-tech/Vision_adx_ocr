// OCR worker wrapper (Phase 4). The Sanskrit model is self-hosted as
// vendor/ocr/san.traineddata.gz.b64.1-4 (base64 text parts; see
// vendor/README.md
// for source, licence and SHA-256 pins) because the repository push
// path accepts UTF-8 text only. This wrapper intercepts exactly the
// san.traineddata.gz fetch inside the Tesseract worker, decodes the
// same-origin .b64 asset, and returns the identical gzip bytes.
// Every other request passes through untouched. No CDN, no external
// request: the .b64 file is fetched from this origin only, and only
// when Sanskrit is actually loaded (on-demand).
(function () {
  var originalFetch = self.fetch.bind(self);
  self.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/san.traineddata.gz') === -1
      || url.indexOf('.b64') !== -1) {
      return originalFetch(input, init);
    }
    var parts = [1, 2, 3, 4].map(function (n) {
      return originalFetch(url + '.b64.' + n).then(function (res) {
        if (!res.ok) throw new Error('Sanskrit model asset missing: ' + res.status);
        return res.text();
      });
    });
    return Promise.all(parts).then(function (texts) {
      var b64 = texts.join('');
      var binary = atob(b64.replace(/\s+/g, ''));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new Response(bytes, {
        status: 200,
        headers: { 'Content-Type': 'application/gzip' },
      });
    });
  };
  importScripts('../../vendor/ocr/worker.min.js');
})();
