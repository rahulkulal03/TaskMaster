import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import {
  CloudSyncSnapshot,
  retryPendingFirestoreWrites,
  subscribeSyncStatus,
} from '../services/firestore/common';

interface CloudSyncBadgeProps {
  isDark: boolean;
}

export function CloudSyncBadge({ isDark }: CloudSyncBadgeProps) {
  const [sync, setSync] = useState<CloudSyncSnapshot>({
    state: 'synced',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    return subscribeSyncStatus(setSync);
  }, []);

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await retryPendingFirestoreWrites();
    } finally {
      setRetrying(false);
    }
  };

  if (sync.state === 'syncing' || retrying) {
    return (
      <div
        title="Synchronizing local and Firebase Cloud Firestore data"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
          isDark
            ? 'bg-blue-500/10 border-blue-500/30 text-blue-300'
            : 'bg-blue-50 border-blue-200 text-blue-700'
        }`}
      >
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>
          Syncing{sync.pendingCount > 0 ? ` (${sync.pendingCount})` : '...'}
        </span>
      </div>
    );
  }

  if (sync.state === 'offline') {
    return (
      <div className="inline-flex items-center gap-1.5">
        <div
          title={
            sync.lastError ||
            'Offline mode — changes are saved locally and will auto-sync to Firebase when online.'
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
            isDark
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
              : 'bg-amber-50 border-amber-200 text-amber-700'
          }`}
        >
          <CloudOff className="w-3 h-3" />
          <span>
            Offline{sync.pendingCount > 0 ? ` · ${sync.pendingCount} local` : ''}
          </span>
        </div>
        {sync.pendingCount > 0 && (
          <button
            type="button"
            onClick={handleRetry}
            title="Sync locally saved changes to Firebase"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
              isDark
                ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/40 text-amber-200'
                : 'bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-800'
            }`}
          >
            <RefreshCw className="w-2.5 h-2.5" />
            <span>Sync</span>
          </button>
        )}
      </div>
    );
  }

  if (sync.state === 'error') {
    return (
      <div className="inline-flex items-center gap-1.5">
        <div
          title={sync.lastError || 'Cloud sync failed'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
            isDark
              ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <AlertTriangle className="w-3 h-3" />
          <span>Sync Failed</span>
        </div>
        <button
          type="button"
          onClick={handleRetry}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
            isDark
              ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-200'
              : 'bg-rose-100 hover:bg-rose-200 border-rose-300 text-rose-800'
          }`}
        >
          <RefreshCw className="w-2.5 h-2.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div
      title={
        sync.lastSyncedAt
          ? `Cloud Synced with Firebase at ${new Date(sync.lastSyncedAt).toLocaleTimeString()}`
          : 'Cloud Synced with Firebase Firestore'
      }
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
        isDark
          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
          : 'bg-emerald-50 border-emerald-200 text-emerald-700'
      }`}
    >
      <Cloud className="w-3 h-3" />
      <span>Cloud Synced</span>
    </div>
  );
}
