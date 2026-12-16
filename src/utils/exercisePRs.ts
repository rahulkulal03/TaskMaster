import { ExercisePR, Workout, WorkoutExercise } from '../types';
import { sanitizeDocId } from '../services/localSync';

export const PR_WORKOUT_ID_PREFIX = 'wrk_pr_';
export const PR_WORKOUT_NAME = '__EXERCISE_PRS__';
export const PR_WORKOUT_DATE = '1970-01-01';
const PR_CHUNK_SIZE = 80;
const CLEARED_SENTINEL_TAG = 'cleared';

export function isPRStorageWorkout(workout: Workout): boolean {
  return Boolean(
    workout &&
      ((typeof workout.id === 'string' && workout.id.startsWith(PR_WORKOUT_ID_PREFIX)) ||
        workout.name === PR_WORKOUT_NAME)
  );
}

function normalizeNameKey(name: string): string {
  return String(name || '').trim().toLowerCase();
}

function normalizeIdKey(id: string): string {
  return sanitizeDocId(id, 'ex').toLowerCase();
}

export function isPRBeats(
  newWeight: number,
  newReps: number,
  existing: ExercisePR | null
): boolean {
  const cleanWeight = Number.isFinite(newWeight) ? Math.max(0, newWeight) : 0;
  const cleanReps = Number.isFinite(newReps) ? Math.max(0, Math.round(newReps)) : 0;
  if (cleanWeight <= 0 && cleanReps <= 0) return false;
  if (!existing) return true;
  if (cleanWeight > existing.weight) return true;
  if (cleanWeight === existing.weight && cleanReps > existing.reps) return true;
  return false;
}

export function getExercisePRMap(workouts: Workout[]): {
  byId: Map<string, ExercisePR>;
  byName: Map<string, ExercisePR>;
} {
  const byId = new Map<string, ExercisePR>();
  const byName = new Map<string, ExercisePR>();
  const clearedIds = new Set<string>();
  const clearedNames = new Set<string>();

  // 1. Scan historical logged workouts (excluding PR storage docs) for weight > 0 PRs
  for (const workout of workouts) {
    if (!workout || isPRStorageWorkout(workout)) continue;
    for (const ex of workout.exercises || []) {
      const weight = typeof ex.weight === 'number' && Number.isFinite(ex.weight) ? ex.weight : 0;
      const reps = typeof ex.reps === 'number' && Number.isFinite(ex.reps) ? ex.reps : 0;
      if (weight <= 0 || reps <= 0) continue;

      const nameKey = normalizeNameKey(ex.name);
      if (!nameKey) continue;
      const prev = byName.get(nameKey) || null;
      if (
        !prev ||
        weight > prev.weight ||
        (weight === prev.weight && reps > prev.reps)
      ) {
        byName.set(nameKey, {
          exerciseId: ex.id,
          exerciseName: ex.name,
          weight,
          reps,
          updatedAt: workout.date || '',
        });
      }
    }
  }

  // 2. Apply explicit PR records stored in wrk_pr_* docs (always take precedence)
  for (const workout of workouts) {
    if (!isPRStorageWorkout(workout)) continue;
    for (const ex of workout.exercises || []) {
      const idKey = normalizeIdKey(ex.id);
      const nameKey = normalizeNameKey(ex.name);
      const isCleared =
        !ex.completed &&
        (ex.reps ?? 0) === 0 &&
        (ex.weight ?? 0) === 0 &&
        Array.isArray(ex.targetMuscles) &&
        ex.targetMuscles.includes(CLEARED_SENTINEL_TAG);

      if (isCleared) {
        clearedIds.add(idKey);
        if (nameKey) clearedNames.add(nameKey);
        byId.delete(idKey);
        if (nameKey) byName.delete(nameKey);
        continue;
      }

      const weight = typeof ex.weight === 'number' && Number.isFinite(ex.weight) ? Math.max(0, ex.weight) : 0;
      const reps = typeof ex.reps === 'number' && Number.isFinite(ex.reps) ? Math.max(0, Math.round(ex.reps)) : 0;
      if (reps <= 0 && weight <= 0) continue;

      const updatedAt =
        Array.isArray(ex.targetMuscles) && ex.targetMuscles[0]
          ? String(ex.targetMuscles[0])
          : workout.date || '';

      const record: ExercisePR = {
        exerciseId: ex.id,
        exerciseName: ex.name,
        weight,
        reps,
        updatedAt,
      };
      clearedIds.delete(idKey);
      if (nameKey) clearedNames.delete(nameKey);
      byId.set(idKey, record);
      if (nameKey) byName.set(nameKey, record);
    }
  }

  return { byId, byName };
}

