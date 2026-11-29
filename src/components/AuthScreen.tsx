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
import { t } from '../translations';
import { auth } from '../firebase';
import {
  createRegisteredUserDocument,
  isUsernameAvailableInFirestore,
  resolveUsernameForLogin,
} from '../services/firestore/userService';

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

function suggestUsername(name?: string | null, email?: string | null): string {
  const base = (name || email?.split('@')[0] || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return base.length >= 3 ? base : `${base || 'user'}_tm`;
}

function formatFirebaseAuthError(err: any): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet in your Firebase Console (Authentication → Sign-in method). Enable Email/Password there to continue.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/network-request-failed':
      return 'No internet connection. Connect online once to sign in or create an account — after signing in, you can use TaskMaster offline anytime.';
    default:
      return err?.message || 'Authentication failed. Please try again.';
  }
}

async function checkUsernameAvailable(
  rawUsername: string
): Promise<{ available: boolean; reason?: string }> {
  const firestoreResult = await isUsernameAvailableInFirestore(rawUsername);
  if (!firestoreResult.available) {
    return firestoreResult;
  }

  const trimmed = rawUsername.trim().replace(/^@+/, '');
  try {
    const res = await fetch(`/api/auth/check-username?username=${encodeURIComponent(trimmed)}`);
    if (res.ok) {
      const data = await res.json();
      if (!data.available) {
        return { available: false, reason: data.reason || 'This username is already taken' };
      }
    }
  } catch {
    // Allow form submission if Express pre-check is transiently unavailable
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
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendingVerification, setResendingVerification] = useState(false);

  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  // Live username availability check during Sign Up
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

    let cancelled = false;
    setUsernameStatus({ checking: true });

    const timer = setTimeout(async () => {
      const result = await checkUsernameAvailable(trimmed);
      if (!cancelled) {
        setUsernameStatus({
          checking: false,
          available: result.available,
          reason: result.reason,
        });
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, mode]);

  const finishAuthenticatedSession = async (
    fbUser: FirebaseUser,
    authProvider: 'password' | 'google'
  ) => {
    const token = await fbUser.getIdToken();
    const firestoreUsername = await resolveUsernameForLogin(fbUser);
    const resolvedUsername =
      firestoreUsername ||
      localStorage.getItem(`taskmaster_username_${fbUser.uid}`) ||
      fbUser.displayName ||
      suggestUsername(fbUser.displayName, fbUser.email);

    localStorage.setItem('taskmaster_has_account_hint', '1');
    sessionStorage.removeItem('taskmaster_signup_prefill_email');
    sessionStorage.removeItem('taskmaster_signup_success_msg');

    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }

    onAuthenticated(
      {
        id: fbUser.uid,
        username: resolvedUsername,
        email: fbUser.email || '',
        displayName: fbUser.displayName || resolvedUsername,
        avatarUrl: fbUser.photoURL || undefined,
        authProvider,
        createdAt: fbUser.metadata?.creationTime || new Date().toISOString(),
      },
      token
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setUnverifiedEmail(null);
    setSubmitting(true);

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().replace(/^@+/, '');

    try {
      if (mode === 'forgot') {
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          setError('Please enter a valid email address.');
          return;
        }
        await sendPasswordResetEmail(auth, cleanEmail);
        setPassword('');
        setMode('login');
        setInfoMessage(
          `Password reset link sent to ${cleanEmail}. Check your inbox (or spam folder) to set a new password.`
        );
        return;
      }

      if (mode === 'signup') {
        if (
          !cleanUsername ||
          cleanUsername.length < MIN_USERNAME_LEN ||
          cleanUsername.length > MAX_USERNAME_LEN ||
          !USERNAME_REGEX.test(cleanUsername)
        ) {
          setError(
            'Please enter a valid username (3–24 characters: letters, numbers, or underscores).'
          );
          return;
        }

        const avail = await checkUsernameAvailable(cleanUsername);
        if (!avail.available) {
          setUsernameStatus({
            checking: false,
            available: false,
            reason: avail.reason || 'This username is already taken',
          });
          setError(avail.reason || 'This username is already taken. Please choose another.');
          return;
        }

        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);

        try {
          await updateProfile(cred.user, { displayName: cleanUsername });
        } catch {
          // Best-effort profile displayName
        }

        localStorage.setItem(`taskmaster_username_${cred.user.uid}`, cleanUsername);

        // Create Firestore user document at users/{username}{uid}
        await createRegisteredUserDocument(cred.user, cleanUsername);

        // Save username & hashed password in server store for uniqueness enforcement
        try {
          await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: cleanUsername,
              email: cleanEmail,
              password,
            }),
          });
        } catch {
          // Non-fatal if server store is unavailable
        }

        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Verification email sending best-effort
        }

        // Do NOT auto-login after signup; redirect to Sign In with pre-filled email
        try {
          await signOut(auth);
        } catch {
          // Best-effort sign out
        }

        const msg =
          'Account created! Check your email and confirm your account before logging in.';
        localStorage.setItem('taskmaster_has_account_hint', '1');
        sessionStorage.setItem('taskmaster_signup_prefill_email', cleanEmail);
        sessionStorage.setItem('taskmaster_signup_success_msg', msg);

        setEmail(cleanEmail);
        setPassword('');
        setMode('login');
        setInfoMessage(msg);
        return;
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        const fbUser = cred.user;

        if (!fbUser.emailVerified) {
          setUnverifiedEmail(cleanEmail);
          setError('Check your email and confirm your account before logging in.');
          try {
            await signOut(auth);
          } catch {
            // Best-effort sign out
          }
          return;
        }

        await finishAuthenticatedSession(fbUser, 'password');
      }
    } catch (err: any) {
      if (mode === 'forgot' && err?.code === 'auth/user-not-found') {
        setError('No account was found with that email address.');
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password above, then click Resend verification email.');
      return;
    }
    setResendingVerification(true);
    setError('');
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      if (cred.user.emailVerified) {
        setUnverifiedEmail(null);
        await finishAuthenticatedSession(cred.user, 'password');
        return;
      }
      await sendEmailVerification(cred.user);
      await signOut(auth);
      setInfoMessage(`Verification email resent to ${email.trim().toLowerCase()}. Check your inbox.`);
    } catch (err: any) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setResendingVerification(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-between px-4 py-8 overflow-y-auto bg-gradient-to-br from-[#EEF2FF] via-[#E8EEFF] to-[#DFE7FA] text-slate-900">
      <div className="w-full max-w-[400px] my-auto flex flex-col items-center">
        {/* Floating Auth Card */}
        <div className="w-full rounded-[28px] bg-[#F8FAFF]/95 backdrop-blur-md border border-white/80 px-7 py-9 sm:px-9 sm:py-10 shadow-[0_24px_60px_-15px_rgba(79,70,229,0.16)]">
          {/* App Icon Badge */}
          <div className="flex justify-center mb-5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#2563EB] flex items-center justify-center shadow-[0_12px_24px_-6px_rgba(37,99,235,0.45)]">
              <Layers className="w-7 h-7 text-white" strokeWidth={2} />
            </div>
          </div>

          {/* Header */}
          <div className="text-center mb-6">
            <h1 className="text-[24px] font-bold tracking-tight text-slate-900 leading-tight">
              {mode === 'forgot' ? 'Reset Password' : 'Welcome to TaskMaster'}
            </h1>
            <p className="text-[13.5px] text-slate-500 mt-1.5">
              {mode === 'forgot'
                ? 'Enter your email address to receive a password reset link.'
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
                type="email"
                required
                autoComplete="email"
                aria-label="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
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
                        setUnverifiedEmail(null);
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
              {unverifiedEmail && mode === 'login' && (
                <button
                  type="button"
                  onClick={handleResendVerificationEmail}
                  disabled={resendingVerification}
                  className="text-xs font-semibold text-[#4F46E5] hover:text-[#3730A3] underline underline-offset-2 cursor-pointer disabled:opacity-50"
                >
                  {resendingVerification
                    ? 'Sending verification email...'
                    : 'Resend verification email'}
                </button>
              )}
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
                    setUnverifiedEmail(null);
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
                    setUnverifiedEmail(null);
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
                    setUnverifiedEmail(null);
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
