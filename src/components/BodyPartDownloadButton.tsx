import React, { useEffect, useMemo, useState } from 'react';
import { Check, Download, Loader2 } from 'lucide-react';
import {
  downloadVideoBatch,
  formatBytes,
  getBatchDownloadState,
  getDownloadedVideoMeta,
  isSafeVideoUrl,
  isVideoCacheSupported,
  subscribeVideoCacheChanges,
} from '../utils/exerciseVideoCache';

export interface BodyPartVideoItem {
  url: string;
  name: string;
}

interface BodyPartDownloadButtonProps {
  batchKey: string;
  label: string;
  folderName?: string;
  videos: BodyPartVideoItem[];
  variant?: 'card' | 'header';
  isDark?: boolean;
}

export function BodyPartDownloadButton({
  batchKey,
  label,
  folderName,
  videos,
  variant = 'card',
  isDark = true,
}: BodyPartDownloadButtonProps) {
  const [supported] = useState(() => isVideoCacheSupported());
  const [, setTick] = useState(0);

  useEffect(() => {
    return subscribeVideoCacheChanges(() => setTick((t) => t + 1));
  }, []);

  const uniqueVideos = useMemo(() => {
    const seen = new Set<string>();
    const list: BodyPartVideoItem[] = [];
    for (const v of videos) {
      if (!isSafeVideoUrl(v.url)) continue;
      if (seen.has(v.url)) continue;
      seen.add(v.url);
      list.push(v);
    }
    return list;
  }, [videos]);

  if (!supported || uniqueVideos.length === 0) return null;

  let downloadedCount = 0;
  let totalBytes = 0;
  for (const v of uniqueVideos) {
    const meta = getDownloadedVideoMeta(v.url);
    if (meta) {
      downloadedCount += 1;
      totalBytes += Number(meta.sizeBytes) || 0;
    }
  }

  const totalCount = uniqueVideos.length;
  const allDownloaded = downloadedCount === totalCount;
  const batchState = getBatchDownloadState(batchKey);
  const isDownloading = Boolean(batchState?.active);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (isDownloading) return;
    void downloadVideoBatch(batchKey, uniqueVideos, folderName || label);
  };

  if (variant === 'card') {
    if (isDownloading) {
      return (
        <button
          type="button"
          onClick={handleClick}
          disabled
          className="px-2 py-1 rounded-full bg-blue-600/95 backdrop-blur-md text-white text-[10px] font-bold flex items-center gap-1 shadow-lg border border-blue-300/40"
          title={`Saving ${label} videos offline in app (${batchState?.completed ?? downloadedCount}/${totalCount})`}
          aria-label={`Saving ${label} videos offline in app`}
        >
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>{batchState?.completed ?? downloadedCount}/{totalCount}</span>
        </button>
      );
    }

    if (allDownloaded) {
      return (
        <button
          type="button"
          onClick={handleClick}
          className="p-1.5 sm:p-2 rounded-full bg-emerald-600/95 hover:bg-blue-600 backdrop-blur-md text-white shadow-lg border border-emerald-300/40 hover:border-blue-300/70 inline-flex items-center justify-center cursor-pointer transition-colors active:scale-90"
          title={`All ${totalCount} ${label} videos saved (${formatBytes(totalBytes)}). Tap to download again in full quality.`}
          aria-label={`Download all ${label} videos again`}
        >
          <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={handleClick}
        className={`p-1.5 sm:p-2 rounded-full backdrop-blur-md transition-all shadow-lg cursor-pointer border active:scale-90 ${
          isDark
            ? 'bg-[#0B1120]/85 hover:bg-blue-600 text-blue-300 hover:text-white border-blue-500/40 hover:border-blue-300/70'
            : 'bg-white/90 hover:bg-blue-600 text-blue-600 hover:text-white border-slate-300 hover:border-blue-500'
        }`}
        title={
          downloadedCount > 0
            ? `Save remaining ${totalCount - downloadedCount} ${label} videos offline in app (${downloadedCount}/${totalCount})`
            : `Save all ${totalCount} ${label} videos offline in app`
        }
        aria-label={`Download all ${label} videos offline in app`}
      >
        <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
      </button>
    );
  }

  // Header variant (inside body part drilldown view)
  if (isDownloading) {
    return (
      <div
        className={`mt-2.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border max-w-full ${
          isDark
            ? 'bg-blue-500/15 text-blue-300 border-blue-500/35'
            : 'bg-blue-50 text-blue-700 border-blue-200'
        }`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span className="truncate">
          Saving {batchState?.completed ?? downloadedCount}/{totalCount}
          {batchState?.currentTitle ? ` · ${batchState.currentTitle}.mp4` : ''}
        </span>
      </div>
    );
  }

  if (allDownloaded) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer active:scale-95 transition-colors ${
          isDark
            ? 'bg-emerald-500/15 hover:bg-blue-600/80 text-emerald-300 hover:text-white border-emerald-500/30 hover:border-blue-400'
            : 'bg-emerald-50 hover:bg-blue-600 text-emerald-700 hover:text-white border-emerald-200 hover:border-blue-600'
        }`}
        title={`Tap to download all ${totalCount} videos again in full quality`}
      >
        <Check className="w-3.5 h-3.5 shrink-0" />
        <span>Saved ({formatBytes(totalBytes)}) · Download again</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-xs font-bold shadow-sm cursor-pointer transition-all"
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>
        {downloadedCount > 0
          ? `Save remaining offline (${downloadedCount}/${totalCount})`
          : `Download all ${totalCount} offline`}
      </span>
    </button>
  );
}