export function lookupExercisePR(
  prMap: { byId: Map<string, ExercisePR>; byName: Map<string, ExercisePR> },
  exerciseId?: string,
  exerciseName?: string
): ExercisePR | null {
  if (exerciseId) {
    const foundById = prMap.byId.get(normalizeIdKey(exerciseId));
    if (foundById) return foundById;
  }
  if (exerciseName) {
    const foundByName = prMap.byName.get(normalizeNameKey(exerciseName));
    if (foundByName) return foundByName;
  }
  return null;
}

function rebuildPRWorkoutChunks(
  existingWorkouts: Workout[],
  entries: WorkoutExercise[]
): Workout[] {
  const regularWorkouts = existingWorkouts.filter((w) => !isPRStorageWorkout(w));
  if (entries.length === 0) {
    return regularWorkouts;
  }

  const prChunks: Workout[] = [];
  for (let i = 0; i < entries.length; i += PR_CHUNK_SIZE) {
    const chunkIndex = Math.floor(i / PR_CHUNK_SIZE);
    prChunks.push({
      id: `${PR_WORKOUT_ID_PREFIX}${chunkIndex}`,
      name: PR_WORKOUT_NAME,
      date: PR_WORKOUT_DATE,
      completed: false,
      exercises: entries.slice(i, i + PR_CHUNK_SIZE),
    });
  }

  return [...regularWorkouts, ...prChunks];
}

function extractStoredPREntries(workouts: Workout[]): WorkoutExercise[] {
  const entries: WorkoutExercise[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();

  for (const w of workouts) {
    if (!isPRStorageWorkout(w)) continue;
    for (const ex of w.exercises || []) {
      const idKey = normalizeIdKey(ex.id);
      const nameKey = normalizeNameKey(ex.name);
      if (seenIds.has(idKey) || (nameKey && seenNames.has(nameKey))) continue;
      seenIds.add(idKey);
      if (nameKey) seenNames.add(nameKey);
      entries.push(ex);
    }
  }
  return entries;
}

export function upsertExercisePRInWorkouts(
  workouts: Workout[],
  pr: ExercisePR,
  category = 'Strength'
): Workout[] {
  const cleanId = sanitizeDocId(pr.exerciseId, 'ex');
  const cleanIdLower = cleanId.toLowerCase();
  const cleanNameLower = normalizeNameKey(pr.exerciseName);

  const existingEntries = extractStoredPREntries(workouts).filter(
    (ex) =>
      normalizeIdKey(ex.id) !== cleanIdLower &&
      normalizeNameKey(ex.name) !== cleanNameLower
  );

  const newEntry: WorkoutExercise = {
    id: cleanId,
    name: String(pr.exerciseName || 'Exercise').slice(0, 140),
    category: String(category || 'Strength').slice(0, 64),
    sets: 1,
    reps: Math.max(1, Math.round(Number(pr.reps) || 1)),
    weight: Math.max(0, Number(pr.weight) || 0),
    completed: true,
    targetMuscles: [String(pr.updatedAt || new Date().toISOString().slice(0, 10)).slice(0, 40)],
  };

  return rebuildPRWorkoutChunks(workouts, [...existingEntries, newEntry]);
}

export function clearExercisePRInWorkouts(
  workouts: Workout[],
  exerciseId: string,
  exerciseName: string,
  category = 'Strength'
): Workout[] {
  const cleanId = sanitizeDocId(exerciseId, 'ex');
  const cleanIdLower = cleanId.toLowerCase();
  const cleanNameLower = normalizeNameKey(exerciseName);

  const existingEntries = extractStoredPREntries(workouts).filter(
    (ex) =>
      normalizeIdKey(ex.id) !== cleanIdLower &&
      normalizeNameKey(ex.name) !== cleanNameLower
  );

  const hasHistoricalWeight = workouts.some(
    (w) =>
      !isPRStorageWorkout(w) &&
      (w.exercises || []).some(
        (ex) =>
          normalizeNameKey(ex.name) === cleanNameLower &&
          (ex.weight ?? 0) > 0 &&
          (ex.reps ?? 0) > 0
      )
  );

  if (hasHistoricalWeight) {
    existingEntries.push({
      id: cleanId,
      name: String(exerciseName || 'Exercise').slice(0, 140),
      category: String(category || 'Strength').slice(0, 64),
      sets: 1,
      reps: 0,
      weight: 0,
      completed: false,
      targetMuscles: [CLEARED_SENTINEL_TAG],
    });
  }

  return rebuildPRWorkoutChunks(workouts, existingEntries);
}
