import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

export interface StoredAccount {
  id: string;
  username: string;
  usernameLower: string;
  email: string;
  passwordHash: string;
  googleId?: string;
  displayName?: string;
  avatarUrl?: string;
  authProvider: 'password' | 'google' | 'both';
  createdAt: string;
  updatedAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
  authProvider: 'password' | 'google' | 'both';
  createdAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const ACCOUNTS_FILE = path.resolve(DATA_DIR, 'accounts.json');

function loadSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= 32) return fromEnv;
  // Ephemeral in-memory fallback (never writes signing keys to disk)
  return crypto.randomBytes(32).toString('hex');
}

const RUNTIME_SESSION_SECRET = loadSessionSecret();

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const COMPLETION_TTL_MS = 15 * 60 * 1000; // 15 minutes

const revokedTokenDigests = new Map<string, number>();

// Serialize file writes to guarantee atomic unique username/email checks
let writeQueue: Promise<void> = Promise.resolve();

function withStoreLock<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function readAccounts(): Promise<StoredAccount[]> {
  try {
    const raw = await fs.readFile(ACCOUNTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err: any) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeAccounts(accounts: StoredAccount[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  const tempPath = `${ACCOUNTS_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(accounts, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tempPath, ACCOUNTS_FILE);
}

export function sanitizeUser(account: StoredAccount): PublicUser {
  return {
    id: account.id,
    username: account.username,
    email: account.email,
    displayName: account.displayName,
    avatarUrl: account.avatarUrl,
    authProvider: account.authProvider,
    createdAt: account.createdAt,
  };
}

export function validateUsername(raw: unknown): { ok: true; username: string; usernameLower: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Username is required' };
  }
  const trimmed = raw.trim().replace(/^@+/, '');
  if (trimmed.length < 3 || trimmed.length > 24) {
    return { ok: false, error: 'Username must be 3 to 24 characters' };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
    return { ok: false, error: 'Username can only contain letters, numbers, and underscores' };
  }
  return {
    ok: true,
    username: trimmed,
    usernameLower: trimmed.toLowerCase(),
  };
}

export function validateEmail(raw: unknown): { ok: true; email: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Email is required' };
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { ok: false, error: 'Please enter a valid email address' };
  }
  return { ok: true, email: normalized };
}

export function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password is required' };
  }
  if (raw.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters' };
  }
  if (raw.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer' };
  }
  return { ok: true, password: raw };
}

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);

    const storedBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      if (derivedKey.length !== storedBuf.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derivedKey, storedBuf));
    });
  });
}

function signPayload(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedPayload<T extends { exp?: number }>(token: string): T | null {
  if (typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function issueSessionToken(userId: string): string {
  return signPayload({
    typ: 'session',
    uid: userId,
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + TOKEN_TTL_MS,
  });
}

export function revokeSessionToken(token: string): void {
  const payload = verifySignedPayload<{ typ?: string; exp?: number }>(token);
  if (!payload || payload.typ !== 'session') return;
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  revokedTokenDigests.set(digest, payload.exp || Date.now() + TOKEN_TTL_MS);

  // Clean up expired entries
  const now = Date.now();
  for (const [k, exp] of revokedTokenDigests.entries()) {
    if (exp <= now) revokedTokenDigests.delete(k);
  }
}

export async function verifySessionToken(token: string): Promise<PublicUser | null> {
  const payload = verifySignedPayload<{ typ?: string; uid?: string; exp?: number }>(token);
  if (!payload || payload.typ !== 'session' || !payload.uid) return null;

  const digest = crypto.createHash('sha256').update(token).digest('hex');
  if (revokedTokenDigests.has(digest)) return null;

  const accounts = await readAccounts();
  const account = accounts.find((a) => a.id === payload.uid);
  return account ? sanitizeUser(account) : null;
}

export interface GoogleProfilePayload {
  googleId: string;
  email: string;
  name?: string;
  avatarUrl?: string;
}

export function issueGoogleCompletionToken(profile: GoogleProfilePayload): string {
  return signPayload({
    typ: 'google_complete',
    googleId: profile.googleId,
    email: profile.email,
    name: profile.name || '',
    avatarUrl: profile.avatarUrl || '',
    exp: Date.now() + COMPLETION_TTL_MS,
  });
}

export function verifyGoogleCompletionToken(token: string): GoogleProfilePayload | null {
  const payload = verifySignedPayload<{
    typ?: string;
    googleId?: string;
    email?: string;
    name?: string;
    avatarUrl?: string;
    exp?: number;
  }>(token);
  if (!payload || payload.typ !== 'google_complete' || !payload.googleId || !payload.email) {
    return null;
  }
  return {
    googleId: payload.googleId,
    email: payload.email,
    name: payload.name || undefined,
    avatarUrl: payload.avatarUrl || undefined,
  };
}

export async function isUsernameAvailable(rawUsername: string): Promise<{ available: boolean; reason?: string }> {
  const valid = validateUsername(rawUsername);
  if (!valid.ok) {
    return { available: false, reason: valid.error };
  }
  const accounts = await readAccounts();
  const exists = accounts.some((a) => a.usernameLower === valid.usernameLower);
  return exists
    ? { available: false, reason: 'This username is already taken' }
    : { available: true };
}

function validationError(message: string): Error & { statusCode: number } {
  const err = new Error(message) as Error & { statusCode: number };
  err.statusCode = 400;
  return err;
}

export async function registerAccount(params: {
  username: string;
  email: string;
  password: string;
}): Promise<{ user: PublicUser; token: string }> {
  const uCheck = validateUsername(params.username);
  if (!uCheck.ok) throw validationError(uCheck.error);
  const eCheck = validateEmail(params.email);
  if (!eCheck.ok) throw validationError(eCheck.error);
  const pCheck = validatePassword(params.password);
  if (!pCheck.ok) throw validationError(pCheck.error);

  const passwordHash = await hashPassword(pCheck.password);

  return withStoreLock(async () => {
    const accounts = await readAccounts();
    if (accounts.some((a) => a.usernameLower === uCheck.usernameLower)) {
      const err: any = new Error('Username is already taken. Please choose a unique username.');
      err.statusCode = 409;
      throw err;
    }
    if (accounts.some((a) => a.email === eCheck.email)) {
      const err: any = new Error('An account with this email already exists. Please log in instead.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const newAccount: StoredAccount = {
      id: `usr_${crypto.randomUUID()}`,
      username: uCheck.username,
      usernameLower: uCheck.usernameLower,
      email: eCheck.email,
      passwordHash,
      authProvider: 'password',
      createdAt: now,
      updatedAt: now,
    };

    accounts.push(newAccount);
    await writeAccounts(accounts);

    return {
      user: sanitizeUser(newAccount),
      token: issueSessionToken(newAccount.id),
    };
  });
}

export async function loginWithCredentials(params: {
  identifier?: string;
  username?: string;
  email?: string;
  password: string;
}): Promise<{ user: PublicUser; token: string }> {
  const password = typeof params.password === 'string' ? params.password : '';
  if (!password) {
    const err: any = new Error('Password is required');
    err.statusCode = 400;
    throw err;
  }

  const accounts = await readAccounts();
  let matched: StoredAccount | undefined;

  if (params.username && params.email) {
    const uname = params.username.trim().replace(/^@+/, '').toLowerCase();
    const email = params.email.trim().toLowerCase();
    matched = accounts.find((a) => a.usernameLower === uname && a.email === email);
  } else {
    const rawId = (params.identifier || params.email || params.username || '').trim();
    if (!rawId) {
      const err: any = new Error('Please enter your username or email');
      err.statusCode = 400;
      throw err;
    }
    const lowerId = rawId.replace(/^@+/, '').toLowerCase();
    matched = accounts.find((a) => a.email === rawId.toLowerCase() || a.usernameLower === lowerId);
  }

  if (!matched || !matched.passwordHash) {
    const err: any = new Error('Invalid credentials. Check your username, email, and password.');
    err.statusCode = 401;
    throw err;
  }

  const validPwd = await verifyPassword(password, matched.passwordHash);
  if (!validPwd) {
    const err: any = new Error('Invalid credentials. Check your username, email, and password.');
    err.statusCode = 401;
    throw err;
  }

  return {
    user: sanitizeUser(matched),
    token: issueSessionToken(matched.id),
  };
}

export async function findAccountByGoogleOrEmail(googleId: string, email: string): Promise<StoredAccount | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const accounts = await readAccounts();
  return accounts.find((a) => a.googleId === googleId || a.email === normalizedEmail) || null;
}

export async function completeGoogleRegistration(params: {
  profile: GoogleProfilePayload;
  username: string;
  password: string;
}): Promise<{ user: PublicUser; token: string }> {
  const uCheck = validateUsername(params.username);
  if (!uCheck.ok) throw validationError(uCheck.error);
  const pCheck = validatePassword(params.password);
  if (!pCheck.ok) throw validationError(pCheck.error);

  const normalizedEmail = params.profile.email.trim().toLowerCase();
  const passwordHash = await hashPassword(pCheck.password);

  return withStoreLock(async () => {
    const accounts = await readAccounts();
    const existingIdx = accounts.findIndex(
      (a) => a.googleId === params.profile.googleId || a.email === normalizedEmail
    );

    const usernameConflict = accounts.some(
      (a, idx) => idx !== existingIdx && a.usernameLower === uCheck.usernameLower
    );
    if (usernameConflict) {
      const err: any = new Error('Username is already taken. Please pick another unique username.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    let savedAccount: StoredAccount;

    if (existingIdx >= 0) {
      const existing = accounts[existingIdx];
      savedAccount = {
        ...existing,
        username: uCheck.username,
        usernameLower: uCheck.usernameLower,
        passwordHash,
        googleId: params.profile.googleId,
        displayName: existing.displayName || params.profile.name,
        avatarUrl: existing.avatarUrl || params.profile.avatarUrl,
        authProvider: existing.authProvider === 'password' ? 'both' : existing.authProvider || 'google',
        updatedAt: now,
      };
      accounts[existingIdx] = savedAccount;
    } else {
      savedAccount = {
        id: `usr_${crypto.randomUUID()}`,
        username: uCheck.username,
        usernameLower: uCheck.usernameLower,
        email: normalizedEmail,
        passwordHash,
        googleId: params.profile.googleId,
        displayName: params.profile.name || undefined,
        avatarUrl: params.profile.avatarUrl || undefined,
        authProvider: 'both',
        createdAt: now,
        updatedAt: now,
      };
      accounts.push(savedAccount);
    }

    await writeAccounts(accounts);
    return {
      user: sanitizeUser(savedAccount),
      token: issueSessionToken(savedAccount.id),
    };
  });
}

export async function linkGoogleToAccount(accountId: string, profile: GoogleProfilePayload): Promise<PublicUser | null> {
  return withStoreLock(async () => {
    const accounts = await readAccounts();
    const idx = accounts.findIndex((a) => a.id === accountId);
    if (idx < 0) return null;

    const current = accounts[idx];
    const updated: StoredAccount = {
      ...current,
      googleId: profile.googleId,
      displayName: current.displayName || profile.name,
      avatarUrl: current.avatarUrl || profile.avatarUrl,
      authProvider: 'both',
      updatedAt: new Date().toISOString(),
    };
    accounts[idx] = updated;
    await writeAccounts(accounts);
    return sanitizeUser(updated);
  });
}

export function suggestUsernameFromGoogle(name?: string, email?: string): string {
  const base = (name || email?.split('@')[0] || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return base.length >= 3 ? base : `${base || 'user'}_rk`;
}
