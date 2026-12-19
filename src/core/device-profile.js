// Adaptive device profile (Phase 7.1): bound WASM worker count and
// canvas sizes on memory-constrained devices (iPad/iPhone Safari,
// low-memory or few-core machines) so a large book does not trigger
// a tab reload. Pure logic, unit-tested; detection inputs are
// injectable so tests never depend on the host.
//
// Profiles:
// - constrained (iOS/iPadOS, deviceMemory <= 2 GB, or <= 2 cores):
//   primary worker + at most 1 cached candidate worker (total <= 2),
//   smaller preview cap, OCR render cap 9 MP (an A4 page at 300 dpi
//   is ~8.7 MP, so standard pages lose nothing), candidate workers
//   recycled every 25 pages and the primary every 50 pages to bound
//   WASM heap growth over a long book.
// - standard: previous behaviour (2 cached candidates, 16 MP preview,
//   12 MP OCR cap, no forced recycling).
// Recycling only terminates/recreates workers between pages with the
// same models; it never changes recognition inputs or parameters.

export const PROFILES = Object.freeze({
  constrained: Object.freeze({
    name: 'constrained',
    maxCachedCandidateWorkers: 1,
    maxTotalWorkers: 2,
    previewMaxPixels: 8 * 1024 * 1024,
    ocrMaxPixels: 9 * 1024 * 1024,
    ocrMaxWidth: 3200,
    recycleCandidateEveryPages: 25,
    recyclePrimaryEveryPages: 50,
  }),
  standard: Object.freeze({
    name: 'standard',
    maxCachedCandidateWorkers: 2,
    maxTotalWorkers: 3,
    previewMaxPixels: 16 * 1024 * 1024,
    ocrMaxPixels: 12 * 1024 * 1024,
    ocrMaxWidth: 3600,
    recycleCandidateEveryPages: 0, // 0 = never force-recycle
    recyclePrimaryEveryPages: 0,
  }),
});

/**
 * Classify a device from navigator-like signals.
 * @param {{userAgent?:string, platform?:string, maxTouchPoints?:number,
 *          deviceMemory?:number, hardwareConcurrency?:number}} [env]
 * @returns {{profile:object, isIPad:boolean, isIOS:boolean,
 *            lowMemory:boolean, fewCores:boolean, reasons:string[]}}
 */
export function detectDeviceProfile(env = {}) {
  const ua = String(env.userAgent || '');
  const platform = String(env.platform || '');
  const touch = Number(env.maxTouchPoints) || 0;
  // iPadOS 13+ Safari reports a desktop Macintosh UA/platform; the
  // touch-point count is the reliable distinguisher from a real Mac.
  const isIPad = /iPad/.test(ua) || (platform === 'MacIntel' && touch > 1);
  const isIOS = isIPad || /iPhone|iPod/.test(ua);
  const mem = Number(env.deviceMemory);
  const lowMemory = Number.isFinite(mem) && mem > 0 && mem <= 2;
  const cores = Number(env.hardwareConcurrency);
  const fewCores = Number.isFinite(cores) && cores > 0 && cores <= 2;
  const reasons = [];
  if (isIPad) reasons.push('ipad');
  else if (isIOS) reasons.push('ios');
  if (lowMemory) reasons.push('low-memory');
  if (fewCores) reasons.push('few-cores');
  const constrained = isIOS || lowMemory || fewCores;
  return {
    profile: constrained ? PROFILES.constrained : PROFILES.standard,
    isIPad, isIOS, lowMemory, fewCores, reasons,
  };
}

/** Detect from the live navigator (browser); standard elsewhere. */
export function currentDeviceProfile() {
  const nav = globalThis.navigator || {};
  return detectDeviceProfile({
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
    deviceMemory: nav.deviceMemory, // undefined on Safari: iOS rule covers iPad
    hardwareConcurrency: nav.hardwareConcurrency,
  });
}
