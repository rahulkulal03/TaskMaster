import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, AlertTriangle, Loader2 } from 'lucide-react';
import {
  CloudSyncSnapshot,
  getActiveSyncUid,
  isOfflineNow,
  subscribeSyncStatus,
} from '../services/localSync';
import { flushPendingCloudMutations } from '../services/firestoreSync';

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

  useEffect(() => {
    return subscribeSyncStatus(setSync);
  }, []);

  const handleRetrySync = () => {
    const uid = getActiveSyncUid();
    if (!uid || isOfflineNow()) return;
    void flushPendingCloudMutations(uid);
  };

  if (sync.state === 'syncing') {
    return (
      <div
        title="Syncing your data with Firebase Firestore"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
          isDark
            ? 'bg-blue-500/10 border-blue-500/30 text-blue-300'
            : 'bg-blue-50 border-blue-200 text-blue-700'
        }`}
      >
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>
          {sync.pendingCount > 0 ? `Syncing (${sync.pendingCount})...` : 'Syncing...'}
        </span>
      </div>
    );
  }

  if (sync.state === 'offline') {
    return (
      <div
        title="Offline mode — changes are saved locally on this device and will auto-sync to Firebase when back online."
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
          isDark
            ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
            : 'bg-amber-50 border-amber-200 text-amber-700'
        }`}
      >
        <CloudOff className="w-3 h-3" />
        <span>
          {sync.pendingCount > 0
            ? `Offline · ${sync.pendingCount} pending`
            : 'Offline · Saved Locally'}
        </span>
      </div>
    );
  }

  if (sync.state === 'error') {
    return (
      <button
        type="button"
        onClick={handleRetrySync}
        title={sync.lastError || 'Cloud sync warning — click to retry'}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
          isDark
            ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25'
            : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
        }`}
      >
        <AlertTriangle className="w-3 h-3" />
        <span>Sync Retry</span>
      </button>
    );
  }

  return (
    <div
      title={
        sync.lastSyncedAt
          ? `Synced to Firebase Firestore at ${new Date(sync.lastSyncedAt).toLocaleTimeString()}`
          : 'Synced with Firebase Firestore'
      }
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
        isDark
          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
          : 'bg-emerald-50 border-emerald-200 text-emerald-700'
      }`}
    >
      <Cloud className="w-3 h-3" />
      <span>Synced</span>
    </div>
  );
}
