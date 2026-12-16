import React, { useEffect, useState } from 'react';
import {
  Layers,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth } from '../firebase';
import { t } from '../translations';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
  authProvider: 'password' | 'google' | 'both';
  createdAt: string;
}

interface AuthScreenProps {
  isDark: boolean;
  language: string;
  onAuthenticated: (user: AuthUser, token: string) => void;
}

const MIN_USERNAME_LEN = 3;
const MAX_USERNAME_LEN = 24;
const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;
const USERNAME_EMAIL_MAP_KEY = 'taskmaster_email_by_username';

function readUsernameEmailMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(USERNAME_EMAIL_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveUsernameEmailMapping(username: string, email: string): void {
  const cleanUser = username.trim().replace(/^@+/, '').toLowerCase();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanUser || !cleanEmail) return;
  try {
    const map = readUsernameEmailMap();
    map[cleanUser] = cleanEmail;
    localStorage.setItem(USERNAME_EMAIL_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function deriveUsername(fbUser: FirebaseUser, preferred?: string): string {
  const candidate = (preferred || fbUser.displayName || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');
  if (candidate.length >= MIN_USERNAME_LEN) {
    return candidate.slice(0, MAX_USERNAME_LEN);
  }
  const emailPrefix = (fbUser.email || '')
    .split('@')[0]
    .replace(/[^a-zA-Z0-9_]/g, '');
  if (emailPrefix.length >= MIN_USERNAME_LEN) {
    return emailPrefix.slice(0, MAX_USERNAME_LEN);
  }
  return `user_${fbUser.uid.slice(0, 8)}`;
}

function mapFirebaseAuthError(err: any): string {
  const code = String(err?.code || '');
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was cancelled. Please try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet in Firebase Console Authentication settings.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Domain "${host}" is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    default:
      return err?.message || 'Authentication failed. Please try again.';
  }
}

async function checkUsernameAvailable(
  rawUsername: string
): Promise<{ available: boolean; reason?: string }> {
  const trimmed = rawUsername.trim().replace(/^@+/, '');
  if (!trimmed) {
    return { available: false, reason: 'Username is required' };
  }
  if (trimmed.length < MIN_USERNAME_LEN) {
    return { available: false, reason: `At least ${MIN_USERNAME_LEN} characters required` };
  }
  if (trimmed.length > MAX_USERNAME_LEN) {
    return { available: false, reason: `Max ${MAX_USERNAME_LEN} characters allowed` };
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return { available: false, reason: 'Letters, numbers & underscores only' };
  }
  return { available: true };
}

export function AuthScreen({ isDark, language, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'signup' | 'login' | 'forgot'>(() => {
    if (sessionStorage.getItem('taskmaster_signup_success_msg')) return 'login';
    return localStorage.getItem('taskmaster_has_account_hint') === '1' ? 'login' : 'signup';
  });

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(
    () => sessionStorage.getItem('taskmaster_signup_prefill_email') || ''
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState(
    () => sessionStorage.getItem('taskmaster_signup_success_msg') || ''
  );
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);

  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  // Live username format check during Sign Up
  useEffect(() => {
    if (mode !== 'signup') {
      setUsernameStatus({ checking: false });
      return;
    }

    const trimmed = username.trim().replace(/^@+/, '');
    if (!trimmed) {
      setUsernameStatus({ checking: false });
      return;
    }

    if (trimmed.length < MIN_USERNAME_LEN) {
      setUsernameStatus({
        checking: false,
        available: false,
        reason: `At least ${MIN_USERNAME_LEN} characters required`,
      });
      return;
    }

    if (trimmed.length > MAX_USERNAME_LEN) {
      setUsernameStatus({
        checking: false,
        available: false,
        reason: `Max ${MAX_USERNAME_LEN} characters allowed`,
      });
      return;
    }

    if (!USERNAME_REGEX.test(trimmed)) {
      setUsernameStatus({
        checking: false,
        available: false,
        reason: 'Letters, numbers & underscores only',
      });
      return;
    }

    setUsernameStatus({
      checking: false,
      available: true,
    });
  }, [username, mode]);

  const completeLogin = async (fbUser: FirebaseUser, preferredUsername?: string) => {
    const storedUsername = localStorage.getItem(`taskmaster_username_${fbUser.uid}`) || '';
    const resolvedUsername = deriveUsername(fbUser, preferredUsername || storedUsername);
    const hasGoogleProvider = fbUser.providerData.some((p) => p.providerId === 'google.com');
    const hasPasswordProvider = fbUser.providerData.some((p) => p.providerId === 'password');
    const authProvider: AuthUser['authProvider'] =
      hasGoogleProvider && hasPasswordProvider
        ? 'both'
        : hasGoogleProvider
        ? 'google'
        : 'password';

    const authUser: AuthUser = {
      id: fbUser.uid,
      username: resolvedUsername,
      email: fbUser.email || '',
      displayName: fbUser.displayName || resolvedUsername,
      avatarUrl: fbUser.photoURL || undefined,
      authProvider,
      createdAt: fbUser.metadata.creationTime
        ? new Date(fbUser.metadata.creationTime).toISOString()
        : new Date().toISOString(),
    };

    let token = `firebase_${fbUser.uid}`;
    try {
      token = await fbUser.getIdToken(true);
    } catch {
      try {
        token = await fbUser.getIdToken();
      } catch {
        // Fallback if offline
      }
    }

    try {
      localStorage.setItem('taskmaster_last_uid', fbUser.uid);
      localStorage.setItem(`taskmaster_username_${fbUser.uid}`, resolvedUsername);
      localStorage.setItem('taskmaster_has_account_hint', '1');
      if (authUser.email) {
        saveUsernameEmailMapping(resolvedUsername, authUser.email);
      }
      sessionStorage.removeItem('taskmaster_signup_prefill_email');
      sessionStorage.removeItem('taskmaster_signup_success_msg');
    } catch {
      // Ignore storage errors
    }

    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }

    onAuthenticated(authUser, token);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setSubmitting(true);

    const cleanIdentifier = email.trim();
    const cleanEmail = cleanIdentifier.toLowerCase();
    const cleanUsername = username.trim().replace(/^@+/, '');

    try {
      if (mode === 'forgot') {
        if (!cleanEmail || !cleanEmail.includes('@')) {
          setError('Please enter a valid email address.');
          return;
        }
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMessage('Password reset email sent! Check your inbox to reset your password.');
        return;
      }

      if (mode === 'signup') {
        const avail = await checkUsernameAvailable(cleanUsername);
        if (!avail.available) {
          setUsernameStatus({
            checking: false,
            available: false,
            reason: avail.reason || 'Please enter a valid username',
          });
          setError(
            avail.reason ||
              'Please enter a valid username (3–24 characters: letters, numbers, or underscores).'
          );
          return;
        }

        try {
          sessionStorage.setItem('taskmaster_pending_signup_username', cleanUsername);
        } catch {
          // Ignore storage errors
        }
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        try {
          await updateProfile(cred.user, { displayName: cleanUsername });
        } catch {
          // Non-fatal if displayName update fails
        }
        try {
          localStorage.setItem(`taskmaster_username_${cred.user.uid}`, cleanUsername);
          localStorage.setItem('taskmaster_has_account_hint', '1');
          saveUsernameEmailMapping(cleanUsername, cleanEmail);
        } catch {
          // Ignore storage errors
        }
        try {
          await sendEmailVerification(cred.user);
        } finally {
          await signOut(auth).catch(() => undefined);
          try {
            sessionStorage.removeItem('taskmaster_pending_signup_username');
          } catch {
            // Ignore storage errors
          }
        }
        setPassword('');
        setVerificationEmail(cred.user.email || cleanEmail);
        return;
      } else {
        let loginEmail = cleanEmail;
        if (!cleanIdentifier.includes('@')) {
          const mapped = readUsernameEmailMap()[cleanIdentifier.replace(/^@+/, '').toLowerCase()];
          if (!mapped) {
            setError('Please enter your email address to sign in.');
            return;
          }
          loginEmail = mapped;
        }

        const cred = await signInWithEmailAndPassword(auth, loginEmail, password);
        try {
          await cred.user.reload();
        } catch {
          // Use latest available user flags if reload fails
        }

        if (!cred.user.emailVerified) {
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // Avoid failing login gate if resend is rate-limited
          }
          await signOut(auth).catch(() => undefined);
          setPassword('');
          setVerificationEmail(cred.user.email || loginEmail);
          return;
        }

        await completeLogin(cred.user);
      }
    } catch (err: any) {
      try {
        sessionStorage.removeItem('taskmaster_pending_signup_username');
      } catch {
        // Ignore storage errors
      }
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-between px-3.5 sm:px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] overflow-y-auto bg-gradient-to-br from-[#EEF2FF] via-[#E8EEFF] to-[#DFE7FA] text-slate-900">
      <div className="w-full max-w-[400px] my-auto flex flex-col items-center">
        {/* Floating Auth Card */}
        <div className="w-full rounded-[28px] bg-[#F8FAFF]/95 backdrop-blur-md border border-white/80 px-5 py-7 sm:px-9 sm:py-10 shadow-[0_24px_60px_-15px_rgba(79,70,229,0.16)]">
          {/* App Icon Badge */}
          <div className="flex justify-center mb-5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#2563EB] flex items-center justify-center shadow-[0_12px_24px_-6px_rgba(37,99,235,0.45)]">
              <Layers className="w-7 h-7 text-white" strokeWidth={2} />
            </div>
          </div>

          {/* Header */}
          {verificationEmail ? (
            <div className="text-center space-y-5">
              <div>
                <h1 className="text-[24px] font-bold tracking-tight text-slate-900 leading-tight">
                  Verify Your Email
                </h1>
                <p className="text-[13.5px] text-slate-600 mt-3 leading-relaxed">
                  We have sent you a verification email to{' '}
                  <span className="font-semibold text-slate-900 break-all">{verificationEmail}</span>.
                  Please verify it and log in.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEmail(verificationEmail);
                  setVerificationEmail(null);
                  setMode('login');
                  setPassword('');
                  setError('');
                  setInfoMessage('');
                }}
                className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#5D52F6] to-[#4A3EE8] hover:from-[#5246EE] hover:to-[#4034DA] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_24px_-6px_rgba(79,70,229,0.52)] transition-all cursor-pointer"
              >
                <span>Login</span>
              </button>
            </div>
          ) : (
            <>
          <div className="text-center mb-6">
            <h1 className="text-[24px] font-bold tracking-tight text-slate-900 leading-tight">
              {mode === 'forgot' ? 'Reset Password' : 'Welcome to TaskMaster'}
            </h1>
            <p className="text-[13.5px] text-slate-500 mt-1.5">
              {mode === 'forgot'
                ? 'Enter your email address to reset your password.'
                : mode === 'signup'
                ? 'Join TaskMaster and build daily consistency.'
                : 'Sign in to continue tracking your daily tasks.'}
            </p>
          </div>

          {/* Success Notice Banner */}
          {infoMessage && (
            <div
              role="status"
              className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-start gap-2 leading-snug"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    aria-label="Unique Username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                    placeholder="Unique Username (e.g. alex_dev24)"
                    className={`w-full rounded-xl bg-white border pl-10 pr-24 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                      username.trim().length > 0 &&
                      !usernameStatus.checking &&
                      usernameStatus.available === false
                        ? 'border-rose-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
                        : username.trim().length > 0 &&
                          !usernameStatus.checking &&
                          usernameStatus.available === true
                        ? 'border-emerald-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15'
                        : 'border-slate-200/90 focus:border-[#5B52F0] focus:ring-2 focus:ring-[#5B52F0]/15'
                    }`}
                  />
                  {username.trim().length > 0 && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium flex items-center gap-1 pointer-events-none">
                      {usernameStatus.checking ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin text-slate-400" />
                          <span className="text-slate-400">Checking</span>
                        </>
                      ) : usernameStatus.available === true ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-600">Available</span>
                        </>
                      ) : usernameStatus.available === false ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                          <span className="text-rose-600">
                            {usernameStatus.reason?.toLowerCase().includes('taken')
                              ? 'Taken'
                              : 'Invalid'}
                          </span>
                        </>
                      ) : null}
                    </span>
                  )}
                </div>
                {username.trim().length > 0 &&
                  !usernameStatus.checking &&
                  usernameStatus.available === false &&
                  usernameStatus.reason && (
                    <p className="mt-1 px-1 text-[11px] text-rose-600">
                      {usernameStatus.reason}
                    </p>
                  )}
              </div>
            )}

            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={mode === 'signup' || mode === 'forgot' ? 'email' : 'text'}
                required
                autoComplete={mode === 'login' ? 'username' : 'email'}
                aria-label={mode === 'login' ? 'Email or username' : 'Email'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={mode === 'login' ? 'Email or username' : 'name@example.com'}
                className="w-full rounded-xl bg-white border border-slate-200/90 pl-10 pr-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:border-[#5B52F0] focus:ring-2 focus:ring-[#5B52F0]/15"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    aria-label="Password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Create a password' : 'Enter your password'}
                    className="w-full rounded-xl bg-white border border-slate-200/90 pl-10 pr-10 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:border-[#5B52F0] focus:ring-2 focus:ring-[#5B52F0]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'login' && (
                  <div className="flex justify-end mt-1.5 px-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError('');
                        setInfoMessage('');
                      }}
                      className="text-xs font-medium text-[#4F46E5] hover:text-[#3730A3] hover:underline underline-offset-2 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                (mode === 'signup' && usernameStatus.available === false)
              }
              className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#5D52F6] to-[#4A3EE8] hover:from-[#5246EE] hover:to-[#4034DA] active:scale-[0.99] disabled:opacity-55 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_24px_-6px_rgba(79,70,229,0.52)] transition-all cursor-pointer mt-2"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span>
                  {mode === 'forgot'
                    ? 'Send Reset Link'
                    : mode === 'signup'
                    ? 'Create Account'
                    : 'Sign In'}
                </span>
              )}
            </button>
          </form>

          {/* Error message shown directly under the form */}
          {error && (
            <div role="alert" className="mt-3 space-y-1.5 px-1">
              <p className="text-xs text-rose-600 flex items-start gap-1.5 leading-snug">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </p>
            </div>
          )}

          {/* Bottom Auth Switcher Link */}
          <p className="text-center text-xs text-slate-500 mt-6">
            {mode === 'forgot' ? (
              <>
                Remember your password?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfoMessage('');
                  }}
                  className="text-[#4F46E5] font-semibold underline underline-offset-2 hover:text-[#3730A3] cursor-pointer"
                >
                  Back to sign in
                </button>
              </>
            ) : mode === 'signup' ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfoMessage('');
                    sessionStorage.removeItem('taskmaster_signup_success_msg');
                  }}
                  className="text-[#4F46E5] font-semibold underline underline-offset-2 hover:text-[#3730A3] cursor-pointer"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError('');
                    setInfoMessage('');
                    sessionStorage.removeItem('taskmaster_signup_success_msg');
                    sessionStorage.removeItem('taskmaster_signup_prefill_email');
                  }}
                  className="text-[#4F46E5] font-semibold underline underline-offset-2 hover:text-[#3730A3] cursor-pointer"
                >
                  Create account
                </button>
              </>
            )}
          </p>
            </>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="w-full flex items-center justify-center pt-4 select-none pointer-events-none">
        <p className="text-xs text-slate-400 tracking-wide">
          {t(language, 'app.developed_by') || 'Developed by RK'}
        </p>
      </div>
    </div>
  );
}
