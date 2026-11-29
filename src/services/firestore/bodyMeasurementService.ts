import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { BodyMeasurementEntry } from '../../types';
import { getUserDocId, normalizeDateStr, runTrackedWrite, sanitizeDocId, timestampToIso } from './common';

export function buildMeasurementDocId(date: string, bodyPart: string): string {
  return sanitizeDocId(`${normalizeDateStr(date)}_${bodyPart}`, 'meas');
}

function groupMeasurementDocs(docs: Array<Record<string, any>>): BodyMeasurementEntry[] {
  const byDate = new Map<string, BodyMeasurementEntry>();
  for (const data of docs) {
    const date = typeof data.date === 'string' ? data.date : '';
    const bodyPart = typeof data.bodyPart === 'string' ? data.bodyPart : '';
    const size = typeof data.size === 'number' ? data.size : NaN;
    if (!date || !bodyPart || !Number.isFinite(size) || size <= 0) continue;

    const unit: 'in' | 'cm' = data.unit === 'cm' ? 'cm' : 'in';
    let entry = byDate.get(date);
    if (!entry) {
      entry = {
        id: `meas_${date}`,
        date,
        unit,
        measurements: {},
        previousMeasurements: {},
        createdAt: timestampToIso(data.createdAt),
      };
      byDate.set(date, entry);
    }
    entry.unit = unit;
    entry.measurements[bodyPart] = size;
    if (typeof data.previousSize === 'number' && Number.isFinite(data.previousSize)) {
      if (!entry.previousMeasurements) entry.previousMeasurements = {};
      entry.previousMeasurements[bodyPart] = data.previousSize;
    }
  }

  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export async function fetchBodyMeasurements(uid: string): Promise<{
  entries: BodyMeasurementEntry[];
  rawCount: number;
}> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/bodyMeasurements`;
  try {
    const q = query(
      collection(db, 'users', userDocId, 'bodyMeasurements'),
      where('uid', '==', uid)
    );
    const snap = await getDocs(q);
    const docs = snap.docs.map((d) => d.data());
    return { entries: groupMeasurementDocs(docs), rawCount: docs.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeBodyMeasurements(
  uid: string,
  onData: (entries: BodyMeasurementEntry[]) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/bodyMeasurements`;
  const q = query(
    collection(db, 'users', userDocId, 'bodyMeasurements'),
    where('uid', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(groupMeasurementDocs(snap.docs.map((d) => d.data())));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveBodyMeasurementEntryInFirestore(
  uid: string,
  entry: BodyMeasurementEntry,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanDate = normalizeDateStr(entry.date);
  const cleanUnit: 'in' | 'cm' = entry.unit === 'cm' ? 'cm' : 'in';
  const parts = Object.entries(entry.measurements || {}).filter(
    ([, val]) => typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 1000
  );
  if (parts.length === 0) return;

  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/bodyMeasurements`;

  await runTrackedWrite(
    `measurement:${cleanDate}`,
    `Save body measurements (${cleanDate})`,
    OperationType.WRITE,
    path,
    async () => {
      const batch = writeBatch(db);
      for (const [bodyPart, size] of parts) {
        const measurementId = buildMeasurementDocId(cleanDate, bodyPart);
        const ref = doc(db, 'users', userDocId, 'bodyMeasurements', measurementId);
        const prevVal = entry.previousMeasurements?.[bodyPart];
        let existingExists = false;
        try {
          const cachedSnap = await getDocFromCache(ref);
          existingExists = cachedSnap.exists();
        } catch {
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            try {
              const netSnap = await getDoc(ref);
              existingExists = netSnap.exists();
            } catch {
              existingExists = false;
            }
          }
        }

        if (existingExists) {
          const updatePayload: Record<string, any> = {
            size: Math.round(size * 100) / 100,
            unit: cleanUnit,
            updatedAt: serverTimestamp(),
          };
          if (typeof prevVal === 'number' && Number.isFinite(prevVal) && prevVal >= 0) {
            updatePayload.previousSize = Math.round(prevVal * 100) / 100;
          }
          if (typeof entry.notes === 'string') {
            updatePayload.notes = entry.notes.slice(0, 500);
          }
          batch.update(ref, updatePayload);
        } else {
          const createPayload: Record<string, any> = {
            measurementId,
            uid,
            bodyPart: bodyPart.slice(0, 64),
            size: Math.round(size * 100) / 100,
            unit: cleanUnit,
            date: cleanDate,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (typeof prevVal === 'number' && Number.isFinite(prevVal) && prevVal >= 0) {
            createPayload.previousSize = Math.round(prevVal * 100) / 100;
          }
          if (typeof entry.notes === 'string' && entry.notes.length > 0) {
            createPayload.notes = entry.notes.slice(0, 500);
          }
          batch.set(ref, createPayload);
        }
      }
      await batch.commit();
    },
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'body_measurement_save',
        payload: { entry },
      },
    }
  );
}

export async function updateSingleBodyMeasurementInFirestore(
  uid: string,
  date: string,
  bodyPart: string,
  size: number,
  unit: 'in' | 'cm',
  previousSize?: number,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanDate = normalizeDateStr(date);
  const measurementId = buildMeasurementDocId(cleanDate, bodyPart);
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/bodyMeasurements/${measurementId}`;
  const ref = doc(db, 'users', userDocId, 'bodyMeasurements', measurementId);

  await runTrackedWrite(
    `measurement-single:${measurementId}`,
    `Update ${bodyPart} measurement`,
    OperationType.UPDATE,
    path,
    () =>
      updateDoc(ref, {
        size: Math.round(size * 100) / 100,
        unit,
        ...(typeof previousSize === 'number'
          ? { previousSize: Math.round(previousSize * 100) / 100 }
          : {}),
        updatedAt: serverTimestamp(),
      }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'body_measurement_update_single',
        payload: { date: cleanDate, bodyPart, size, unit, previousSize },
      },
    }
  );
}
