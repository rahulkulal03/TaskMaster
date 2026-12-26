export interface TelegramVideoEntry {
  messageId: number;
  fileId: string;
  fileUniqueId: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  duration: number;
  date: number;
  streamUrl: string;
}

export interface TelegramStatusResult {
  configured: boolean;
  connected: boolean;
  botName: string;
  botUsername: string;
  channelId: string;
  channelTitle?: string;
  isAdmin?: boolean;
  cachedVideosCount: number;
  message: string;
}

export interface TelegramVideoPayload {
  ok: boolean;
  status: number;
  error?: string;
  contentType?: string;
  buffer?: Buffer;
  totalSize?: number;
  rangeStart?: number;
  rangeEnd?: number;
  response?: globalThis.Response;
}

const DEFAULT_CHANNEL_ID = '-1006041489632';
const DEFAULT_BOT_NAME = 'TaskMasterBot';
const DEFAULT_BOT_USERNAME = '@TaskMasterExerciseBot';

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{20,256}$/;
const FILE_PATH_PATTERN = /^[A-Za-z0-9_./-]{1,256}$/;
const CHANNEL_ID_PATTERN = /^-100\d{5,20}$/;

const FILE_PATH_CACHE_TTL_MS = 45 * 60 * 1000;
const FILE_PATH_CACHE_MAX = 1000;
const UPDATES_SYNC_COOLDOWN_MS = 15 * 1000;
const MAX_VIDEO_BYTES = 20 * 1024 * 1024; // Standard Telegram Bot API getFile limit

// Strictly bounded in-memory LRU cache for fast repeat Range slicing & instant loops
const VIDEO_BUFFER_CACHE_MAX_BYTES = 128 * 1024 * 1024; // 128 MB total ceiling (~90+ warm clips)
const VIDEO_BUFFER_ITEM_MAX_BYTES = 6 * 1024 * 1024;    // Cache clips up to 6 MB each

interface CachedVideoBuffer {
  buffer: Buffer;
  contentType: string;
}

const filePathCache = new Map<string, { filePath: string; expiresAt: number }>();
const inflightFilePaths = new Map<
  string,
  Promise<{
    ok: boolean;
    filePath?: string;
    fileSize?: number;
    token?: string;
    status: number;
    error?: string;
  }>
>();
const videoBufferCache = new Map<string, CachedVideoBuffer>();
const inflightVideoFetches = new Map<string, Promise<CachedVideoBuffer | null>>();
let videoBufferCacheBytes = 0;

const videoIndex = new Map<number, TelegramVideoEntry>();
let lastUpdateOffset = 0;
let lastSyncAt = 0;

function getCachedBuffer(fileId: string): CachedVideoBuffer | null {
  const entry = videoBufferCache.get(fileId);
  if (!entry) return null;
  // Refresh LRU position
  videoBufferCache.delete(fileId);
  videoBufferCache.set(fileId, entry);
  return entry;
}

function setCachedBuffer(fileId: string, entry: CachedVideoBuffer): void {
  const size = entry.buffer.byteLength;
  if (size <= 0 || size > VIDEO_BUFFER_ITEM_MAX_BYTES) return;

  const existing = videoBufferCache.get(fileId);
  if (existing) {
    videoBufferCacheBytes -= existing.buffer.byteLength;
    videoBufferCache.delete(fileId);
  }

  while (videoBufferCacheBytes + size > VIDEO_BUFFER_CACHE_MAX_BYTES && videoBufferCache.size > 0) {
    const oldestKey = videoBufferCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = videoBufferCache.get(oldestKey);
    videoBufferCache.delete(oldestKey);
    if (oldest) videoBufferCacheBytes -= oldest.buffer.byteLength;
  }

  videoBufferCache.set(fileId, entry);
  videoBufferCacheBytes += size;
}

