import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export const APP_PERMISSIONS_EVENT = 'taskmaster:permissions-updated';
const STORAGE_KEY_PREFIX = 'taskmaster_device_permissions_v1_';

export interface DevicePermissionsState {
  promptCompleted: boolean;
  autoUpdateAllowed: boolean;
  notificationsGranted: boolean;
  alarmPermissionGranted: boolean;
  updatedAt: string;
}

export type BrowserNotificationStatus = 'granted' | 'denied' | 'default' | 'unsupported';

function getStorageKey(uid?: string | null): string {
  const clean = typeof uid === 'string' && uid.trim() ? uid.trim() : 'device';
  return `${STORAGE_KEY_PREFIX}${clean}`;
}

export function getBrowserNotificationPermission(): BrowserNotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') {
    return perm;
  }
  return 'default';
}

export function getDevicePermissions(uid?: string | null): DevicePermissionsState {
  const liveNotif = getBrowserNotificationPermission() === 'granted';
  const defaultState: DevicePermissionsState = {
    promptCompleted: false,
    autoUpdateAllowed: false,
    notificationsGranted: liveNotif,
    alarmPermissionGranted: false,
    updatedAt: '',
  };

  if (typeof window === 'undefined') return defaultState;

  try {
    const raw =
      window.localStorage.getItem(getStorageKey(uid)) ||
      window.localStorage.getItem(getStorageKey('device'));
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<DevicePermissionsState>;
    const browserPerm = getBrowserNotificationPermission();
    const resolvedNotif =
      browserPerm === 'granted'
        ? true
        : browserPerm === 'denied'
        ? false
        : Boolean(parsed.notificationsGranted);

    return {
      promptCompleted: Boolean(parsed.promptCompleted),
      autoUpdateAllowed: Boolean(parsed.autoUpdateAllowed),
      notificationsGranted: resolvedNotif,
      alarmPermissionGranted: Boolean(parsed.alarmPermissionGranted),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return defaultState;
  }
}

export function saveDevicePermissions(
  uid: string | null | undefined,
  patch: Partial<DevicePermissionsState>
): DevicePermissionsState {
  const current = getDevicePermissions(uid);
  const next: DevicePermissionsState = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(getStorageKey(uid), serialized);
      if (uid) {
        window.localStorage.setItem(getStorageKey('device'), serialized);
      }
      window.dispatchEvent(new CustomEvent(APP_PERMISSIONS_EVENT, { detail: next }));
    } catch {
      // Ignore storage quota errors
    }
  }

  return next;
}

export async function requestTaskNotificationPermission(): Promise<BrowserNotificationStatus> {
  if (Capacitor.isNativePlatform()) {
    try {
      const check = await LocalNotifications.checkPermissions();
      if (check.display === 'granted') {
        return 'granted';
      }
      const req = await LocalNotifications.requestPermissions();
      return req.display === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }

  if (Notification.permission === 'granted') {
    return 'granted';
  }
  if (Notification.permission === 'denied') {
    return 'denied';
  }

  try {
    const result = await Notification.requestPermission();
    if (result === 'granted' || result === 'denied' || result === 'default') {
      return result;
    }
    return 'default';
  } catch {
    return 'denied';
  }
}

export async function configureNativeAlarmChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.createChannel({
      id: 'alarm_channel',
      name: 'Alarms',
      description: 'High priority task reminder alarms',
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: 'ALARM_ACTIONS',
          actions: [
            { id: 'dismiss', title: 'Dismiss', destructive: true },
            { id: 'snooze', title: 'Snooze (10m)' },
          ],
        },
      ],
    });
  } catch {
    // Ignore native channel setup failures
  }
}

export async function unlockReminderAlarmAudio(): Promise<boolean> {
  let unlocked = false;

  if (typeof window !== 'undefined') {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => undefined);
        }
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        source.connect(gain);
        gain.connect(ctx.destination);
        source.start(0);
        unlocked = true;
        window.setTimeout(() => {
          try {
            void ctx.close();
          } catch {
            // Ignore close error
          }
        }, 120);
      }
    } catch {
      // Ignore Web Audio unlock issues
    }
  }

  await configureNativeAlarmChannel();
  return unlocked || Capacitor.isNativePlatform() || true;
}

export async function requestPersistentAppStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    const already = await navigator.storage.persisted?.();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
