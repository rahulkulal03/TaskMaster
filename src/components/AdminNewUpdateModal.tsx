import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  CheckCircle2,
  Eye,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppReleaseInfo,
  clearPublishedAppReleaseForAdmin,
  getInstalledAppVersion,
  publishAppReleaseForAdmin,
  readLocalPublishedRelease,
  suggestNextAppVersion,
} from '../services/firestoreSync';
import { isValidOptionalHttpUrlInput } from '../utils/urlSafety';

interface AdminNewUpdateModalProps {
  isOpen: boolean;
  isDark: boolean;
  onClose: () => void;
  onPreviewPopup?: (release: AppReleaseInfo) => void;
}

export function AdminNewUpdateModal({
  isOpen,
  isDark,
  onClose,
  onPreviewPopup,
}: AdminNewUpdateModalProps) {
  const [installedVersion, setInstalledVersion] = useState(() => getInstalledAppVersion());
  const [activeRelease, setActiveRelease] = useState<AppReleaseInfo | null>(() =>
    readLocalPublishedRelease()
  );
  const [versionInput, setVersionInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [downloadUrlInput, setDownloadUrlInput] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const curInstalled = getInstalledAppVersion();
    const curRelease = readLocalPublishedRelease();
    setInstalledVersion(curInstalled);
    setActiveRelease(curRelease);
    setVersionInput(
      suggestNextAppVersion(curRelease?.version || curInstalled)
    );
    setNotesInput(
      curRelease?.notes ||
        'Improves offline reliability, automatic Firebase cloud sync, and habit tracking performance.'
    );
    setDownloadUrlInput(curRelease?.downloadUrl || '');
    setStatusMessage(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishing) return;
    if (!isValidOptionalHttpUrlInput(downloadUrlInput)) {
      setStatusMessage({
        type: 'error',
        text: 'Download URL must start with https:// or http:// (or leave blank).',
      });
      return;
    }
    setPublishing(true);
    setStatusMessage(null);

    const res = await publishAppReleaseForAdmin({
      version: versionInput,
      notes: notesInput,
      downloadUrl: downloadUrlInput,
      forceNotice: true,
    });

    setPublishing(false);
    if (!res.ok || !res.release) {
      setStatusMessage({
        type: 'error',
        text: res.error || 'Could not publish app update.',
      });
      return;
    }

    setActiveRelease(res.release);
    setStatusMessage({
      type: res.syncedToCloud ? 'success' : 'warning',
      text: res.syncedToCloud
        ? `Update v${res.release.version} published! All online users receive the update popup now, and offline users will see it when back online.`
        : res.warning ||
          `Update v${res.release.version} published locally.`,
    });
  };

  const handleClear = async () => {
    if (clearing) return;
    setClearing(true);
    await clearPublishedAppReleaseForAdmin();
    setActiveRelease(null);
    setClearing(false);
    setStatusMessage({
      type: 'success',
      text: 'Active update prompt cleared for users.',
    });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-md animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} />
      <div
        className={`relative w-full max-w-md max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl border p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 ${
          isDark
            ? 'bg-[#131D33] border-[#1E2B48] text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 pb-3 border-b ${
            isDark ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                isDark
                  ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                  : 'bg-blue-50 border-blue-200 text-blue-600'
              }`}
            >
              <ArrowUpCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">Publish New App Update</h3>
              <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Current device version: v{installedVersion}
                {activeRelease ? ` · Active release: v${activeRelease.version}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Publish Update"
            className={`p-1.5 rounded-lg cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handlePublish} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="admin-release-version"
              className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Update Version <span className="text-rose-400">*</span>
            </label>
            <input
              id="admin-release-version"
              type="text"
              required
              maxLength={32}
              value={versionInput}
              onChange={(e) => setVersionInput(e.target.value)}
              placeholder="e.g. 2.0.4"
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono outline-none transition-colors ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/40 text-white placeholder:text-slate-500 focus:border-blue-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-blue-500'
              }`}
            />
          </div>

          <div>
            <label
              htmlFor="admin-release-notes"
              className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Release Notes <span className="text-rose-400">*</span>
            </label>
            <textarea
              id="admin-release-notes"
              required
              rows={4}
              maxLength={2000}
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value.slice(0, 2000))}
              placeholder="Describe what's fixed or improved in this release..."
              className={`w-full rounded-xl border p-3 text-xs sm:text-sm leading-relaxed outline-none resize-y transition-colors ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/40 text-white placeholder:text-slate-500 focus:border-blue-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-blue-500'
              }`}
            />
          </div>

          <div>
            <label
              htmlFor="admin-release-url"
              className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Browser Download URL (Optional)
            </label>
            <input
              id="admin-release-url"
              type="url"
              maxLength={500}
              value={downloadUrlInput}
              onChange={(e) => setDownloadUrlInput(e.target.value)}
              placeholder="Leave blank for automatic in-app update"
              className={`w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none transition-colors ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/40 text-white placeholder:text-slate-500 focus:border-blue-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-blue-500'
              }`}
            />
          </div>

          {statusMessage && (
            <div
              className={`rounded-xl border px-3 py-2.5 text-xs leading-relaxed flex items-start gap-2 ${
                statusMessage.type === 'success'
                  ? isDark
                    ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : statusMessage.type === 'warning'
                  ? isDark
                    ? 'bg-amber-950/35 border-amber-500/35 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                  : isDark
                  ? 'bg-rose-950/35 border-rose-500/35 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMessage.text}</span>
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={publishing || !versionInput.trim() || !notesInput.trim()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${publishing ? 'animate-spin' : ''}`} />
              <span>{publishing ? 'Publishing Update...' : 'Publish Update to All Users'}</span>
            </button>

            <div className="flex items-center gap-2">
              {activeRelease && onPreviewPopup && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPreviewPopup(activeRelease);
                  }}
                  className={`flex-1 py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/40 text-blue-300 hover:bg-[#1A2846]'
                      : 'bg-slate-50 border-slate-200 text-blue-700 hover:bg-slate-100'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview User Popup</span>
                </button>
              )}

              {activeRelease && (
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClear()}
                  className={`flex-1 py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    isDark
                      ? 'bg-[#0B1120] border-rose-500/30 text-rose-300 hover:bg-rose-950/40'
                      : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{clearing ? 'Clearing...' : 'Clear Update'}</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