function parseByteRange(
  rangeHeader: string | undefined,
  totalSize: number
): { start: number; end: number } | 'unsatisfiable' | null {
  if (!rangeHeader) return null;
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/.exec(trimmed);
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  if (!rawStart && rawEnd) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'unsatisfiable';
    const start = Math.max(0, totalSize - suffix);
    return { start, end: totalSize - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Math.min(Number(rawEnd), totalSize - 1) : totalSize - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
    return 'unsatisfiable';
  }
  return { start, end };
}

function getTelegramConfig() {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const rawChannelId = (process.env.TELEGRAM_CHANNEL_ID || DEFAULT_CHANNEL_ID).trim();
  const channelId = CHANNEL_ID_PATTERN.test(rawChannelId) ? rawChannelId : DEFAULT_CHANNEL_ID;
  const botUsername = (process.env.TELEGRAM_BOT_USERNAME || DEFAULT_BOT_USERNAME).trim();
  return {
    token,
    configured: token.length > 0,
    channelId,
    botName: DEFAULT_BOT_NAME,
    botUsername,
  };
}

function sanitizeErrorText(raw: string | undefined, token: string): string {
  if (!raw) return 'Telegram API request failed.';
  return token ? raw.split(token).join('[REDACTED]') : raw;
}

function isSafeFilePath(filePath: string): boolean {
  if (!FILE_PATH_PATTERN.test(filePath)) return false;
  if (filePath.startsWith('/') || filePath.includes('..') || filePath.includes('//')) return false;
  return true;
}

export function isValidTelegramFileId(fileId: string): boolean {
  return FILE_ID_PATTERN.test(fileId);
}

function guessMimeType(filePath: string, fallback?: string): string {
  if (fallback && fallback.toLowerCase().startsWith('video/')) {
    return fallback.toLowerCase();
  }
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.m4v')) return 'video/x-m4v';
  return 'video/mp4';
}

function isAllowedVideoPath(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return (
    lower.startsWith('videos/') ||
    lower.startsWith('animations/') ||
    lower.endsWith('.mp4') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.mov') ||
    lower.endsWith('.m4v')
  );
}

function extractVideoFromPost(post: any): TelegramVideoEntry | null {
  if (!post || typeof post.message_id !== 'number') return null;

  const videoObj =
    post.video ||
    (post.document && String(post.document.mime_type || '').startsWith('video/')
      ? post.document
      : null);
  if (!videoObj || typeof videoObj.file_id !== 'string' || !isValidTelegramFileId(videoObj.file_id)) {
    return null;
  }

  const caption = typeof post.caption === 'string' ? post.caption.trim() : '';
  const rawFileName = typeof videoObj.file_name === 'string' ? videoObj.file_name.trim() : '';
  const fallbackName = rawFileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
  const title = (caption || fallbackName || `Exercise Video ${post.message_id}`).slice(0, 120);
  const fileName = (rawFileName || `exercise-${post.message_id}.mp4`).replace(/[/\\]/g, '').slice(0, 120);

  return {
    messageId: post.message_id,
    fileId: videoObj.file_id,
    fileUniqueId: typeof videoObj.file_unique_id === 'string' ? videoObj.file_unique_id : '',
    title,
    fileName,
    mimeType: typeof videoObj.mime_type === 'string' ? videoObj.mime_type : 'video/mp4',
    fileSize: typeof videoObj.file_size === 'number' ? videoObj.file_size : 0,
    duration: typeof videoObj.duration === 'number' ? videoObj.duration : 0,
    date: typeof post.date === 'number' ? post.date : 0,
    streamUrl: `/api/telegram/video/${encodeURIComponent(videoObj.file_id)}`,
  };
}

