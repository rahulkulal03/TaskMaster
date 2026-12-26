import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import {
  issueSessionToken,
  isUsernameAvailable,
  loginWithCredentials,
  registerAccount,
  revokeSessionToken,
  verifySessionToken,
} from './server/authStore.ts';
import {
  fetchTelegramVideoStream,
  getTelegramStatus,
  isValidTelegramFileId,
  syncTelegramChannelVideos,
} from './server/telegram.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const distPath = path.resolve(__dirname, 'dist');

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use('/api/auth', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

const authRateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimitAuth(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: () => void) => {
    const now = Date.now();
    if (authRateBuckets.size > 5000) {
      for (const [k, entry] of authRateBuckets.entries()) {
        if (entry.resetAt <= now) authRateBuckets.delete(k);
      }
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const bucketKey = `${req.path}:${clientIp}`;
    const existing = authRateBuckets.get(bucketKey);
    if (!existing || existing.resetAt <= now) {
      authRateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    existing.count += 1;
    return next();
  };
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Check unique username availability
app.get('/api/auth/check-username', rateLimitAuth(60, 60 * 1000), async (req: Request, res: Response) => {
  try {
    const username = typeof req.query.username === 'string' ? req.query.username : '';
    const result = await isUsernameAvailable(username);
    res.json(result);
  } catch {
    res.status(500).json({ available: false, reason: 'Unable to verify username availability' });
  }
});

// Register with unique username, email, and password
app.post('/api/auth/register', rateLimitAuth(20, 10 * 60 * 1000), async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body || {};
    const result = await registerAccount({ username, email, password });
    res.status(201).json(result);
  } catch (err: any) {
    if (typeof err?.statusCode === 'number') {
      return res.status(err.statusCode).json({ error: err?.message || 'Registration failed' });
    }
    return res.status(500).json({ error: 'Unable to complete registration right now' });
  }
});

// Login with username/email and password
app.post('/api/auth/login', rateLimitAuth(25, 10 * 60 * 1000), async (req: Request, res: Response) => {
  try {
    const { identifier, username, email, password } = req.body || {};
    const result = await loginWithCredentials({ identifier, username, email, password });
    res.json(result);
  } catch (err: any) {
    if (typeof err?.statusCode === 'number') {
      return res.status(err.statusCode).json({ error: err?.message || 'Invalid login credentials' });
    }
    return res.status(500).json({ error: 'Unable to process login request' });
  }
});

// Get currently authenticated user from Bearer token
app.get('/api/auth/me', async (req: Request, res: Response) => {
  try {
    const token = getBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const user = await verifySessionToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    return res.json({ user });
  } catch {
    return res.status(401).json({ error: 'Authentication failed' });
  }
});

// Logout / revoke active Bearer token
app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = getBearerToken(req);
  if (token) {
    revokeSessionToken(token);
  }
  res.json({ ok: true });
});

// Allow native Capacitor Android/iOS WebView origins to stream & cache Telegram videos
// while keeping all auth and other endpoints strictly same-site.
const ALLOWED_MEDIA_ORIGINS = new Set<string>([
  'https://localhost',
  'capacitor://localhost',
]);
if (process.env.APP_URL) {
  try {
    ALLOWED_MEDIA_ORIGINS.add(new URL(process.env.APP_URL).origin);
  } catch {
    // ignore malformed APP_URL
  }
}

app.use('/api/telegram', (req, res, next) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin && ALLOWED_MEDIA_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  }
  if (req.path.startsWith('/video/')) {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

// Telegram Bot connection status (never exposes bot token)
app.get('/api/telegram/status', rateLimitAuth(30, 60 * 1000), async (_req: Request, res: Response) => {
  try {
    const status = await getTelegramStatus();
    res.json(status);
  } catch {
    res.status(500).json({ configured: false, connected: false, message: 'Unable to check Telegram connection.' });
  }
});

// List exercise videos posted to the configured Telegram channel
app.get('/api/telegram/videos', rateLimitAuth(15, 60 * 1000), async (req: Request, res: Response) => {
  try {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    const result = await syncTelegramChannelVideos(force);
    res.status(result.ok || !result.configured ? 200 : 502).json(result);
  } catch {
    res.status(500).json({ ok: false, configured: false, videos: [], message: 'Unable to list Telegram videos.' });
  }
});

// Stream an exercise video from Telegram with HTTP Range support & bounded LRU cache (keeps token server-side)
app.get('/api/telegram/video/:fileId', rateLimitAuth(1500, 60 * 1000), async (req: Request, res: Response) => {
  const fileId = typeof req.params.fileId === 'string' ? req.params.fileId : '';
  if (!isValidTelegramFileId(fileId)) {
    return res.status(400).json({ error: 'Invalid Telegram file identifier.' });
  }

  try {
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const result = await fetchTelegramVideoStream(fileId, rangeHeader);
    if (!result.ok) {
      if (result.status === 416 && typeof result.totalSize === 'number') {
        res.setHeader('Content-Range', `bytes */${result.totalSize}`);
      }
      return res.status(result.status).json({ error: result.error || 'Video unavailable.' });
    }

    res.status(result.status);
    res.setHeader('Content-Type', result.contentType || 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // Fast path: cached buffer slice (instant ~1-2 ms Range response)
    if (result.buffer) {
      res.setHeader('Content-Length', String(result.buffer.byteLength));
      if (
        result.status === 206 &&
        typeof result.rangeStart === 'number' &&
        typeof result.rangeEnd === 'number' &&
        typeof result.totalSize === 'number'
      ) {
        res.setHeader(
          'Content-Range',
          `bytes ${result.rangeStart}-${result.rangeEnd}/${result.totalSize}`
        );
      }
      return res.end(result.buffer);
    }

    if (!result.response) {
      return res.status(502).json({ error: 'Video unavailable.' });
    }

    const contentLength = result.response.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = result.response.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (!result.response.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(result.response.body as any);
    res.on('close', () => {
      if (!res.writableEnded) {
        nodeStream.destroy();
      }
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Failed to stream Telegram video.' });
    } else {
      res.end();
    }
  }
});

// Safe global error handler (never leaks stack traces or internal details)
app.use((err: any, _req: Request, res: Response, _next: any) => {
  if (res.headersSent) return;
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload is too large.' });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  return res.status(500).json({ error: 'Internal server error.' });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
