import React, { useEffect, useState } from 'react';
import { Check, Download, Loader2, AlertCircle, Trash2 } from 'lucide-react';
import {
  downloadExerciseVideo,
  formatBytes,
  getDownloadedVideoMeta,
  getDownloadProgress,
  isVideoCacheSupported,
  isVideoDownloading,
  removeCachedVideo,
  subscribeVideoCacheChanges,
} from '../utils/exerciseVideoCache';

interface VideoDownloadButtonProps {
  videoUrl: string;
  exerciseName: string;
  folderName?: string;
  variant?: 'compact' | 'full';
  isDark?: boolean;
}

export function VideoDownloadButton({
  videoUrl,
  exerciseName,
  folderName,
  variant = 'compact',
  isDark = true,
}: VideoDownloadButtonProps) {
  const [supported] = useState(() => isVideoCacheSupported());
  const [, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeVideoCacheChanges(() => setTick((t) => t + 1));
  }, []);

  if (!supported || !videoUrl) return null;

  const meta = getDownloadedVideoMeta(videoUrl);
  const isDownloaded = Boolean(meta);
  const downloading = isVideoDownloading(videoUrl);
  const progress = getDownloadProgress(videoUrl);

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setError(null);
    const ok = await downloadExerciseVideo(videoUrl, exerciseName, undefined, folderName);
    if (!ok) {
      setError('Failed');
    }
  };

  const handleRemove = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setError(null);
    await removeCachedVideo(videoUrl);
  };

  if (variant === 'compact') {
    if (downloading) {
      return (
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          disabled
          className="px-2 py-1 rounded-full bg-blue-600/90 backdrop-blur-md text-white text-[10px] font-bold flex items-center gap-1 shadow-md border border-blue-400/40"
          title="Saving video offline inside the app"
        >
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>{progress !== null && progress > 0 ? `${progress}%` : '...'}</span>
        </button>
      );
    }

    if (isDownloaded) {
      return (
        <button
          type="button"
          onClick={handleDownload}
          className="px-2 py-1 rounded-full bg-emerald-600/90 hover:bg-blue-600 backdrop-blur-md text-white text-[10px] font-bold flex items-center gap-1 shadow-md border border-emerald-400/40 hover:border-blue-300/60 cursor-pointer transition-colors active:scale-90"
          title={`Saved offline in app (${formatBytes(meta!.sizeBytes)}). Tap to re-download.`}
          aria-label={`${exerciseName} saved offline in app`}
        >
          <Check className="w-3 h-3" />
          <span>{formatBytes(meta!.sizeBytes)}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={handleDownload}
        className={`p-1.5 rounded-full backdrop-blur-md text-white transition-all shadow-md cursor-pointer border ${
          error
            ? 'bg-red-600/90 border-red-400/50'
            : 'bg-black/65 hover:bg-blue-600 border-white/20 hover:border-blue-400/60'
        }`}
        title={error ? 'Download failed — tap to retry' : 'Save video offline inside the app'}
      >
        {error ? <AlertCircle className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
      </button>
    );
  }

  // Full variant for modals / detail views
  return (
    <div className="flex flex-wrap items-center gap-2">
      {downloading ? (
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border ${
            isDark
              ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
              : 'bg-blue-50 text-blue-700 border-blue-200'
          }`}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Saving offline in app… {progress !== null && progress > 0 ? `${progress}%` : ''}</span>
        </div>
      ) : isDownloaded ? (
        <>
          <button
            type="button"
            onClick={handleDownload}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer active:scale-95 transition-colors ${
              isDark
                ? 'bg-emerald-500/15 hover:bg-blue-600 text-emerald-300 hover:text-white border-emerald-500/30 hover:border-blue-400'
                : 'bg-emerald-50 hover:bg-blue-600 text-emerald-700 hover:text-white border-emerald-200 hover:border-blue-600'
            }`}
            title="Stored locally inside the app for offline playback. Tap to refresh."
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>Saved offline · {formatBytes(meta!.sizeBytes)}</span>
          </button>
          <button
            type="button"
            onClick={handleRemove}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer active:scale-95 transition-colors ${
              isDark
                ? 'bg-slate-800/80 hover:bg-red-500/20 text-slate-300 hover:text-red-300 border-slate-700 hover:border-red-500/40'
                : 'bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 border-slate-200 hover:border-red-200'
            }`}
            title="Remove this video from in-app offline storage"
            aria-label={`Remove ${exerciseName} offline video`}
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{error ? 'Retry Download' : 'Download Offline'}</span>
        </button>
      )}
    </div>
  );
}
