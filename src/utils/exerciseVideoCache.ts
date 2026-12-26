import { isCrossOriginUrl, resolveApiUrl } from './apiUrl';

export interface CachedVideoMeta {
  url: string;
  sizeBytes: number;
  downloadedAt: number;
  exerciseName?: string;
  title?: string;
  fileName?: string;
  savedPath?: string;
}

export interface BatchDownloadState {
  active: boolean;
  completed: number;
  total: number;
  failed: number;
  currentTitle?: string;
}

const META_STORAGE_KEY = 'taskmaster_downloaded_videos_v1';
const VIDEO_CACHE_NAME = 'taskmaster-exercise-videos-v1';

type CacheListener = () => void;
const listeners = new Set<CacheListener>();

const inflightDownloads = new Map<string, Promise<boolean>>();
const downloadProgress = new Map<string, number>();
const batchStates = new Map<string, BatchDownloadState>();
const inflightBatches = new Map<string, Promise<BatchDownloadState>>();
let cacheReconciled = false;

function emitChange(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  });
}

export function subscribeVideoCacheChanges(listener: CacheListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isVideoCacheSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof caches !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof fetch === 'function'
  );
}

export function isNativeFileManagerSupported(): boolean {
  return false;
}

export function isSafeVideoUrl(rawUrl: string | undefined | null): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeUrl(rawUrl: string): string {
  const resolved = resolveApiUrl(rawUrl);
  try {
    return new URL(resolved, window.location.origin).href;
  } catch {
    return resolved;
  }
}

function readMetaMap(): Record<string, CachedVideoMeta> {
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, CachedVideoMeta>;
  } catch {
    return {};
  }
}

function writeMetaMap(map: Record<string, CachedVideoMeta>): void {
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors on tiny metadata map
  }
}

/**
 * Reconciles metadata in localStorage against the real in-app Cache API so
 * old File Manager-only metadata entries never falsely show as cached offline.
 */
async function reconcileCacheMeta(): Promise<void> {
  if (cacheReconciled || !isVideoCacheSupported()) return;
  cacheReconciled = true;
  try {
    const cache = await caches.open(VIDEO_CACHE_NAME);
    const meta = readMetaMap();
    let changed = false;
    for (const key of Object.keys(meta)) {
      const hit = await cache.match(key);
      if (!hit) {
        delete meta[key];
        changed = true;
      }
    }
    if (changed) {
      writeMetaMap(meta);
      emitChange();
    }
  } catch {
    // ignore cache reconciliation errors
  }
}

if (typeof window !== 'undefined' && typeof caches !== 'undefined') {
  void reconcileCacheMeta();
}

export function isVideoDownloadedSync(rawUrl?: string | null): boolean {
  if (!isSafeVideoUrl(rawUrl)) return false;
  const key = normalizeUrl(rawUrl);
  const entry = readMetaMap()[key];
  return Boolean(entry && entry.savedPath === 'app-cache');
}

export function getDownloadedVideoMeta(rawUrl?: string | null): CachedVideoMeta | null {
  if (!isSafeVideoUrl(rawUrl)) return null;
  const key = normalizeUrl(rawUrl);
  const entry = readMetaMap()[key];
  if (!entry || entry.savedPath !== 'app-cache') return null;
  return entry;
}

export function getDownloadProgress(rawUrl?: string | null): number | null {
  if (!isSafeVideoUrl(rawUrl)) return null;
  const key = normalizeUrl(rawUrl);
  return downloadProgress.has(key) ? (downloadProgress.get(key) ?? 0) : null;
}

export function isVideoDownloading(rawUrl?: string | null): boolean {
  if (!isSafeVideoUrl(rawUrl)) return false;
  return inflightDownloads.has(normalizeUrl(rawUrl));
}

