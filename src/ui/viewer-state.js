// Viewer state logic (Phase 2). Pure, unit-tested; DOM lives in viewer.js.
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 1.25;

export function clampZoom(z) {
  if (!Number.isFinite(z)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
}
export function zoomIn(z) { return clampZoom(z * ZOOM_STEP); }
export function zoomOut(z) { return clampZoom(z / ZOOM_STEP); }

/** Scale that fits a page of pageW×pageH into boxW×boxH (fit-to-view). */
export function fitScale(pageW, pageH, boxW, boxH) {
  if (!(pageW > 0 && pageH > 0 && boxW > 0 && boxH > 0)) return 1;
  return clampZoom(Math.min(boxW / pageW, boxH / pageH));
}
/** Thumbnail render scale for a target thumbnail width. */
export function thumbnailScale(pageW, targetW = 120) {
  if (!(pageW > 0)) return 0.2;
  // No lower floor: a floor lets a huge-MediaBox page render a
  // multi-thousand-pixel thumbnail canvas (memory DoS, Phase 7).
  return Math.min(1, targetW / pageW);
}

/** Extra scale factor (<=1) so w*h stays within maxPixels. */
export function pixelCapFactor(w, h, maxPixels) {
  if (!(w > 0 && h > 0 && maxPixels > 0)) return 1;
  const px = w * h;
  return px > maxPixels ? Math.sqrt(maxPixels / px) : 1;
}

export class ViewerState {
  constructor() {
    this.kind = null;        // 'pdf' | 'image' | null
    this.name = '';
    this.sizeBytes = 0;
    this.pageCount = 0;
    this.page = 1;           // 1-based
    this.zoom = 1;
    this.fitMode = true;
    this.generation = 0;     // increments per document; stale renders check it
  }
  openDocument({ kind, name, sizeBytes, pageCount }) {
    this.kind = kind;
    this.name = String(name || '');
    this.sizeBytes = sizeBytes || 0;
    this.pageCount = Math.max(0, pageCount | 0);
    this.page = this.pageCount > 0 ? 1 : 0;
    this.zoom = 1;
    this.fitMode = true;
    return ++this.generation;
  }
  closeDocument() {
    this.kind = null; this.name = ''; this.sizeBytes = 0;
    this.pageCount = 0; this.page = 0; this.zoom = 1; this.fitMode = true;
    return ++this.generation;
  }
  get hasDocument() { return this.kind !== null && this.pageCount > 0; }
  goToPage(n) {
    if (!this.hasDocument) return this.page;
    const target = Math.round(Number(n));
    this.page = Number.isFinite(target)
      ? Math.min(this.pageCount, Math.max(1, target)) : this.page;
    return this.page;
  }
  nextPage() { return this.goToPage(this.page + 1); }
  prevPage() { return this.goToPage(this.page - 1); }
  setZoom(z) { this.fitMode = false; this.zoom = clampZoom(z); return this.zoom; }
  zoomIn() { return this.setZoom(zoomIn(this.zoom)); }
  zoomOut() { return this.setZoom(zoomOut(this.zoom)); }
  fit() { this.fitMode = true; return this.zoom; }
  isCurrent(generation) { return generation === this.generation; }
}
