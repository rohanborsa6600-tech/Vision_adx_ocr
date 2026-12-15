const CACHE_NAME = 'vision-adx-ocr-gh-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/liquid-glass.css',
  './js/app.js',
  './js/pdf-slicer.js',
  './js/ocr-local.js',
  './js/marathi-audit.js',
  './js/docx-builder.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((res) => res || fetch(e.request))
  );
});
