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
  ShieldCheck,
  ArrowLeft,
} from 'lucide-react';
import { t } from '../translations';
import { supabase } from '../supabaseClient.js';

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

function mapSupabaseUser(sbUser: any): AuthUser {
  const email = sbUser?.email || '';
  const meta = sbUser?.user_metadata || {};
  const fallbackUsername = email ? email.split('@')[0] : 'user';
  const provider = sbUser?.app_metadata?.provider === 'google' ? 'google' : 'password';

  return {
    id: sbUser.id,
    username: meta.username || meta.preferred_username || fallbackUsername,
    email,
    displayName: meta.full_name || meta.name || meta.username || fallbackUsername,
    avatarUrl: meta.avatar_url || meta.picture || undefined,
    authProvider: provider,
    createdAt: sbUser.created_at || new Date().toISOString(),
  };
}

export function AuthScreen({ isDark, language, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'signup' | 'login'>(() => {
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
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState(
    () => sessionStorage.getItem('taskmaster_signup_success_msg') || ''
  );
  const suppressSignUpSessionRef = React.useRef(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otpType, setOtpType] = useState<'signup' | 'email'>('signup');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpInputRefs = React.useRef<Array<HTMLInputElement | null>>([]);
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [resendCooldown]);

  useEffect(() => {
    if (otpStep) {
      const timer = setTimeout(() => otpInputRefs.current[0]?.focus(), 80);
      return () => clearTimeout(timer);
    }
  }, [otpStep]);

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

    if (trimmed.length < 3) {
      setUsernameStatus({
        checking: false,
        available: false,
        reason: 'At least 3 characters required',
      });
      return;
    }

    if (trimmed.length > 24) {
      setUsernameStatus({
        checking: false,
        available: false,
        reason: 'Max 24 characters allowed',
      });
      return;
    }

    if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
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
      try {
        const { data: profileRows, error: sbError } = await supabase
          .from('profiles')
          .select('id')
          .ilike('username', trimmed)
          .limit(1);

        if (cancelled) return;

        if (!sbError && Array.isArray(profileRows) && profileRows.length > 0) {
          setUsernameStatus({
            checking: false,
            available: false,
            reason: 'Username is already taken',
          });
          return;
        }

        const res = await fetch(
          `/api/auth/check-username?username=${encodeURIComponent(trimmed)}`
        );
        const data = await res.json();
        if (cancelled) return;

        setUsernameStatus({
          checking: false,
          available: Boolean(data.available),
          reason: data.available ? undefined : data.reason || 'Username is unavailable',
        });
      } catch {
        if (!cancelled) {
          setUsernameStatus({ checking: false, available: true });
        }
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, mode]);

  // Listen for OAuth completion via Supabase auth state changes (e.g. popup flow)
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (
        suppressSignUpSessionRef.current ||
        sessionStorage.getItem('taskmaster_suppress_signup_autologin') === '1'
      ) {
        return;
      }
      if (session?.user && session?.access_token) {
        localStorage.setItem('taskmaster_has_account_hint', '1');
        sessionStorage.removeItem('taskmaster_signup_prefill_email');
        sessionStorage.removeItem('taskmaster_signup_success_msg');
        if (window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/');
        }
        onAuthenticated(mapSupabaseUser(session.user), session.access_token);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [onAuthenticated]);

  const handleGoogleSignIn = async () => {
    setError('');
    setInfoMessage('');
    setGoogleLoading(true);

    try {
      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          skipBrowserRedirect: true,
        },
      });

      if (oauthError) {
        setError(oauthError.message);
        setGoogleLoading(false);
        return;
      }

      if (data?.url) {
        const popup = window.open(
          data.url,
          'taskmaster_google_auth',
          'width=520,height=660,menubar=no,toolbar=no,status=no'
        );

        if (!popup) {
          setError('Popup was blocked by your browser. Please allow popups and try again.');
          setGoogleLoading(false);
          return;
        }

        const poll = setInterval(async () => {
          if (popup.closed) {
            clearInterval(poll);
            const { data: sessionData } = await supabase.auth.getSession();
            if (sessionData?.session?.user && sessionData?.session?.access_token) {
              localStorage.setItem('taskmaster_has_account_hint', '1');
              if (window.location.pathname !== '/') {
                window.history.replaceState(null, '', '/');
              }
              onAuthenticated(
                mapSupabaseUser(sessionData.session.user),
                sessionData.session.access_token
              );
            }
            setGoogleLoading(false);
          }
        }, 600);
      } else {
        setGoogleLoading(false);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to start Google Sign-In.');
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setSubmitting(true);

    const cleanEmail = email.trim();
    const cleanUsername = username.trim().replace(/^@+/, '');

    try {
      if (mode === 'signup') {
        if (!cleanUsername || !/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) {
          setError('Please enter a valid username (3–24 characters: letters, numbers, or underscores).');
          return;
        }
        if (usernameStatus.available === false) {
          setError(usernameStatus.reason || 'This username is already taken.');
          return;
        }

        // Verify username is still available before creating the auth account
        try {
          const { data: existingProfiles, error: profileErr } = await supabase
            .from('profiles')
            .select('id')
            .ilike('username', cleanUsername)
            .limit(1);

          if (!profileErr && Array.isArray(existingProfiles) && existingProfiles.length > 0) {
            setUsernameStatus({
              checking: false,
              available: false,
              reason: 'This username is already taken',
            });
            setError('This username is already taken. Please choose another.');
            return;
          }

          const checkRes = await fetch(
            `/api/auth/check-username?username=${encodeURIComponent(cleanUsername)}`
          );
          if (checkRes.ok) {
            const checkData = await checkRes.json();
            if (!checkData.available) {
              const reason = checkData.reason || 'This username is already taken';
              setUsernameStatus({ checking: false, available: false, reason });
              setError(reason);
              return;
            }
          }
        } catch {
          // Continue to server registration validation if pre-check fails transiently
        }

        suppressSignUpSessionRef.current = true;
        sessionStorage.setItem('taskmaster_suppress_signup_autologin', '1');

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { username: cleanUsername } },
        });

        if (signUpError) {
          setError(signUpError.message);
          return;
        }

        // Supabase returns empty identities array when email is already registered
        if (Array.isArray(data?.user?.identities) && data.user.identities.length === 0) {
          setError('An account with this email already exists. Please sign in instead.');
          return;
        }

        // Save username and securely hashed password in the server database
        const registerRes = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: cleanUsername,
            email: cleanEmail,
            password,
          }),
        });

        if (!registerRes.ok) {
          const regJson = await registerRes.json().catch(() => ({}));
          if (registerRes.status === 409 && typeof regJson?.error === 'string') {
            if (regJson.error.toLowerCase().includes('username')) {
              setUsernameStatus({
                checking: false,
                available: false,
                reason: 'This username is already taken',
              });
              setError(regJson.error);
              return;
            }
          }
        }

        if (data?.user) {
          try {
            await supabase
              .from('profiles')
              .upsert(
                { id: data.user.id, username: cleanUsername, email: cleanEmail },
                { onConflict: 'id' }
              );
          } catch {
            // Optional profiles table may not exist yet
          }
        }

        // Share 6-digit OTP via Supabase email and prompt inside the app to verify & enter
        const hadImmediateSession = Boolean(data?.session);
        let nextOtpType: 'signup' | 'email' = 'signup';

        if (hadImmediateSession) {
          // If email auto-confirm is enabled on Supabase, sign out temporary session and trigger 6-digit Email OTP
          try {
            await supabase.auth.signOut();
          } catch {
            // Best-effort sign out
          }
          const { error: otpSendErr } = await supabase.auth.signInWithOtp({
            email: cleanEmail,
            options: { shouldCreateUser: false },
          });
          if (otpSendErr) {
            localStorage.setItem('taskmaster_has_account_hint', '1');
            sessionStorage.setItem('taskmaster_signup_prefill_email', cleanEmail);
            setEmail(cleanEmail);
            setPassword('');
            setMode('login');
            setError(otpSendErr.message);
            return;
          }
          nextOtpType = 'email';
        }

        localStorage.setItem('taskmaster_has_account_hint', '1');
        sessionStorage.setItem('taskmaster_signup_prefill_email', cleanEmail);

        setEmail(cleanEmail);
        setPassword('');
        setOtpType(nextOtpType);
        setOtpDigits(['', '', '', '', '', '']);
        setResendCooldown(30);
        setInfoMessage(
          `We sent a 6-digit OTP to ${cleanEmail}. Enter it below to verify and open TaskMaster.`
        );
        setOtpStep(true);
        return;
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (signInError) {
          if (signInError.message.toLowerCase().includes('email not confirmed')) {
            await supabase.auth.resend({ type: 'signup', email: cleanEmail });
            setOtpType('signup');
            setOtpDigits(['', '', '', '', '', '']);
            setResendCooldown(30);
            setInfoMessage(
              `Your account needs email verification. We sent a 6-digit OTP to ${cleanEmail}.`
            );
            setOtpStep(true);
            return;
          }
          setError(signInError.message);
          return;
        }

        // Only redirect when a real session exists after login
        if (data?.session && data?.user) {
          localStorage.setItem('taskmaster_has_account_hint', '1');
          sessionStorage.removeItem('taskmaster_signup_prefill_email');
          sessionStorage.removeItem('taskmaster_signup_success_msg');
          if (window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/');
          }
          onAuthenticated(mapSupabaseUser(data.user), data.session.access_token);
          return;
        }

        setError('Unable to start session. Please verify your email OTP or try again.');
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      suppressSignUpSessionRef.current = false;
      sessionStorage.removeItem('taskmaster_suppress_signup_autologin');
      setSubmitting(false);
    }
  };

  const handleSendLoginOtp = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address first to receive a 6-digit OTP.');
      return;
    }

    setError('');
    setInfoMessage('');
    setSubmitting(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: false },
      });
      if (otpErr) {
        setError(otpErr.message);
        return;
      }
      setOtpType('email');
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(30);
      setInfoMessage(`We sent a 6-digit OTP to ${cleanEmail}. Enter it below to enter TaskMaster.`);
      setOtpStep(true);
    } catch (err: any) {
      setError(err?.message || 'Could not send 6-digit OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpDigitChange = (index: number, rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, '');
    if (!digitsOnly) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (digitsOnly.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < 6 - index && i < digitsOnly.length; i++) {
        next[index + i] = digitsOnly[i];
      }
      setOtpDigits(next);
      const focusIdx = Math.min(5, index + digitsOnly.length);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = digitsOnly;
      return next;
    });
    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index - 1] = '';
        return next;
      });
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    otpInputRefs.current[Math.min(5, pasted.length - 1)]?.focus();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const otpCode = otpDigits.join('');
    if (otpCode.length !== 6) {
      setError('Please enter the complete 6-digit OTP code.');
      return;
    }

    setError('');
    setSubmitting(true);
    const cleanEmail = email.trim();

    try {
      let { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: otpCode,
        type: otpType,
      });

      // Fallback between signup and email token verification if project template differs
      if (verifyError && otpType === 'signup') {
        const fallback = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: otpCode,
          type: 'email',
        });
        if (!fallback.error && fallback.data?.session) {
          data = fallback.data;
          verifyError = null;
        }
      }

      if (verifyError) {
        setError(verifyError.message || 'Invalid or expired 6-digit OTP code.');
        return;
      }

      if (data?.session && data?.user) {
        localStorage.setItem('taskmaster_has_account_hint', '1');
        sessionStorage.removeItem('taskmaster_signup_prefill_email');
        sessionStorage.removeItem('taskmaster_signup_success_msg');
        sessionStorage.removeItem('taskmaster_suppress_signup_autologin');
        if (window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/');
        }
        onAuthenticated(mapSupabaseUser(data.user), data.session.access_token);
        return;
      }

      setError('Verification succeeded, please sign in with your email and password.');
      setOtpStep(false);
      setMode('login');
    } catch (err: any) {
      setError(err?.message || 'OTP verification failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || submitting) return;
    const cleanEmail = email.trim();
    if (!cleanEmail) return;

    setError('');
    setSubmitting(true);
    try {
      if (otpType === 'signup') {
        const { error: resendErr } = await supabase.auth.resend({
          type: 'signup',
          email: cleanEmail,
        });
        if (resendErr) {
          setError(resendErr.message);
          return;
        }
      } else {
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: { shouldCreateUser: false },
        });
        if (otpErr) {
          setError(otpErr.message);
          return;
        }
      }
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(30);
      setInfoMessage(`A fresh 6-digit OTP has been sent to ${cleanEmail}.`);
      otpInputRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err?.message || 'Failed to resend 6-digit OTP.');
    } finally {
      setSubmitting(false);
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
              {otpStep ? (
                <ShieldCheck className="w-7 h-7 text-white" strokeWidth={2} />
              ) : (
                <Layers className="w-7 h-7 text-white" strokeWidth={2} />
              )}
            </div>
          </div>

          {otpStep ? (
            <>
              {/* OTP Verification Header */}
              <div className="text-center mb-6">
                <h1 className="text-[24px] font-bold tracking-tight text-slate-900 leading-tight">
                  Enter 6-Digit OTP
                </h1>
                <p className="text-[13.5px] text-slate-500 mt-1.5">
                  Code sent to <span className="font-semibold text-slate-700">{email.trim()}</span>
                </p>
              </div>

              {infoMessage && (
                <div
                  role="status"
                  className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-start gap-2 leading-snug"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpInputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={6}
                      aria-label={`OTP digit ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      onPaste={handleOtpPaste}
                      className="w-11 h-12 sm:w-12 sm:h-12 text-center text-lg font-bold tabular-nums rounded-xl bg-white border border-slate-200/90 text-slate-900 outline-none transition-all shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:border-[#5B52F0] focus:ring-2 focus:ring-[#5B52F0]/15"
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={submitting || otpDigits.join('').length !== 6}
                  className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#5D52F6] to-[#4A3EE8] hover:from-[#5246EE] hover:to-[#4034DA] active:scale-[0.99] disabled:opacity-55 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_24px_-6px_rgba(79,70,229,0.52)] transition-all cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>Verify &amp; Enter App</span>
                  )}
                </button>
              </form>

              {error && (
                <p
                  role="alert"
                  className="mt-3 text-xs text-rose-600 flex items-start gap-1.5 leading-snug px-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </p>
              )}

              <div className="flex items-center justify-between mt-6 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep(false);
                    setError('');
                    setInfoMessage('');
                    setMode('login');
                  }}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || submitting}
                  className="text-[#4F46E5] font-semibold hover:text-[#3730A3] disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer tabular-nums"
                >
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend 6-digit OTP'}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Header */}
              <div className="text-center mb-6">
                <h1 className="text-[24px] font-bold tracking-tight text-slate-900 leading-tight">
                  Welcome to TaskMaster
                </h1>
                <p className="text-[13.5px] text-slate-500 mt-1.5">
                  {mode === 'signup'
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
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSendLoginOtp}
                      disabled={submitting || googleLoading}
                      className="text-xs font-semibold text-[#4F46E5] hover:text-[#3730A3] cursor-pointer disabled:opacity-50"
                    >
                      Sign in with 6-digit Email OTP
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    googleLoading ||
                    (mode === 'signup' && usernameStatus.available === false)
                  }
                  className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#5D52F6] to-[#4A3EE8] hover:from-[#5246EE] hover:to-[#4034DA] active:scale-[0.99] disabled:opacity-55 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_10px_24px_-6px_rgba(79,70,229,0.52)] transition-all cursor-pointer mt-2"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>{mode === 'signup' ? 'Create Account' : 'Sign In'}</span>
                  )}
                </button>
              </form>

              {/* Error message shown directly under the form */}
              {error && (
                <p
                  role="alert"
                  className="mt-3 text-xs text-rose-600 flex items-start gap-1.5 leading-snug px-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </p>
              )}

              {/* Divider */}
              <div className="flex items-center gap-3 my-6">
                <div className="h-px flex-1 bg-slate-200/80" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 bg-white border border-slate-100 px-2.5 py-0.5 rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  OR
                </span>
                <div className="h-px flex-1 bg-slate-200/80" />
              </div>

              {/* Google Login Pill Button */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || submitting}
                className="w-full py-3 px-4 rounded-full bg-white hover:bg-slate-50 border border-slate-200/80 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-[0_2px_8px_rgba(15,23,42,0.04)] active:scale-[0.99] disabled:opacity-60"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#4F46E5]" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>

              {/* Bottom Auth Switcher Link */}
              <p className="text-center text-xs text-slate-500 mt-6">
                {mode === 'signup' ? (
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
