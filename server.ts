import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  completeGoogleRegistration,
  findAccountByGoogleOrEmail,
  issueGoogleCompletionToken,
  issueSessionToken,
  isUsernameAvailable,
  linkGoogleToAccount,
  loginWithCredentials,
  registerAccount,
  revokeSessionToken,
  sanitizeUser,
  suggestUsernameFromGoogle,
  verifyGoogleCompletionToken,
  verifySessionToken,
} from './server/authStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const distPath = path.resolve(__dirname, 'dist');

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Short-lived in-memory stores for CSRF states & one-time Google OAuth exchanges
const googleOAuthStates = new Map<string, number>();
const googleExchangeStore = new Map<
  string,
  {
    payload:
      | { status: 'authenticated'; token: string; user: ReturnType<typeof sanitizeUser> }
      | {
          status: 'needs_completion';
          completionToken: string;
          googleProfile: { email: string; name?: string; avatarUrl?: string; suggestedUsername: string };
        };
    expiresAt: number;
  }
>();

function pruneExpiringMaps() {
  const now = Date.now();
  for (const [key, exp] of googleOAuthStates.entries()) {
    if (exp <= now) googleOAuthStates.delete(key);
  }
  for (const [key, val] of googleExchangeStore.entries()) {
    if (val.expiresAt <= now) googleExchangeStore.delete(key);
  }
}

function getAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (envUrl && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  return `${proto}://${host}`;
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function sendPopupHtml(res: Response, statusCode: number, message: Record<string, string>) {
  const safeJson = JSON.stringify(message).replace(/</g, '\\u003c');
  res.status(statusCode).setHeader('Content-Type', 'text/html; charset=utf-8').send(`<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Google Sign-In</title></head>
  <body style="font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0B1120; color: #e2e8f0;">
    <div style="text-align: center; padding: 24px;">
      <p style="font-size: 14px;">Completing sign-in...</p>
    </div>
    <script>
      (function () {
        var payload = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(payload, '*');
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`);
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Check unique username availability
app.get('/api/auth/check-username', async (req: Request, res: Response) => {
  try {
    const username = typeof req.query.username === 'string' ? req.query.username : '';
    const result = await isUsernameAvailable(username);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ available: false, reason: 'Unable to verify username availability' });
  }
});

// Register with unique username, email, and password
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body || {};
    const result = await registerAccount({ username, email, password });
    res.status(201).json(result);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    res.status(status).json({ error: err?.message || 'Registration failed' });
  }
});

// Login with username/email and password
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { identifier, username, email, password } = req.body || {};
    const result = await loginWithCredentials({ identifier, username, email, password });
    res.json(result);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 401;
    res.status(status).json({ error: err?.message || 'Invalid login credentials' });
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

// Generate Google OAuth popup URL
app.get('/api/auth/google/url', (req: Request, res: Response) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;

  if (!clientId || !clientSecret) {
    return res.status(503).json({
      error: 'GOOGLE_NOT_CONFIGURED',
      message:
        'Google Sign-In requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET configured in AI Studio Secrets.',
      callbackUrl: redirectUri,
    });
  }

  pruneExpiringMaps();
  const state = crypto.randomBytes(24).toString('hex');
  googleOAuthStates.set(state, Date.now() + 10 * 60 * 1000);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
  });

  res.json({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    callbackUrl: redirectUri,
  });
});

// Google OAuth callback (runs in popup window, communicates via postMessage)
app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
  try {
    pruneExpiringMaps();
    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    if (errorParam) {
      return sendPopupHtml(res, 200, {
        type: 'GOOGLE_AUTH_ERROR',
        error: 'Google sign-in was cancelled or denied.',
      });
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !googleOAuthStates.has(state)) {
      return sendPopupHtml(res, 400, {
        type: 'GOOGLE_AUTH_ERROR',
        error: 'Invalid or expired Google sign-in session. Please try again.',
      });
    }
    googleOAuthStates.delete(state);

    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return sendPopupHtml(res, 503, {
        type: 'GOOGLE_AUTH_ERROR',
        error: 'Google OAuth credentials are not configured on the server.',
      });
    }

    const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenJson: any = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson?.access_token) {
      return sendPopupHtml(res, 400, {
        type: 'GOOGLE_AUTH_ERROR',
        error: tokenJson?.error_description || 'Failed to exchange Google authorization code.',
      });
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profileJson: any = await profileRes.json();
    if (!profileRes.ok || !profileJson?.id || !profileJson?.email) {
      return sendPopupHtml(res, 400, {
        type: 'GOOGLE_AUTH_ERROR',
        error: 'Could not retrieve Google account email and profile.',
      });
    }

    const googleProfile = {
      googleId: String(profileJson.id),
      email: String(profileJson.email).toLowerCase(),
      name: typeof profileJson.name === 'string' ? profileJson.name : undefined,
      avatarUrl: typeof profileJson.picture === 'string' ? profileJson.picture : undefined,
    };

    const existing = await findAccountByGoogleOrEmail(googleProfile.googleId, googleProfile.email);
    const exchangeCode = crypto.randomBytes(24).toString('hex');

    if (existing && existing.username && existing.passwordHash) {
      const updatedUser =
        existing.googleId === googleProfile.googleId
          ? sanitizeUser(existing)
          : (await linkGoogleToAccount(existing.id, googleProfile)) || sanitizeUser(existing);

      googleExchangeStore.set(exchangeCode, {
        payload: {
          status: 'authenticated',
          token: issueSessionToken(existing.id),
          user: updatedUser,
        },
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
    } else {
      const completionToken = issueGoogleCompletionToken(googleProfile);
      googleExchangeStore.set(exchangeCode, {
        payload: {
          status: 'needs_completion',
          completionToken,
          googleProfile: {
            email: googleProfile.email,
            name: googleProfile.name,
            avatarUrl: googleProfile.avatarUrl,
            suggestedUsername: suggestUsernameFromGoogle(googleProfile.name, googleProfile.email),
          },
        },
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
    }

    return sendPopupHtml(res, 200, {
      type: 'GOOGLE_AUTH_COMPLETE',
      exchangeCode,
    });
  } catch (err: any) {
    return sendPopupHtml(res, 500, {
      type: 'GOOGLE_AUTH_ERROR',
      error: err?.message || 'Unexpected error during Google sign-in.',
    });
  }
});

// Consume one-time Google exchange code to get session token or completion token
app.post('/api/auth/google/exchange', (req: Request, res: Response) => {
  pruneExpiringMaps();
  const exchangeCode = typeof req.body?.exchangeCode === 'string' ? req.body.exchangeCode : '';
  if (!exchangeCode || !googleExchangeStore.has(exchangeCode)) {
    return res.status(400).json({ error: 'Invalid or expired Google sign-in code. Please try again.' });
  }
  const entry = googleExchangeStore.get(exchangeCode)!;
  googleExchangeStore.delete(exchangeCode);
  return res.json(entry.payload);
});

// Complete Google registration by claiming a unique username and password
app.post('/api/auth/google/complete', async (req: Request, res: Response) => {
  try {
    const { completionToken, username, password } = req.body || {};
    const profile = verifyGoogleCompletionToken(completionToken);
    if (!profile) {
      return res.status(401).json({ error: 'Google verification expired. Please sign in with Google again.' });
    }
    const result = await completeGoogleRegistration({ profile, username, password });
    return res.status(201).json(result);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
    return res.status(status).json({ error: err?.message || 'Could not complete Google registration' });
  }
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