async function callTelegramApi(
  token: string,
  method: string,
  body?: Record<string, unknown>,
  timeoutMs = 12000
): Promise<{ ok: boolean; result?: any; description?: string; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${TELEGRAM_API_ORIGIN}/bot${token}/${method}`;
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as any;
    return {
      ok: Boolean(res.ok && json?.ok),
      result: json?.result,
      description: sanitizeErrorText(json?.description, token),
      status: res.status,
    };
  } catch (err: any) {
    return {
      ok: false,
      description:
        err?.name === 'AbortError'
          ? 'Telegram API request timed out.'
          : 'Unable to reach Telegram API.',
      status: 502,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getTelegramStatus(): Promise<TelegramStatusResult> {
  const cfg = getTelegramConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      connected: false,
      botName: cfg.botName,
      botUsername: cfg.botUsername,
      channelId: cfg.channelId,
      cachedVideosCount: videoIndex.size,
      message: 'TELEGRAM_BOT_TOKEN is not set in the server environment secrets yet.',
    };
  }

  const meRes = await callTelegramApi(cfg.token, 'getMe');
  if (!meRes.ok || !meRes.result?.id) {
    return {
      configured: true,
      connected: false,
      botName: cfg.botName,
      botUsername: cfg.botUsername,
      channelId: cfg.channelId,
      cachedVideosCount: videoIndex.size,
      message: meRes.description || 'Could not authenticate with Telegram Bot API.',
    };
  }

  const botId = meRes.result.id;
  const actualUsername = meRes.result.username ? `@${meRes.result.username}` : cfg.botUsername;
  const actualName = meRes.result.first_name || cfg.botName;

  const [chatRes, memberRes] = await Promise.all([
    callTelegramApi(cfg.token, 'getChat', { chat_id: cfg.channelId }),
    callTelegramApi(cfg.token, 'getChatMember', { chat_id: cfg.channelId, user_id: botId }),
  ]);

  const memberStatus = memberRes.ok ? String(memberRes.result?.status || '') : '';
  const isAdmin = memberStatus === 'administrator' || memberStatus === 'creator';

  if (!chatRes.ok) {
    return {
      configured: true,
      connected: true,
      botName: actualName,
      botUsername: actualUsername,
      channelId: cfg.channelId,
      isAdmin: false,
      cachedVideosCount: videoIndex.size,
      message: `Bot ${actualUsername} is valid, but cannot access channel ${cfg.channelId}. Add it as an Admin in the channel.`,
    };
  }

  return {
    configured: true,
    connected: true,
    botName: actualName,
    botUsername: actualUsername,
    channelId: cfg.channelId,
    channelTitle: typeof chatRes.result?.title === 'string' ? chatRes.result.title : undefined,
    isAdmin,
    cachedVideosCount: videoIndex.size,
    message: isAdmin
      ? `Connected to ${actualUsername} as Admin on channel ${cfg.channelId}.`
      : `Connected to ${actualUsername}, but it is not marked as an Admin on channel ${cfg.channelId}.`,
  };
}

export async function syncTelegramChannelVideos(force = false): Promise<{
  ok: boolean;
  configured: boolean;
  videos: TelegramVideoEntry[];
  message?: string;
}> {
  const cfg = getTelegramConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      videos: [],
      message: 'TELEGRAM_BOT_TOKEN is not set in the server environment secrets yet.',
    };
  }

  const now = Date.now();
  if (force || now - lastSyncAt >= UPDATES_SYNC_COOLDOWN_MS) {
    let syncedAnyPage = false;
    let lastError: string | undefined;

    for (let page = 0; page < 25; page++) {
      const updRes = await callTelegramApi(cfg.token, 'getUpdates', {
        offset: lastUpdateOffset > 0 ? lastUpdateOffset : undefined,
        limit: 100,
        timeout: 0,
        allowed_updates: ['channel_post', 'edited_channel_post'],
      });

      if (!updRes.ok || !Array.isArray(updRes.result)) {
        lastError = updRes.description;
        break;
      }

      syncedAnyPage = true;
      for (const update of updRes.result) {
        if (typeof update?.update_id === 'number' && update.update_id >= lastUpdateOffset) {
          lastUpdateOffset = update.update_id + 1;
        }
        const post = update?.channel_post || update?.edited_channel_post;
        if (!post) continue;
        if (String(post?.chat?.id ?? '') !== cfg.channelId) continue;

        const entry = extractVideoFromPost(post);
        if (entry) {
          videoIndex.set(entry.messageId, entry);
        }
      }

      if (updRes.result.length < 100) {
        break;
      }
    }

    if (syncedAnyPage) {
      lastSyncAt = now;
    } else if (videoIndex.size === 0) {
      return {
        ok: false,
        configured: true,
        videos: [],
        message: lastError || 'Could not read channel updates from Telegram.',
      };
    }
  }

  const videos = Array.from(videoIndex.values()).sort((a, b) => a.messageId - b.messageId);
  return { ok: true, configured: true, videos };
}

export async function resolveTelegramFilePath(fileId: string): Promise<{
  ok: boolean;
  filePath?: string;
  fileSize?: number;
  token?: string;
  status: number;
  error?: string;
}> {
  if (!isValidTelegramFileId(fileId)) {
    return { ok: false, status: 400, error: 'Invalid Telegram file identifier.' };
  }

  const cfg = getTelegramConfig();
  if (!cfg.configured) {
    return { ok: false, status: 503, error: 'Telegram bot is not configured yet.' };
  }

  const now = Date.now();
  const cached = filePathCache.get(fileId);
  if (cached && cached.expiresAt > now && isSafeFilePath(cached.filePath)) {
    return { ok: true, filePath: cached.filePath, token: cfg.token, status: 200 };
  }

  const inflight = inflightFilePaths.get(fileId);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const info = await callTelegramApi(cfg.token, 'getFile', { file_id: fileId });
      if (!info.ok || typeof info.result?.file_path !== 'string') {
        return {
          ok: false,
          status: info.status === 400 ? 404 : 502,
          error: info.description || 'Video could not be loaded from Telegram.',
        };
      }

      const fileSize = typeof info.result?.file_size === 'number' ? info.result.file_size : 0;
      if (fileSize > MAX_VIDEO_BYTES) {
        return {
          ok: false,
          status: 413,
          error: 'Telegram Bot API only serves files up to 20 MB.',
        };
      }

      const filePath = info.result.file_path;
      if (!isSafeFilePath(filePath) || !isAllowedVideoPath(filePath)) {
        return { ok: false, status: 403, error: 'Only video files can be streamed from Telegram.' };
      }

      if (filePathCache.size >= FILE_PATH_CACHE_MAX) {
        const oldestKey = filePathCache.keys().next().value;
        if (oldestKey) filePathCache.delete(oldestKey);
      }
      filePathCache.set(fileId, { filePath, expiresAt: Date.now() + FILE_PATH_CACHE_TTL_MS });

      return { ok: true, filePath, fileSize, token: cfg.token, status: 200 };
    } finally {
      inflightFilePaths.delete(fileId);
    }
  })();

  inflightFilePaths.set(fileId, task);
  return task;
}

function encodeTelegramPath(filePath: string): string {
  return filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function fetchWithTimeout(url: string, timeoutMs = 18000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFullVideoIntoCache(
  fileId: string,
  filePath: string,
  token: string
): Promise<CachedVideoBuffer | null> {
  const existing = inflightVideoFetches.get(fileId);
  if (existing) return existing;

  const task = (async () => {
    try {
      let currentPath = filePath;
      let currentToken = token;
      let upstream: globalThis.Response | null = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const url = `${TELEGRAM_API_ORIGIN}/file/bot${currentToken}/${encodeTelegramPath(currentPath)}`;
          upstream = await fetchWithTimeout(url, 18000);
          if (upstream.status === 404 && filePathCache.has(fileId)) {
            filePathCache.delete(fileId);
            const refreshed = await resolveTelegramFilePath(fileId);
            if (refreshed.ok && refreshed.filePath && refreshed.token) {
              currentPath = refreshed.filePath;
              currentToken = refreshed.token;
              upstream = await fetchWithTimeout(
                `${TELEGRAM_API_ORIGIN}/file/bot${currentToken}/${encodeTelegramPath(currentPath)}`,
                18000
              );
            }
          }
          if (upstream.ok) break;
          if (attempt === 0 && (upstream.status === 429 || upstream.status >= 500)) {
            await new Promise((r) => setTimeout(r, 350));
            continue;
          }
          break;
        } catch {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
            continue;
          }
          return null;
        }
      }

      if (!upstream || !upstream.ok) return null;

      const contentType = guessMimeType(currentPath, upstream.headers.get('content-type') || undefined);
      const arr = await upstream.arrayBuffer();
      const buffer = Buffer.from(arr);
      if (buffer.byteLength === 0) return null;

      const entry: CachedVideoBuffer = { buffer, contentType };
      setCachedBuffer(fileId, entry);
      return entry;
    } catch {
      return null;
    } finally {
      inflightVideoFetches.delete(fileId);
    }
  })();

  inflightVideoFetches.set(fileId, task);
  return task;
}

export async function fetchTelegramVideoStream(
  fileId: string,
  rangeHeader?: string
): Promise<TelegramVideoPayload> {
  if (!isValidTelegramFileId(fileId)) {
    return { ok: false, status: 400, error: 'Invalid Telegram file identifier.' };
  }

  // Fast path: serve straight from bounded LRU cache with instant Range slicing (~1-2 ms)
  const cached = getCachedBuffer(fileId);
  if (cached) {
    const totalSize = cached.buffer.byteLength;
    const range = parseByteRange(rangeHeader, totalSize);
    if (range === 'unsatisfiable') {
      return { ok: false, status: 416, totalSize, error: 'Requested range not satisfiable.' };
    }
    if (range) {
      return {
        ok: true,
        status: 206,
        contentType: cached.contentType,
        buffer: cached.buffer.subarray(range.start, range.end + 1),
        totalSize,
        rangeStart: range.start,
        rangeEnd: range.end,
      };
    }
    return {
      ok: true,
      status: 200,
      contentType: cached.contentType,
      buffer: cached.buffer,
      totalSize,
    };
  }

  const resolved = await resolveTelegramFilePath(fileId);
  if (!resolved.ok || !resolved.filePath || !resolved.token) {
    return { ok: false, status: resolved.status, error: resolved.error };
  }

  // For normal clips (<= 6 MB), deduplicate upstream download & cache for instant loops/scrubbing
  if (!resolved.fileSize || resolved.fileSize <= VIDEO_BUFFER_ITEM_MAX_BYTES) {
    const loaded = await fetchFullVideoIntoCache(fileId, resolved.filePath, resolved.token);
    if (loaded) {
      const totalSize = loaded.buffer.byteLength;
      const range = parseByteRange(rangeHeader, totalSize);
      if (range === 'unsatisfiable') {
        return { ok: false, status: 416, totalSize, error: 'Requested range not satisfiable.' };
      }
      if (range) {
        return {
          ok: true,
          status: 206,
          contentType: loaded.contentType,
          buffer: loaded.buffer.subarray(range.start, range.end + 1),
          totalSize,
          rangeStart: range.start,
          rangeEnd: range.end,
        };
      }
      return {
        ok: true,
        status: 200,
        contentType: loaded.contentType,
        buffer: loaded.buffer,
        totalSize,
      };
    }
  }

  // Fallback for large clips (> 6 MB): stream directly with Range pass-through
  const headers: Record<string, string> = {};
  if (typeof rangeHeader === 'string' && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
    headers.Range = rangeHeader.trim();
  }

  try {
    const upstream = await fetch(
      `${TELEGRAM_API_ORIGIN}/file/bot${resolved.token}/${encodeTelegramPath(resolved.filePath)}`,
      { headers }
    );
    if (!upstream.ok && upstream.status !== 206) {
      return {
        ok: false,
        status: upstream.status === 404 ? 404 : 502,
        error: 'Failed to stream video from Telegram.',
      };
    }
    const contentType = guessMimeType(
      resolved.filePath,
      upstream.headers.get('content-type') || undefined
    );
    return {
      ok: true,
      status: upstream.status,
      response: upstream,
      contentType,
    };
  } catch {
    return { ok: false, status: 502, error: 'Unable to reach Telegram video storage.' };
  }
}
