import React, { useEffect, useState } from 'react';
import { ArrowUpCircle, CheckCircle2, Download, Globe, Loader2 } from 'lucide-react';
import { AppReleaseInfo } from '../services/firestoreSync';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AppUpdateModalProps {
  release: AppReleaseInfo | null;
  isOpen: boolean;
  isDark: boolean;
  onApplyAutomaticUpdate: (release: AppReleaseInfo) => Promise<void>;
  onDismissLater: (version: string) => void;
}

export function AppUpdateModal({
  release,
  isOpen,
  isDark,
  onApplyAutomaticUpdate,
  onDismissLater,
}: AppUpdateModalProps) {
  const { isInstallable, install } = usePWAInstall();
  const [phase, setPhase] = useState<'idle' | 'downloading' | 'applying' | 'done'>('idle');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setPhase('idle');
      setProgress(0);
    }
  }, [isOpen, release?.version]);

  if (!isOpen || !release) return null;

  const runAutomaticUpdate = async () => {
    if (phase !== 'idle') return;
    setPhase('downloading');
    setProgress(28);

    await new Promise((r) => window.setTimeout(r, 320));
    setProgress(64);
    setPhase('applying');

    try {
      await onApplyAutomaticUpdate(release);
    } finally {
      setProgress(100);
      setPhase('done');
    }
  };

  const handleBrowserAction = async () => {
    if (isInstallable) {
      try {
        await install();
      } catch {
        // Fallback to automatic update flow
      }
    }
    await runAutomaticUpdate();
  };

  const busy = phase === 'downloading' || phase === 'applying';
  const safeDownloadUrl = (() => {
    const raw = (release.downloadUrl || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? raw : '';
    } catch {
      return '';
    }
  })();

  const progressWidthClass =
    progress >= 100
      ? 'w-full'
      : progress >= 64
      ? 'w-[64%]'
      : progress >= 28
      ? 'w-[28%]'
      : 'w-0';

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/55 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-title"
    >
      <div
        className={`relative w-full max-w-[380px] rounded-2xl border p-6 shadow-2xl animate-in zoom-in-95 duration-200 ${
          isDark
            ? 'bg-[#131D33] border-blue-900/50 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-2">
          <ArrowUpCircle
            className={`w-4 h-4 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}
          />
          <span
            className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
              isDark ? 'text-blue-400' : 'text-blue-600'
            }`}
          >
            UPDATE AVAILABLE
          </span>
        </div>

        <h2
          id="app-update-title"
          className={`mt-2.5 text-2xl sm:text-[26px] font-bold tracking-tight ${
            isDark ? 'text-white' : 'text-slate-900'
          }`}
        >
          TaskMaster {release.version}
        </h2>

        <p
          className={`mt-3 text-sm leading-relaxed whitespace-pre-line ${
            isDark ? 'text-slate-200' : 'text-slate-700'
          }`}
        >
          {release.notes}
        </p>

        <p
          className={`mt-3 text-sm leading-relaxed ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          TaskMaster downloads and applies the update automatically. Your login and data stay.
        </p>

        {phase !== 'idle' && (
          <div
            className={`mt-4 rounded-xl border p-3 ${
              isDark
                ? 'bg-[#0B1120] border-blue-900/40'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span className="flex items-center gap-1.5">
                {phase === 'done' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                )}
                <span>
                  {phase === 'downloading'
                    ? 'Downloading update...'
                    : phase === 'applying'
                    ? 'Applying update automatically...'
                    : `Updated to TaskMaster ${release.version}`}
                </span>
              </span>
              <span className="tabular-nums text-[11px] opacity-80">{progress}%</span>
            </div>
            <div
              className={`w-full h-2 rounded-full overflow-hidden ${
                isDark ? 'bg-slate-800' : 'bg-slate-200'
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${progressWidthClass} ${
                  phase === 'done' ? 'bg-emerald-500' : 'bg-blue-500'
                }`}
              />
            </div>
          </div>
        )}

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            disabled={busy || phase === 'done'}
            onClick={() => void runAutomaticUpdate()}
            className={`w-full min-h-[44px] py-3 px-4 rounded-xl font-bold text-xs uppercase tracking-[0.14em] flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
              isDark
                ? 'bg-[#284A8A] hover:bg-[#3158A3] text-white shadow-lg shadow-blue-950/50'
                : 'bg-[#284A8A] hover:bg-[#3158A3] text-white shadow-md shadow-blue-900/20'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>{busy ? 'UPDATING...' : phase === 'done' ? 'UPDATED' : 'UPDATE'}</span>
          </button>

          {safeDownloadUrl ? (
            <a
              href={safeDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void onApplyAutomaticUpdate(release);
              }}
              className={`w-full min-h-[44px] py-3 px-4 rounded-xl border font-bold text-xs uppercase tracking-[0.14em] flex items-center justify-center gap-2 transition-colors ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/50 text-slate-200 hover:bg-[#1A2846]'
                  : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <Globe className="w-4 h-4" />
              <span>DOWNLOAD IN BROWSER</span>
            </a>
          ) : (
            <button
              type="button"
              disabled={busy || phase === 'done'}
              onClick={() => void handleBrowserAction()}
              className={`w-full min-h-[44px] py-3 px-4 rounded-xl border font-bold text-xs uppercase tracking-[0.14em] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/50 text-slate-200 hover:bg-[#1A2846]'
                  : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <Globe className="w-4 h-4" />
              <span>DOWNLOAD IN BROWSER</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => onDismissLater(release.version)}
            className={`w-full min-h-[44px] py-3 px-4 rounded-xl border font-bold text-xs uppercase tracking-[0.14em] transition-colors cursor-pointer disabled:opacity-50 ${
              isDark
                ? 'bg-transparent border-blue-900/40 text-slate-300 hover:bg-white/5 hover:text-white'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            LATER
          </button>
        </div>
      </div>
    </div>
  );
}