export function getOfflineVideoStats(): { count: number; totalBytes: number; items: CachedVideoMeta[] } {
  const map = readMetaMap();
  const items = Object.values(map).filter((item) => item.savedPath === 'app-cache');
  const totalBytes = items.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
  return { count: items.length, totalBytes, items };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatVideoFileName(exerciseName?: string): string {
  const cleaned = (exerciseName || 'Exercise Video')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\.\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${cleaned || 'Exercise Video'}.mp4`;
}

export function getBatchDownloadState(batchKey: string): BatchDownloadState | null {
  return batchStates.get(batchKey) || null;
}

/**
 * Reads a locally stored exercise video Blob from the app's private Cache API storage.
 * Returns null if the video has not been downloaded offline inside the app yet.
 */
export async function getCachedVideoBlob(rawUrl: string): Promise<Blob | null> {
  if (!isVideoCacheSupported() || !isSafeVideoUrl(rawUrl)) return null;
  const key = normalizeUrl(rawUrl);
  try {
    const cache = await caches.open(VIDEO_CACHE_NAME);
    const match = await cache.match(key);
    if (!match || !match.ok) return null;
    const blob = await match.blob();
    if (!blob || blob.size === 0) return null;
    return blob;
  } catch {
    return null;
  }
}

/**
 * Removes a single video from in-app offline storage.
 */
export async function removeCachedVideo(rawUrl: string): Promise<boolean> {
  if (!isVideoCacheSupported() || !isSafeVideoUrl(rawUrl)) return false;
  const key = normalizeUrl(rawUrl);
  try {
    const cache = await caches.open(VIDEO_CACHE_NAME);
    await cache.delete(key);
    const meta = readMetaMap();
    if (meta[key]) {
      delete meta[key];
      writeMetaMap(meta);
    }
    emitChange();
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears all offline videos stored inside the app.
 */
export async function clearAllCachedVideos(): Promise<boolean> {
  if (!isVideoCacheSupported()) return false;
  try {
    await caches.delete(VIDEO_CACHE_NAME);
    writeMetaMap({});
    emitChange();
    return true;
  } catch {
    return false;
  }
}

/**
 * Downloads an exercise .mp4 video and stores it directly inside the app's local
 * offline storage (Cache API) so the user can watch it locally inside the app
 * without saving it to the device File Manager or needing internet.
 */
export async function downloadExerciseVideo(
  rawUrl: string,
  exerciseName?: string,
  onProgress?: (percent: number) => void,
  _folderName?: string
): Promise<boolean> {
  if (!isVideoCacheSupported() || !isSafeVideoUrl(rawUrl)) return false;

  const key = normalizeUrl(rawUrl);
  const existingInflight = inflightDownloads.get(key);
  if (existingInflight) return existingInflight;

  const task = (async () => {
    downloadProgress.set(key, 0);
    onProgress?.(0);
    emitChange();

    try {
      // Request persistent storage so the browser keeps downloaded videos safely inside the app
      if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => {});
      }

      const response = await fetch(key, {
        mode: 'cors',
        credentials: isCrossOriginUrl(key) ? 'omit' : 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const rawContentType = response.headers.get('content-type') || 'video/mp4';
      const contentType = rawContentType.toLowerCase().startsWith('video/')
        ? rawContentType
        : 'video/mp4';
      const totalLength = Number(response.headers.get('content-length')) || 0;

      let blob: Blob;
      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const chunks: BlobPart[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            if (totalLength > 0) {
              const pct = Math.min(95, Math.round((received / totalLength) * 95));
              downloadProgress.set(key, pct);
              onProgress?.(pct);
              emitChange();
            }
          }
        }
        blob = new Blob(chunks, { type: contentType });
      } else {
        blob = await response.blob();
      }

      if (!blob || blob.size === 0) {
        return false;
      }

      const cache = await caches.open(VIDEO_CACHE_NAME);
      const cachedResponse = new Response(blob, {
        status: 200,
        statusText: 'OK',
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(blob.size),
          'Accept-Ranges': 'bytes',
        },
      });
      await cache.put(key, cachedResponse);

      const videoTitle = (exerciseName || '').trim() || 'Exercise Video';
      const fileName = formatVideoFileName(videoTitle);

      const meta = readMetaMap();
      meta[key] = {
        url: key,
        sizeBytes: blob.size,
        downloadedAt: Date.now(),
        exerciseName: videoTitle,
        title: videoTitle,
        fileName,
        savedPath: 'app-cache',
      };
      writeMetaMap(meta);

      downloadProgress.set(key, 100);
      onProgress?.(100);
      return true;
    } catch {
      return false;
    } finally {
      inflightDownloads.delete(key);
      downloadProgress.delete(key);
      emitChange();
    }
  })();

  inflightDownloads.set(key, task);
  return task;
}

export async function downloadVideoBatch(
  batchKey: string,
  items: Array<{ url: string; name: string }>,
  folderName?: string
): Promise<BatchDownloadState> {
  const existing = inflightBatches.get(batchKey);
  if (existing) return existing;

  const uniqueMap = new Map<string, { url: string; name: string }>();
  for (const item of items) {
    if (!isSafeVideoUrl(item.url)) continue;
    const norm = normalizeUrl(item.url);
    if (!uniqueMap.has(norm)) {
      uniqueMap.set(norm, { url: item.url, name: item.name });
    }
  }
  const uniqueItems = Array.from(uniqueMap.values());

  if (!isVideoCacheSupported() || uniqueItems.length === 0) {
    return { active: false, completed: 0, total: uniqueItems.length, failed: 0 };
  }

  const state: BatchDownloadState = {
    active: true,
    completed: 0,
    total: uniqueItems.length,
    failed: 0,
  };
  batchStates.set(batchKey, { ...state });
  emitChange();

  const runner = (async () => {
    for (const item of uniqueItems) {
      state.currentTitle = item.name;
      batchStates.set(batchKey, { ...state });
      emitChange();

      const ok = await downloadExerciseVideo(item.url, item.name, undefined, folderName);
      if (ok) {
        state.completed += 1;
      } else {
        state.failed += 1;
      }
      batchStates.set(batchKey, { ...state });
      emitChange();
    }

    state.active = false;
    state.currentTitle = undefined;
    batchStates.delete(batchKey);
    inflightBatches.delete(batchKey);
    emitChange();
    return state;
  })();

  inflightBatches.set(batchKey, runner);
  return runner;
}
