import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  MAIN_BODY_PARTS, 
  MainBodyPart, 
  EXERCISE_DB, 
  Exercise
} from "../data/exercises";
import { BodyMeasurementEntry, ExercisePR, Workout, WorkoutExercise } from '../types';
import { createDocId } from '../services/localSync';
import {
  clearExercisePRInWorkouts,
  getExercisePRMap,
  isPRBeats,
  isPRStorageWorkout,
  lookupExercisePR,
  upsertExercisePRInWorkouts,
} from '../utils/exercisePRs';
import { 
  Trash2, 
  Dumbbell, 
  Calendar, 
  CheckCircle2, 
  Circle, 
  X, 
  Sparkles, 
  ChevronLeft,
  ChevronRight,
  Plus, 
  Search,
  Check,
  Flame,
  Activity,
  Layers,
  Home,
  Info,
  Lightbulb,
  LayoutGrid,
  Trophy
} from 'lucide-react';
import { YogaIcon } from './icons/YogaIcon';
import { BodyMeasurementsModal } from './BodyMeasurementsModal';
import { ExerciseVideo } from './ExerciseVideo';
import { VideoDownloadButton } from './VideoDownloadButton';
import { BodyPartDownloadButton } from './BodyPartDownloadButton';
import { motion, AnimatePresence } from 'motion/react';
import { format, addMonths, subMonths } from 'date-fns';
import { t, translateTerm } from '../translations';

interface WorkoutTrackerProps {
  workouts: Workout[];
  setWorkouts: React.Dispatch<React.SetStateAction<Workout[]>>;
  isDark: boolean;
  language?: string;
  currentMonth?: Date;
  onPrevMonth?: () => void;
  onNextMonth?: () => void;
  onToday?: () => void;
  bodyMeasurements?: BodyMeasurementEntry[];
  onSaveBodyMeasurement?: (entry: BodyMeasurementEntry) => Promise<void> | void;
  onRefreshBodyMeasurements?: () => Promise<void> | void;
  profileWeight?: string;
  profileWeightUnit?: 'kg' | 'lbs';
  profileHeight?: string;
  profileHeightUnit?: 'cm' | 'ft';
  onSyncProfileMetrics?: (updates: {
    weight?: string;
    weightUnit?: 'kg' | 'lbs';
    height?: string;
    heightUnit?: 'cm' | 'ft';
  }) => void;
  onLogExercise?: (
    date: string,
    exercise: WorkoutExercise,
    exerciseSourceId: string,
    isUpdate: boolean
  ) => Promise<void> | void;
  onToggleExercise?: (
    date: string,
    workoutId: string,
    completed: boolean,
    exerciseName: string
  ) => Promise<void> | void;
  onDeleteExercise?: (
    date: string,
    workoutId: string,
    exerciseName: string
  ) => Promise<void> | void;
  onClearDayWorkout?: (date: string, workoutIds: string[]) => Promise<void> | void;
  onSaveExercisePR?: (
    exerciseName: string,
    weight: number,
    reps: number
  ) => Promise<void> | void;
}

export function WorkoutTracker({ 
  workouts, 
  setWorkouts, 
  isDark, 
  language = 'en',
  currentMonth,
  onPrevMonth,
  onNextMonth,
  onToday,
  bodyMeasurements,
  onSaveBodyMeasurement,
  onRefreshBodyMeasurements,
  profileWeight,
  profileWeightUnit,
  profileHeight,
  profileHeightUnit,
  onSyncProfileMetrics,
  onLogExercise,
  onToggleExercise,
  onDeleteExercise,
  onClearDayWorkout,
  onSaveExercisePR,
}: WorkoutTrackerProps) {
  const [localMonth, setLocalMonth] = useState(new Date());
  const activeMonth = currentMonth || localMonth;
  const handleMonthPrev = onPrevMonth || (() => setLocalMonth(m => subMonths(m, 1)));
  const handleMonthNext = onNextMonth || (() => setLocalMonth(m => addMonths(m, 1)));
  const handleMonthToday = onToday || (() => setLocalMonth(new Date()));

  // Navigation & Drilldown state
  const [selectedCategory, setSelectedCategory] = useState<MainBodyPart | null>(null);
  const [selectedSubPart, setSelectedSubPart] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'drilldown' | 'today-log'>('grid');

  // Exercise logging modal/drawer state
  const [activeExerciseToLog, setActiveExerciseToLog] = useState<Exercise | null>(null);
  const [logSets, setLogSets] = useState(3);
  const [logReps, setLogReps] = useState(10);
  const [logWeight, setLogWeight] = useState(0);
  const [justLoggedId, setJustLoggedId] = useState<string | null>(null);

  // Exercise Personal Record (PR) modal state
  const [prModalExercise, setPrModalExercise] = useState<{
    id: string;
    name: string;
    category: string;
    image?: string;
    videoUrl?: string;
    gifUrl?: string;
    defaultReps?: number;
  } | null>(null);
  const [prWeightInput, setPrWeightInput] = useState<string>('');
  const [prRepsInput, setPrRepsInput] = useState<string>('');
  const [prError, setPrError] = useState<string | null>(null);

  // Exercise how-to instructions & animated GIF modal state
  const [infoModalExercise, setInfoModalExercise] = useState<Exercise | null>(null);

  // Body part size measurements modal state
  const [showMeasurementModal, setShowMeasurementModal] = useState(false);
  const [measurementHighlightPart, setMeasurementHighlightPart] = useState<string | undefined>(undefined);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const gridScrollPosRef = useRef<number>(0);
  const shouldRestoreGridScrollRef = useRef<boolean>(false);

  const subPartScrollRef = useRef<HTMLDivElement>(null);
  const [subPartCanScroll, setSubPartCanScroll] = useState<{ left: boolean; right: boolean }>({ left: false, right: false });
  const isDraggingSubPartsRef = useRef(false);
  const subPartDragStartXRef = useRef(0);
  const subPartDragScrollLeftRef = useRef(0);
  const subPartDidDragRef = useRef(false);

  const updateSubPartScrollButtons = () => {
    const el = subPartScrollRef.current;
    if (!el) {
      setSubPartCanScroll({ left: false, right: false });
      return;
    }
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setSubPartCanScroll(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  const slideSubParts = (direction: 'left' | 'right') => {
    const el = subPartScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -180 : 180, behavior: 'smooth' });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingSubPartsRef.current || !subPartScrollRef.current) return;
      const dx = e.pageX - subPartDragStartXRef.current;
      if (Math.abs(dx) > 5) {
        subPartDidDragRef.current = true;
      }
      subPartScrollRef.current.scrollLeft = subPartDragScrollLeftRef.current - dx;
      updateSubPartScrollButtons();
    };

    const handleMouseUp = () => {
      if (!isDraggingSubPartsRef.current) return;
      isDraggingSubPartsRef.current = false;
      setTimeout(() => {
        subPartDidDragRef.current = false;
      }, 0);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  useEffect(() => {
    if (viewMode !== 'drilldown' || !selectedCategory) return;
    const el = subPartScrollRef.current;
    if (el) el.scrollLeft = 0;

    updateSubPartScrollButtons();
    const rafId = requestAnimationFrame(updateSubPartScrollButtons);
    const timerId = window.setTimeout(updateSubPartScrollButtons, 220);

    const handleWheel = (e: WheelEvent) => {
      if (!el || el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        updateSubPartScrollButtons();
      }
    };

    let observer: ResizeObserver | null = null;
    if (el) {
      el.addEventListener('wheel', handleWheel, { passive: false });
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(updateSubPartScrollButtons);
        observer.observe(el);
      }
    }
    window.addEventListener('resize', updateSubPartScrollButtons);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      el?.removeEventListener('wheel', handleWheel);
      observer?.disconnect();
      window.removeEventListener('resize', updateSubPartScrollButtons);
    };
  }, [viewMode, selectedCategory, language]);

  const scrollToTop = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const restoreGridScroll = () => {
    if (scrollContainerRef.current && shouldRestoreGridScrollRef.current) {
      scrollContainerRef.current.scrollTop = gridScrollPosRef.current;
    }
  };

  useEffect(() => {
    if (viewMode !== 'grid') {
      scrollToTop();
      const rafId = requestAnimationFrame(scrollToTop);
      return () => cancelAnimationFrame(rafId);
    }
  }, [viewMode, selectedCategory]);

  const handleClearTodayWorkout = () => {
    if (todayWorkouts.length === 0) return;
    const removedIds = todayExerciseItems.map(item => item.exercise.id);
    setWorkouts(prev => prev.map(w => (w.date === today ? { ...w, exercises: [] } : w)));
    if (onClearDayWorkout && removedIds.length > 0) {
      void onClearDayWorkout(today, removedIds);
    }
  };

  const getExerciseInstructions = (exercise: Exercise, lang: string): { steps: string[]; tips: string[] } => {
    if (lang === 'en' && exercise.instructions && exercise.instructions.length > 0) {
      return {
        steps: exercise.instructions,
        tips: exercise.tips && exercise.tips.length > 0 ? exercise.tips : [
          'Maintain a stable breathing rhythm: exhale on the concentric contraction, inhale on release.',
          'Focus on full mind-muscle connection and continuous tension without using body momentum.',
          'Keep your core braced and spine protected throughout the entire movement.'
        ]
      };
    }

    if (exercise.instructions && exercise.instructions.length > 0) {
      const translatedFirst = translateTerm(lang, exercise.instructions[0]);
      if (translatedFirst && translatedFirst !== exercise.instructions[0]) {
        return {
          steps: exercise.instructions.map(s => translateTerm(lang, s)),
          tips: (exercise.tips && exercise.tips.length > 0 ? exercise.tips : [
            'Maintain a stable breathing rhythm: exhale on the concentric contraction, inhale on release.',
            'Focus on full mind-muscle connection and continuous tension without using body momentum.',
            'Keep your core braced and spine protected throughout the entire movement.'
          ]).map(t => translateTerm(lang, t))
        };
      }
    }

    const target = exercise.targetMuscles.map(m => translateTerm(lang, m)).join(', ') || translateTerm(lang, 'target muscles');
    const step1 = `${translateTerm(lang, 'Setup & Starting Position')}: ${translateTerm(lang, 'Position yourself securely, aligning your posture and pre-engaging your core before beginning.')}`;
    const step2 = `${translateTerm(lang, 'Movement Initiation')}: ${translateTerm(lang, 'Initiate the movement smoothly by contracting your')} ${target}, ${translateTerm(lang, 'keeping the movement strictly controlled.')}`;
    const step3 = `${translateTerm(lang, 'Peak Squeeze & Breathing')}: ${translateTerm(lang, 'Squeeze the target muscle hard at the peak of the contraction for 1–2 seconds while exhaling.')}`;
    const step4 = `${translateTerm(lang, 'Controlled Return')}: ${translateTerm(lang, 'Inhale as you lower the weight or return to the starting position over 2–3 controlled seconds without letting tension drop.')}`;

    const tip1 = `${translateTerm(lang, 'Do not use momentum or swinging—isolate the')} ${target}.`;
    const tip2 = translateTerm(lang, 'Keep breathing rhythmic and never hold your breath during repetitions.');
    const tip3 = translateTerm(lang, 'Ensure full range of motion without compromising joint safety.');

    return {
      steps: [step1, step2, step3, step4],
      tips: [tip1, tip2, tip3]
    };
  };

  const today = format(new Date(), 'yyyy-MM-dd');
  const todayWorkouts = workouts.filter(w => !isPRStorageWorkout(w) && w.date === today);
  const todayWorkout = todayWorkouts[0];
  const todayExerciseItems = todayWorkouts.flatMap(w =>
    (w.exercises || []).map(exercise => ({ workoutId: w.id, exercise }))
  );

  const exercisePRMap = useMemo(() => getExercisePRMap(workouts), [workouts]);
  const getPRForExercise = (exerciseId?: string, exerciseName?: string): ExercisePR | null =>
    lookupExercisePR(exercisePRMap, exerciseId, exerciseName);

  const handleOpenPRModal = (exercise: {
    id: string;
    name: string;
    category: string;
    image?: string;
    videoUrl?: string;
    gifUrl?: string;
    defaultReps?: number;
  }) => {
    const dbMatch = EXERCISE_DB.find(
      ex => ex.id === exercise.id || ex.name.toLowerCase() === exercise.name.toLowerCase()
    );
    const resolvedId = dbMatch?.id || exercise.id;
    const existingPR = getPRForExercise(resolvedId, exercise.name);

    setPrModalExercise({
      id: resolvedId,
      name: exercise.name,
      category: exercise.category,
      image: exercise.image || dbMatch?.image,
      videoUrl: exercise.videoUrl || dbMatch?.videoUrl,
      gifUrl: exercise.gifUrl || dbMatch?.gifUrl,
      defaultReps: exercise.defaultReps || dbMatch?.defaultReps || 10,
    });
    setPrWeightInput(existingPR ? String(existingPR.weight) : '');
    setPrRepsInput(existingPR ? String(existingPR.reps) : String(exercise.defaultReps || dbMatch?.defaultReps || 1));
    setPrError(null);
  };

  const handleSavePR = () => {
    if (!prModalExercise) return;
    const trimmedWeight = prWeightInput.trim();
    const parsedWeight = trimmedWeight === '' ? 0 : parseFloat(trimmedWeight);
    const parsedReps = parseInt(prRepsInput.trim(), 10);

    if (!Number.isFinite(parsedWeight) || parsedWeight < 0) {
      setPrError('Please enter a valid highest weight (0 or more).');
      return;
    }
    if (!Number.isFinite(parsedReps) || parsedReps < 1) {
      setPrError('Please enter how many reps (at least 1).');
      return;
    }

    const cleanWeight = Math.round(parsedWeight * 100) / 100;
    const cleanReps = Math.round(parsedReps);
    const prRecord: ExercisePR = {
      exerciseId: prModalExercise.id,
      exerciseName: prModalExercise.name,
      weight: cleanWeight,
      reps: cleanReps,
      updatedAt: today,
    };

    setWorkouts(prev => upsertExercisePRInWorkouts(prev, prRecord, prModalExercise.category));
    if (onSaveExercisePR) {
      void onSaveExercisePR(prModalExercise.name, cleanWeight, cleanReps);
    }
    setPrModalExercise(null);
    setPrError(null);
  };

  const handleClearPR = () => {
    if (!prModalExercise) return;
    setWorkouts(prev =>
      clearExercisePRInWorkouts(
        prev,
        prModalExercise.id,
        prModalExercise.name,
        prModalExercise.category
      )
    );
    setPrModalExercise(null);
    setPrError(null);
  };

  const handleSelectCategory = (category: MainBodyPart) => {
    if (viewMode === 'grid' && scrollContainerRef.current) {
      gridScrollPosRef.current = scrollContainerRef.current.scrollTop;
    }
    shouldRestoreGridScrollRef.current = false;
    setSelectedCategory(category);
    setSelectedSubPart('All');
    setViewMode('drilldown');
  };

  const handleBackToGrid = () => {
    shouldRestoreGridScrollRef.current = true;
    setSelectedCategory(null);
    setSelectedSubPart('All');
    setViewMode('grid');
  };

  const handleOpenLogModal = (exercise: Exercise) => {
    setActiveExerciseToLog(exercise);
    const existingItem = todayExerciseItems.find(
      item => item.exercise.name.toLowerCase() === exercise.name.toLowerCase()
    );
    setLogSets(existingItem ? existingItem.exercise.sets : (exercise.defaultSets || 3));
    setLogReps(existingItem ? existingItem.exercise.reps : (exercise.defaultReps || 10));
    setLogWeight(existingItem ? (existingItem.exercise.weight ?? 0) : 0);
  };

  const isExerciseLogged = (exercise: Exercise) => {
    if (todayExerciseItems.length === 0) return false;
    return todayExerciseItems.some(item => item.exercise.name.toLowerCase() === exercise.name.toLowerCase());
  };

  const handleConfirmLogExercise = (exercise: Exercise, customSets?: number, customReps?: number, customWeight?: number) => {
    const sets = customSets !== undefined ? customSets : logSets;
    const reps = customReps !== undefined ? customReps : logReps;
    const weight = customWeight !== undefined ? customWeight : logWeight;

    const existingItem = todayExerciseItems.find(
      item => item.exercise.name.toLowerCase() === exercise.name.toLowerCase()
    );

    const targetWorkout: Workout = existingItem
      ? workouts.find(w => w.id === existingItem.workoutId) || todayWorkout || { id: `wrk_${today}`, date: today, exercises: [] }
      : todayWorkout || { id: `wrk_${today}`, date: today, exercises: [] };

    let updatedExercises: WorkoutExercise[];
    let loggedExercise: WorkoutExercise;
    const isUpdate = Boolean(existingItem);

    if (existingItem) {
      loggedExercise = {
        ...existingItem.exercise,
        sets,
        reps,
        weight,
      };
      updatedExercises = (targetWorkout.exercises || []).map(e =>
        e.id === existingItem.exercise.id ? loggedExercise : e
      );
    } else {
      loggedExercise = {
        id: createDocId('ex'),
        name: exercise.name,
        category: exercise.category,
        image: exercise.image || undefined,
        targetMuscles: exercise.targetMuscles.length > 0 ? exercise.targetMuscles : undefined,
        sets,
        reps,
        weight,
        completed: false
      };
      updatedExercises = [...(targetWorkout.exercises || []), loggedExercise];
    }

    const exists = workouts.some(w => w.id === targetWorkout.id);
    let updatedWorkouts = exists
      ? workouts.map(w => (w.id === targetWorkout.id ? { ...w, exercises: updatedExercises } : w))
      : [...workouts, { ...targetWorkout, exercises: updatedExercises }];

    const currentPR = getPRForExercise(exercise.id, exercise.name);
    if (weight > 0 && reps > 0 && isPRBeats(weight, reps, currentPR)) {
      updatedWorkouts = upsertExercisePRInWorkouts(
        updatedWorkouts,
        {
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          weight,
          reps,
          updatedAt: today,
        },
        exercise.category
      );
    }

    setWorkouts(updatedWorkouts);
    setActiveExerciseToLog(null);
    if (onLogExercise) {
      void onLogExercise(targetWorkout.date, loggedExercise, exercise.id, isUpdate);
    }
  };

  const handleToggleExercise = (workoutId: string, exerciseId: string) => {
    const targetWorkout = workouts.find(w => w.id === workoutId);
    const targetEx = targetWorkout?.exercises.find(e => e.id === exerciseId);
    const nextCompleted = targetEx ? !targetEx.completed : true;

    setWorkouts(workouts.map(w => {
      if (w.id === workoutId) {
        return {
          ...w,
          exercises: w.exercises.map(e => 
            e.id === exerciseId ? { ...e, completed: nextCompleted } : e
          )
        };
      }
      return w;
    }));

    if (onToggleExercise && targetWorkout && targetEx) {
      void onToggleExercise(targetWorkout.date, exerciseId, nextCompleted, targetEx.name);
    }
  };

  const handleDeleteExercise = (workoutId: string, exerciseId: string) => {
    const targetWorkout = workouts.find(w => w.id === workoutId);
    const targetEx = targetWorkout?.exercises.find(e => e.id === exerciseId);

    setWorkouts(workouts.map(w => {
      if (w.id === workoutId) {
        return {
          ...w,
          exercises: w.exercises.filter(e => e.id !== exerciseId)
        };
      }
      return w;
    }));

    if (onDeleteExercise && targetWorkout && targetEx) {
      void onDeleteExercise(targetWorkout.date, exerciseId, targetEx.name);
    }
  };

  const matchesBodyPartCategory = (catName: string, cat: string, sub: string) => {
    const catUpper = cat.toUpperCase();
    return catUpper === catName ||
      (catName === 'ABDOMEN' && (cat === 'Core & Abs' || catUpper === 'ABDOMEN')) ||
      (catName === 'LEGS' && (cat === 'Legs' || catUpper === 'LEGS')) ||
      (catName === 'BACK' && (cat === 'Back' || catUpper === 'BACK')) ||
      (catName === 'CHEST' && (cat === 'Chest' || catUpper === 'CHEST')) ||
      (catName === 'BICEPS' && (catUpper === 'BICEPS' || sub.toLowerCase().includes('bicep'))) ||
      (catName === 'TRICEPS' && (catUpper === 'TRICEPS' || sub.toLowerCase().includes('tricep'))) ||
      (catName === 'FOREARMS' && (catUpper === 'FOREARMS' || sub.toLowerCase().includes('forearm'))) ||
      (catName === 'SHOULDER' && (cat === 'Shoulders' || catUpper === 'SHOULDER')) ||
      (catName === 'CARDIO' && (catUpper === 'CARDIO' || cat === 'Full Body & Cardio')) ||
      (catName === 'CROSSFIT' && catUpper === 'CROSSFIT') ||
      (catName === 'KEGEL' && catUpper === 'KEGEL') ||
      (catName === 'YOGA' && catUpper === 'YOGA') ||
      (catName === 'FULL BODY' && catUpper === 'FULL BODY') ||
      (catName === 'HOME WORKOUT' && catUpper === 'HOME WORKOUT');
  };

  // Get exercises for current category & subpart
  const getFilteredExercises = () => {
    if (!selectedCategory) return [];
    
    const catName = selectedCategory.name.toUpperCase();
    const matchesCatAndSub = (ex: Exercise, cat: string, sub: string) => {
      const matchCat = matchesBodyPartCategory(catName, cat, sub);

      if (!matchCat) return false;

      const selectedSubLower = selectedSubPart.toLowerCase();
      const exSubLower = sub.toLowerCase();
      return selectedSubPart === 'All' ||
        exSubLower === selectedSubLower ||
        (selectedSubLower !== 'traps' && exSubLower !== 'traps' && (
          exSubLower.includes(selectedSubLower) ||
          selectedSubLower.includes(exSubLower) ||
          ex.name.toLowerCase().includes(selectedSubLower)
        ));
    };

    return EXERCISE_DB.filter(ex => {
      const matchCatSub =
        matchesCatAndSub(ex, ex.category, ex.subPart) ||
        matchesCatAndSub(ex, ex.mainBodyPart, ex.subPart) ||
        (ex.additionalCategories?.some(t => matchesCatAndSub(ex, t.category, t.subPart)) ?? false);

      const matchSearch = !searchQuery || 
                          ex.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          ex.targetMuscles.some(m => m.toLowerCase().includes(searchQuery.toLowerCase()));

      return matchCatSub && matchSearch;
    }).sort((a, b) => a.name.localeCompare(b.name));
  };

  const selectedCategoryVideos = useMemo(() => {
    if (!selectedCategory) return [];
    const catName = selectedCategory.name.toUpperCase();
    return EXERCISE_DB.filter((ex) =>
      Boolean(ex.videoUrl) &&
      (matchesBodyPartCategory(catName, ex.category, ex.subPart) ||
        matchesBodyPartCategory(catName, ex.mainBodyPart, ex.subPart) ||
        (ex.additionalCategories?.some((t) =>
          matchesBodyPartCategory(catName, t.category, t.subPart)
        ) ?? false))
    ).map((ex) => ({ url: ex.videoUrl as string, name: ex.name }));
  }, [selectedCategory]);

  const todayExercisesCount = todayExerciseItems.length;
  const completedTodayCount = todayExerciseItems.filter(item => item.exercise.completed).length;

  return (
    <div className={`w-full flex-1 flex flex-col min-h-0 select-none transition-colors duration-300 bg-transparent ${
      isDark ? 'text-white' : 'text-slate-900'
    }`}>
      
      {/* Top Header Bar */}
      <div className={`wt-topbar px-3 py-2.5 sm:px-6 sm:py-3.5 flex items-center justify-between gap-2 border-b shrink-0 transition-colors duration-300 ${
        isDark ? 'border-blue-900/30 bg-[#0B1120]' : 'border-slate-200 bg-white'
      }`}>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {viewMode !== 'grid' ? (
            <button
              onClick={handleBackToGrid}
              className={`p-1 -ml-1 rounded-full active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer ${
                isDark ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
              }`}
              title="Back to Body Parts"
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
            </button>
          ) : (
            <div className="flex items-center justify-center shrink-0">
              <button
                data-tour="body-measurements-btn"
                type="button"
                onClick={() => {
                  setMeasurementHighlightPart(undefined);
                  setShowMeasurementModal(true);
                }}
                title={translateTerm(language, 'Body Part Sizes') || 'Add Body Part Sizes'}
                aria-label={translateTerm(language, 'Body Part Sizes') || 'Add Body Part Sizes'}
                className={`p-1 -ml-1 rounded-full active:scale-95 transition-all flex items-center justify-center cursor-pointer ${
                  isDark ? 'hover:bg-blue-500/15 text-blue-400 hover:text-blue-300' : 'hover:bg-blue-50 text-blue-600 hover:text-blue-700'
                }`}
              >
                <LayoutGrid className="w-5 h-5" />
              </button>
            </div>
          )}

          <h2 className={`text-base sm:text-xl font-bold tracking-tight truncate ${
            isDark ? 'text-white' : 'text-slate-900'
          }`}>
            {viewMode === 'drilldown' && selectedCategory 
              ? translateTerm(language, selectedCategory.name)
              : viewMode === 'today-log' 
              ? translateTerm(language, "Today's Logged Workout") 
              : translateTerm(language, "Body Parts Exercises")}
          </h2>
        </div>

        {/* Top Right Actions: Today's log switcher */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={() => {
              if (viewMode === 'grid' && scrollContainerRef.current) {
                gridScrollPosRef.current = scrollContainerRef.current.scrollTop;
              }
              if (viewMode === 'today-log') {
                shouldRestoreGridScrollRef.current = true;
                setViewMode('grid');
              } else {
                shouldRestoreGridScrollRef.current = false;
                setViewMode('today-log');
              }
            }}
            className={`px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
              viewMode === 'today-log'
                ? 'bg-blue-600 text-white shadow-md'
                : todayExercisesCount > 0 
                ? 'bg-red-500/20 text-red-400 border border-red-500/40 hover:bg-red-500/30' 
                : isDark 
                ? 'bg-[#131D33] text-blue-200 border border-blue-900/40 hover:bg-[#1A2846] hover:text-white' 
                : 'bg-neutral-200 text-neutral-900 hover:bg-neutral-300'
            }`}
            title="Toggle Today's Logged Workout"
          >
            {viewMode === 'today-log' ? (
              <>
                <Dumbbell className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>{translateTerm(language, 'Grid')}</span>
              </>
            ) : (
              <span>{translateTerm(language, 'Today')} ({completedTodayCount}/{todayExercisesCount})</span>
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto custom-scrollbar p-2 sm:p-4 [overflow-anchor:none] transition-colors duration-300 bg-transparent"
      >
        <AnimatePresence mode="wait">
          
          {/* ========================================================================= */}
          {/* 1. 2-COLUMN / 3-ROW BODY PARTS GRID (9:16 RATIO, 3 ROWS x 2 COLS FRAME)   */}
          {/* ========================================================================= */}
          {viewMode === 'grid' && (
            <motion.div
              key="grid-view"
              ref={(el) => {
                if (el && shouldRestoreGridScrollRef.current) {
                  restoreGridScroll();
                }
              }}
              onAnimationStart={() => {
                if (shouldRestoreGridScrollRef.current) {
                  restoreGridScroll();
                  requestAnimationFrame(() => {
                    restoreGridScroll();
                    shouldRestoreGridScrollRef.current = false;
                  });
                }
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="max-w-xl sm:max-w-3xl md:max-w-4xl mx-auto pb-2 sm:pb-3 pt-1"
            >
              {/* Grid of 3D Muscular Figures - significantly enlarged exercise boxes */}
              <div className="grid grid-cols-2 sm:grid-cols-3 justify-items-center gap-3.5 sm:gap-5 md:gap-6 pt-1 sm:pt-2 px-1 sm:px-3">
                {MAIN_BODY_PARTS.map((part, partIdx) => (
                  <motion.button
                    key={part.id}
                    type="button"
                    data-tour={partIdx === 0 ? 'workout-card' : undefined}
                    whileHover={{ scale: 1.02, y: -2 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => handleSelectCategory(part)}
                    className={`group relative flex flex-col items-center justify-between rounded-3xl sm:rounded-[28px] border shadow-xl p-0 w-full max-w-[220px] sm:max-w-[260px] md:max-w-[280px] aspect-[9/15] transition-colors duration-200 overflow-hidden cursor-pointer ${
                      isDark
                        ? 'bg-[#0D1527] hover:bg-[#131E35] border-blue-900/35 hover:border-blue-700/60 shadow-black/40'
                        : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-blue-400 shadow-slate-200/70'
                    }`}
                  >
                    {/* Fixed uniform image box inside the card - perfectly centered from head to toe */}
                    <div className="w-full flex-1 min-h-0 relative flex items-center justify-center overflow-hidden pt-3 sm:pt-4 px-2 pb-1.5">
                      {part.image ? (
                        <img 
                          src={part.image} 
                          alt={translateTerm(language, part.name)}
                          className={`w-full h-full object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.5)] transition-transform duration-300 ${
                            part.id === 'forearms'
                              ? 'scale-[2.10] translate-y-1.5 group-hover:scale-[2.15]'
                              : part.id === 'kegel'
                              ? 'scale-[2.05] translate-y-1.5 group-hover:scale-[2.10]'
                              : part.id === 'cardio'
                              ? 'scale-[1.70] group-hover:scale-[1.75]'
                              : part.id === 'full-body'
                              ? 'scale-[1.55] group-hover:scale-[1.55]'
                              : (part.id === 'back' || part.id === 'abdomen')
                              ? 'scale-[1.90] group-hover:scale-[1.95]'
                              : part.id === 'legs'
                              ? 'scale-[1.85] group-hover:scale-[1.85]'
                              : part.id === 'yoga'
                              ? 'scale-[1.65] group-hover:scale-[1.60]'
                              : part.id === 'home-workout'
                              ? 'scale-[1.75] group-hover:scale-[1.80]'
                              : 'scale-[1.90] group-hover:scale-[1.95]'
                          }`}
                          style={{ filter: part.needsHueShift ? 'hue-rotate(180deg)' : 'none' }}
                          referrerPolicy="no-referrer"
                        />
                      ) : part.id === 'yoga' ? (
                        <div className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center group-hover:scale-110 transition-all duration-300 shadow-inner ${
                          isDark
                            ? 'bg-blue-500/15 border-blue-500/30 text-blue-400 group-hover:border-blue-400'
                            : 'bg-blue-50 border-blue-200 text-blue-600 group-hover:border-blue-400'
                        }`}>
                          <YogaIcon className="w-8 h-8 sm:w-10 sm:h-10 transition-colors" />
                        </div>
                      ) : (
                        <div className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center group-hover:scale-110 transition-all duration-300 shadow-inner ${
                          isDark
                            ? 'bg-blue-500/15 border-blue-500/30 text-blue-400 group-hover:border-blue-400'
                            : 'bg-blue-50 border-blue-200 text-blue-600 group-hover:border-blue-400'
                        }`}>
                          {part.id === 'cardio' ? <Activity className="w-7 h-7" /> : <Flame className="w-7 h-7" />}
                        </div>
                      )}
                    </div>

                    {/* Bold Uppercase Category Label with subtle divider line matching screenshot */}
                    <div className={`w-full py-3 sm:py-3.5 px-2 text-center shrink-0 border-t relative z-10 ${
                      isDark ? 'border-slate-800/80 bg-[#0D1527]/90' : 'border-slate-200 bg-slate-50/90'
                    }`}>
                      <span className={`text-sm sm:text-[15px] font-bold tracking-wider uppercase transition-colors block leading-tight truncate ${
                        isDark ? 'text-white group-hover:text-blue-400' : 'text-slate-900 group-hover:text-blue-600'
                      }`}>
                        {translateTerm(language, part.name)}
                      </span>
                    </div>
                  </motion.button>
                ))}
              </div>
            </motion.div>
          )}

          {/* ========================================================================= */}
          {/* 2. DRILLDOWN VIEW: SUB-PARTS & DETAILED EXERCISE CATALOGUE                 */}
          {/* ========================================================================= */}
          {viewMode === 'drilldown' && selectedCategory && (
            <motion.div
              key="drilldown-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onAnimationStart={scrollToTop}
              className="space-y-4 max-w-3xl mx-auto pb-3 sm:pb-4"
            >
              {/* Category Showcase Header Card */}
              <div className={`p-4 sm:p-8 rounded-3xl border flex items-center justify-between gap-3 sm:gap-4 overflow-hidden relative transition-colors ${
                isDark ? 'bg-[#0D1527] border-blue-900/40 shadow-xl' : 'bg-white border-slate-200 shadow-md'
              }`}>
                <div className="flex-1 min-w-0 z-10">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-[10px] sm:text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      isDark
                        ? 'text-blue-400 bg-blue-500/15 border-blue-500/30'
                        : 'text-blue-700 bg-blue-50 border-blue-200'
                    }`}>
                      {translateTerm(language, 'Targeted Group')}
                    </span>
                  </div>
                  <h3 className={`text-lg sm:text-2xl font-black tracking-wide truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {translateTerm(language, selectedCategory.name)}
                  </h3>
                  <p className={`text-xs sm:text-sm mt-1 line-clamp-2 max-w-md ${isDark ? 'text-blue-200/90' : 'text-slate-600'}`}>
                    {translateTerm(language, selectedCategory.description)}
                  </p>
                  <BodyPartDownloadButton
                    batchKey={`bodypart-${selectedCategory.id}`}
                    label={selectedCategory.name}
                    folderName={selectedCategory.name}
                    variant="header"
                    isDark={isDark}
                    videos={selectedCategoryVideos}
                  />
                </div>

                {/* 3D Anatomical Figure Showcase Image OR Yoga Vector Icon in Header */}
                {selectedCategory.image ? (
                  <div className={`w-28 h-28 sm:w-44 md:w-48 sm:h-44 md:h-48 shrink-0 relative flex items-center justify-center overflow-hidden p-1 sm:p-1.5 rounded-2xl border shadow-inner ${
                    isDark ? 'bg-[#0B1120]/60 border-blue-900/40' : 'bg-slate-100 border-slate-200'
                  }`}>
                    <img
                      src={selectedCategory.image}
                      alt={translateTerm(language, selectedCategory.name)}
                      className={`w-full h-full object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-transform duration-300 ${
                        selectedCategory.id === 'cardio'
                          ? 'scale-[1.35]'
                          : selectedCategory.id === 'kegel' || selectedCategory.id === 'forearms'
                          ? 'scale-[1.48]'
                          : selectedCategory.id === 'full-body'
                          ? 'scale-[1.60] -translate-y-1'
                          : selectedCategory.id === 'home-workout'
                          ? 'scale-[1.85]'
                          : 'scale-[1.40]'
                      }`}
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : selectedCategory.id === 'yoga' ? (
                  <div className="w-24 h-24 sm:w-40 sm:h-40 shrink-0 relative flex items-center justify-center">
                    <div className="w-20 h-20 sm:w-32 sm:h-32 rounded-3xl bg-gradient-to-b from-blue-500/20 to-blue-500/5 border border-blue-500/30 flex items-center justify-center text-blue-400 shadow-lg">
                      <YogaIcon className="w-12 h-12 sm:w-18 sm:h-18 text-blue-400" />
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Sub-Part Tabs Selector */}
              <div className="space-y-2">
                <div className={`flex items-center justify-between gap-2 text-xs font-bold ${isDark ? 'text-blue-200' : 'text-slate-700'}`}>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Layers className={`w-4 h-4 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                    <span className="truncate">{translateTerm(language, 'Target Specific Sub-Regions:')}</span>
                  </div>
                  {(subPartCanScroll.left || subPartCanScroll.right) && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => slideSubParts('left')}
                        disabled={!subPartCanScroll.left}
                        aria-label="Slide sub-regions left"
                        className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border transition-all ${
                          !subPartCanScroll.left
                            ? 'opacity-35 cursor-default'
                            : 'cursor-pointer active:scale-95'
                        } ${
                          isDark
                            ? 'bg-[#0D1527] border-blue-900/40 text-blue-200 hover:bg-[#16233E]'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => slideSubParts('right')}
                        disabled={!subPartCanScroll.right}
                        aria-label="Slide sub-regions right"
                        className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border transition-all ${
                          !subPartCanScroll.right
                            ? 'opacity-35 cursor-default'
                            : 'cursor-pointer active:scale-95'
                        } ${
                          isDark
                            ? 'bg-[#0D1527] border-blue-900/40 text-blue-200 hover:bg-[#16233E]'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative flex items-center gap-1.5">
                  <div
                    ref={subPartScrollRef}
                    onScroll={updateSubPartScrollButtons}
                    onMouseDown={(e) => {
                      if (!subPartScrollRef.current) return;
                      isDraggingSubPartsRef.current = true;
                      subPartDidDragRef.current = false;
                      subPartDragStartXRef.current = e.pageX;
                      subPartDragScrollLeftRef.current = subPartScrollRef.current.scrollLeft;
                    }}
                    className="flex-1 min-w-0 flex items-center overflow-x-auto gap-2 pb-1 custom-scrollbar touch-pan-x select-none cursor-grab active:cursor-grabbing"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        if (subPartDidDragRef.current) return;
                        setSelectedSubPart('All');
                        e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
                      }}
                      className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border cursor-pointer ${
                        selectedSubPart === 'All'
                          ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-500/30'
                          : isDark
                          ? 'bg-[#0D1527] text-blue-200 hover:text-white border-blue-900/40 hover:bg-[#16233E]'
                          : 'bg-white text-slate-700 hover:text-slate-900 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {translateTerm(language, 'All')} {translateTerm(language, selectedCategory.name)}
                    </button>

                    {[...selectedCategory.subParts].sort((a, b) => a.name.localeCompare(b.name)).map(sub => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={(e) => {
                          if (subPartDidDragRef.current) return;
                          setSelectedSubPart(sub.name);
                          e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
                        }}
                        className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border flex items-center gap-1.5 cursor-pointer ${
                          selectedSubPart === sub.name
                            ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-500/30'
                            : isDark
                            ? 'bg-[#0D1527] text-blue-200 hover:text-white border-blue-900/40 hover:bg-[#16233E]'
                            : 'bg-white text-slate-700 hover:text-slate-900 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span>{translateTerm(language, sub.name)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Search Bar for Exercises in this category */}
              <div className={`flex items-center px-3.5 py-2.5 rounded-2xl border focus-within:border-blue-500 transition-all ${
                isDark ? 'bg-[#0D1527] border-blue-900/40' : 'bg-white border-slate-200 shadow-sm'
              }`}>
                <Search className={`w-4 h-4 mr-2.5 shrink-0 ${isDark ? 'text-blue-300' : 'text-slate-400'}`} />
                <input
                  type="text"
                  placeholder={`${translateTerm(language, 'Search')} ${translateTerm(language, selectedCategory.name)} ${translateTerm(language, 'exercises & movements...')}`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`w-full bg-transparent outline-none text-xs sm:text-sm ${
                    isDark ? 'text-white placeholder:text-blue-300/50' : 'text-slate-900 placeholder:text-slate-400'
                  }`}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className={`p-1 ${isDark ? 'text-blue-300 hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}
                    title={translateTerm(language, 'Clear')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Category Exercises Actions & Count Bar */}
              <div className="flex items-center justify-between gap-2 pt-1 pb-0.5 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-semibold ${isDark ? 'text-blue-300/70' : 'text-slate-500'}`}>
                    {getFilteredExercises().length} {translateTerm(language, 'Exercises')}
                  </span>
                </div>
              </div>

              {/* Filtered Exercises List */}
              <div className="space-y-3 pt-1">
                {getFilteredExercises().length === 0 ? (
                  <div className={`p-8 rounded-3xl border text-center ${
                    isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-white border-slate-200 shadow-sm'
                  }`}>
                    <Dumbbell className="w-10 h-10 mx-auto mb-2 text-blue-400" />
                    <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{translateTerm(language, 'No exercises matching your filter')}</p>
                    <p className={`text-xs mt-1 ${isDark ? 'text-blue-300/70' : 'text-slate-500'}`}>{translateTerm(language, 'Try selecting "All" or clearing the search query.')}</p>
                  </div>
                ) : (
                  getFilteredExercises().map(exercise => (
                    <div
                      key={exercise.id}
                      className={`wt-exercise-card p-3.5 sm:p-6 rounded-3xl border transition-colors duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 shadow-lg ${
                        isDark
                          ? 'bg-[#0D1527] hover:bg-[#131E35] border-blue-900/40 shadow-black/30'
                          : 'bg-white hover:bg-slate-50/90 border-slate-200 shadow-slate-200/60'
                      }`}
                    >
                      {/* Left: Details */}
                      <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                        {/* Fixed-size icon box - enlarged with click to view guide */}
                        <button
                          type="button"
                          onClick={() => setInfoModalExercise(exercise)}
                          className={`w-36 h-36 sm:w-52 sm:h-52 md:w-64 md:h-64 rounded-2xl shrink-0 overflow-hidden isolate flex items-center justify-center cursor-pointer transition-all group relative ${
                            exercise.videoUrl
                              ? 'p-0 border-0 bg-transparent shadow-none ring-0 outline-none'
                              : isDark
                              ? 'border p-0.5 sm:p-1 bg-[#0B1120] border-blue-900/40 hover:border-blue-500/50'
                              : 'border p-0.5 sm:p-1 bg-slate-100 border-slate-200 hover:border-blue-400'
                          }`}
                          title={`${translateTerm(language, 'Click to view')} ${translateTerm(language, exercise.name)} ${translateTerm(language, 'guide')}`}
                        >
                          {exercise.videoUrl ? (
                            <ExerciseVideo
                              src={exercise.videoUrl}
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="w-full h-full object-cover object-center block"
                            />
                          ) : exercise.gifUrl?.endsWith('.gif') || exercise.image?.endsWith('.gif') ? (
                            <img
                              src={exercise.gifUrl || exercise.image}
                              alt={translateTerm(language, exercise.name)}
                              className="w-full h-full object-contain drop-shadow-md scale-[1.25] group-hover:scale-[1.32] transition-transform duration-200"
                              referrerPolicy="no-referrer"
                            />
                          ) : exercise.image ? (
                            <img
                              src={exercise.image}
                              alt={translateTerm(language, exercise.name)}
                              className="w-full h-full object-contain drop-shadow-md scale-[1.25] group-hover:scale-[1.32] transition-transform duration-200"
                              referrerPolicy="no-referrer"
                            />
                          ) : (exercise.category === 'Yoga' || exercise.mainBodyPart === 'Yoga') ? (
                            <YogaIcon className="w-16 h-16 sm:w-20 sm:h-20 text-blue-400" />
                          ) : (
                            <Activity className="w-14 h-14 sm:w-16 sm:h-16 text-blue-400" />
                          )}

                          {!exercise.videoUrl && exercise.gifUrl ? (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-blue-600/90 border border-blue-400/30 text-[9px] font-black text-white uppercase tracking-wider backdrop-blur-sm pointer-events-none shadow-sm">
                              GIF
                            </span>
                          ) : null}
                        </button>
                        <div className="flex-1 min-w-0">
                          {/* Upper Side: Targeted Muscle on left, 'How To' icon opposite on top-right */}
                          <div className="flex items-center justify-between gap-1.5 mb-1.5 w-full flex-wrap">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <span className={`text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-md border truncate max-w-full ${
                                isDark
                                  ? 'text-blue-300 bg-blue-500/15 border-blue-500/30'
                                  : 'text-blue-700 bg-blue-50 border-blue-200'
                              }`}>
                                {translateTerm(language, exercise.subPart || exercise.category)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                              {/* 'How To' Icon Button placed in upperside opposite to the targeted muscle */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInfoModalExercise(exercise);
                                }}
                                className={`inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-xl border transition-all cursor-pointer group shadow-sm shrink-0 ${
                                  isDark
                                    ? 'bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 hover:text-white border-blue-500/30'
                                    : 'bg-blue-50 hover:bg-blue-100 text-blue-700 hover:text-blue-800 border-blue-200'
                                }`}
                                title={`${translateTerm(language, 'How to perform')} ${translateTerm(language, exercise.name)} (${translateTerm(language, 'Step-by-Step Instructions')})`}
                                aria-label={translateTerm(language, 'How to perform exercise')}
                              >
                                <Info className={`w-3.5 h-3.5 group-hover:scale-110 transition-transform ${
                                  isDark ? 'text-blue-400 group-hover:text-blue-200' : 'text-blue-600'
                                }`} />
                                <span className={`text-[11px] font-bold ${
                                  isDark ? 'text-blue-300 group-hover:text-white' : 'text-blue-700'
                                }`}>{translateTerm(language, 'How To')}</span>
                              </button>
                            </div>
                          </div>

                          <h4 className={`text-base sm:text-lg md:text-xl font-bold leading-snug break-words mt-1 ${
                            isDark ? 'text-white' : 'text-slate-900'
                          }`}>
                            {translateTerm(language, exercise.name)}
                          </h4>

                          {/* Sets/Reps, PR Badge & Target Muscle Details */}
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span className={`text-[11px] sm:text-xs border px-2.5 py-0.5 rounded-md shrink-0 ${
                              isDark ? 'text-blue-200 bg-[#0B1120] border-blue-900/30' : 'text-slate-700 bg-slate-100 border-slate-200'
                            }`}>
                              {exercise.defaultSets} {translateTerm(language, 'sets')} × {exercise.defaultReps} {translateTerm(language, 'reps')}
                            </span>
                            {(() => {
                              const currentPR = getPRForExercise(exercise.id, exercise.name);
                              if (!currentPR) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenPRModal(exercise);
                                  }}
                                  className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold border px-2.5 py-0.5 rounded-md shrink-0 cursor-pointer transition-colors ${
                                    isDark
                                      ? 'bg-blue-500/15 text-blue-300 border-blue-500/35 hover:bg-blue-500/25'
                                      : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                  }`}
                                  title="Personal Record (Click to edit)"
                                >
                                  <Trophy className={`w-3 h-3 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                                  <span>
                                    PR: {currentPR.weight > 0 ? `${currentPR.weight} kg × ` : ''}{currentPR.reps} {translateTerm(language, 'reps')}
                                  </span>
                                </button>
                              );
                            })()}
                            {exercise.targetMuscles.length > 0 && (
                              <p className={`text-xs sm:text-sm font-medium leading-relaxed break-words ${
                                isDark ? 'text-blue-200/90' : 'text-slate-600'
                              }`}>
                                <span className={`font-semibold ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>{translateTerm(language, 'Target:')}</span> {exercise.targetMuscles.map(m => translateTerm(language, m)).join(', ')}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Quick Action Buttons */}
                      <div className="flex items-center justify-end gap-2 sm:gap-2.5 shrink-0 w-full sm:w-auto mt-1 sm:mt-0 flex-wrap">
                        {/* PR (Personal Record) Icon Button placed on the left side of Log */}
                        {(() => {
                          const currentPR = getPRForExercise(exercise.id, exercise.name);
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenPRModal(exercise);
                              }}
                              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl text-sm font-bold border transition-all cursor-pointer group shrink-0 ${
                                currentPR
                                  ? isDark
                                    ? 'bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 hover:text-white border-blue-500/40'
                                    : 'bg-blue-100 hover:bg-blue-200 text-blue-700 hover:text-blue-800 border-blue-300'
                                  : isDark
                                  ? 'bg-[#0B1120] hover:bg-blue-500/15 text-blue-300 hover:text-white border-blue-900/40'
                                  : 'bg-blue-50/80 hover:bg-blue-100 text-blue-700 border-blue-200'
                              }`}
                              title={
                                currentPR
                                  ? `PR: ${currentPR.weight} kg × ${currentPR.reps} reps (Click to edit)`
                                  : 'Add Personal Record (PR)'
                              }
                              aria-label={
                                currentPR
                                  ? `Edit PR (${currentPR.weight} kg × ${currentPR.reps} reps)`
                                  : 'Add PR'
                              }
                            >
                              <Trophy className={`w-4 h-4 group-hover:scale-110 transition-transform ${
                                isDark ? 'text-blue-400' : 'text-blue-600'
                              }`} />
                              <span>PR</span>
                            </button>
                          );
                        })()}

                        {isExerciseLogged(exercise) ? (
                          <button
                            type="button"
                            onClick={() => handleOpenLogModal(exercise)}
                            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isDark
                                ? 'bg-[#0B1120] hover:bg-[#16233E] text-blue-300 hover:text-white border-blue-900/40'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border-slate-200'
                            }`}
                            title={translateTerm(language, 'Edit')}
                          >
                            {translateTerm(language, 'Edit')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenLogModal(exercise)}
                            className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold border transition-all cursor-pointer ${
                              isDark
                                ? 'bg-[#0B1120] hover:bg-[#16233E] text-blue-200 hover:text-white border-blue-900/40'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border-slate-200'
                            }`}
                          >
                            {translateTerm(language, 'Log')}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isExerciseLogged(exercise)}
                          onClick={() => !isExerciseLogged(exercise) && handleConfirmLogExercise(exercise)}
                          className={`min-h-[40px] px-4 sm:px-5 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-1.5 sm:gap-2 shadow-md ${
                            isExerciseLogged(exercise)
                              ? 'bg-emerald-600 text-white shadow-emerald-600/30 cursor-default pointer-events-none'
                              : 'bg-blue-600 hover:bg-blue-500 active:scale-95 text-white shadow-blue-500/30 cursor-pointer'
                          }`}
                          title={isExerciseLogged(exercise) ? translateTerm(language, "Already logged in today's workout") : translateTerm(language, "Log to Today")}
                        >
                          {isExerciseLogged(exercise) ? (
                            <>
                              <Check className="w-4 h-4 stroke-[3]" />
                              <span>{translateTerm(language, 'Logged')}</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-4 h-4" />
                              <span>{translateTerm(language, 'Log to today')}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}

          {/* ========================================================================= */}
          {/* 3. TODAY'S LOGGED WORKOUT SESSION & TRACKER                               */}
          {/* ========================================================================= */}
          {viewMode === 'today-log' && (
            <motion.div
              key="today-log-view"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="space-y-4 max-w-3xl mx-auto pb-3 sm:pb-4"
            >
              {/* Header Summary Card with Theme Gradient & Progress */}
              <div className={`p-4 sm:p-5 rounded-3xl border shadow-xl transition-all ${
                isDark 
                  ? 'bg-gradient-to-br from-[#131D33] to-[#0D1527] border-blue-900/40 text-white' 
                  : 'bg-white border-slate-200 text-slate-900 shadow-sm'
              }`}>
                <div className="flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap">
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                        <Flame className="w-4 h-4 text-blue-400" />
                      </div>
                      <h3 className={`text-lg sm:text-xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {translateTerm(language, "Today's Logged Workout")}
                      </h3>
                    </div>
                    <p className={`text-xs mt-1 ${isDark ? 'text-blue-200/80' : 'text-slate-500'}`}>
                      {new Date().toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                    </p>
                  </div>

                  <button
                    onClick={() => setViewMode('grid')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-xs font-bold shadow-md shadow-blue-500/25 flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{translateTerm(language, 'Add')}</span>
                  </button>
                </div>

                {/* Progress Bar & Mini Stats */}
                <div className="mt-4 pt-3 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>{translateTerm(language, 'Completed')}</span>
                    <span className="text-blue-400 font-bold">
                      {todayExercisesCount > 0 ? Math.round((completedTodayCount / todayExercisesCount) * 100) : 0}% ({completedTodayCount}/{todayExercisesCount})
                    </span>
                  </div>
                  <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                    <div 
                      className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 rounded-full transition-all duration-500"
                      style={{ width: `${todayExercisesCount > 0 ? Math.round((completedTodayCount / todayExercisesCount) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Logged Exercises List */}
              {todayExerciseItems.length === 0 ? (
                <div className={`p-10 rounded-3xl border text-center space-y-3 transition-colors ${
                  isDark 
                    ? 'bg-[#131D33] border-blue-900/40 text-white' 
                    : 'bg-white border-slate-200 text-slate-800 shadow-sm'
                }`}>
                  <div className="w-14 h-14 mx-auto rounded-full bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                    <Dumbbell className="w-7 h-7" />
                  </div>
                  <h4 className="text-base font-bold">{translateTerm(language, 'No exercises logged today yet')}</h4>
                  <p className={`text-xs max-w-sm mx-auto leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {translateTerm(language, 'Explore exercises by body parts and log them here')}
                  </p>
                  <button
                    onClick={() => setViewMode('grid')}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md shadow-blue-500/30 inline-flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{translateTerm(language, 'Start Workout')}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {[...todayExerciseItems]
                    .sort((a, b) => a.exercise.name.localeCompare(b.exercise.name))
                    .map(({ workoutId, exercise }) => (
                    <div
                      key={`${workoutId}_${exercise.id}`}
                      className={`p-3 sm:p-4 rounded-2xl border transition-all flex items-center justify-between gap-2.5 sm:gap-3 ${
                        exercise.completed
                          ? isDark
                            ? 'bg-[#0E1524]/60 border-slate-800/80 opacity-60'
                            : 'bg-slate-100 border-slate-200 opacity-60'
                          : isDark
                          ? 'bg-[#131D33] border-slate-700/60 shadow-lg shadow-black/20 hover:border-blue-500/40'
                          : 'bg-white border-slate-200 shadow-sm hover:border-blue-300'
                      }`}
                    >
                      {/* Checkbox toggle */}
                      <button
                        type="button"
                        onClick={() => handleToggleExercise(workoutId, exercise.id)}
                        className={`w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                          exercise.completed
                            ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30 scale-105'
                            : isDark
                            ? 'border border-slate-600 bg-slate-800/80 hover:border-blue-400 text-transparent'
                            : 'border border-slate-300 bg-slate-100 hover:border-blue-500 text-transparent'
                        }`}
                        title={exercise.completed ? translateTerm(language, "Mark incomplete") : translateTerm(language, "Mark completed")}
                      >
                        {exercise.completed && (
                          <Check className="w-4 h-4 stroke-[3]" />
                        )}
                      </button>

                      {/* Exercise Thumbnail */}
                      <div className={`w-16 h-16 sm:w-24 sm:h-24 rounded-2xl border p-1.5 shrink-0 overflow-hidden flex items-center justify-center ${
                        isDark ? 'bg-[#0B1120] border-slate-800' : 'bg-slate-50 border-slate-200'
                      }`}>
                        {exercise.image ? (
                          <img
                            src={exercise.image}
                            alt={translateTerm(language, exercise.name)}
                            className="w-full h-full object-contain scale-110"
                            referrerPolicy="no-referrer"
                          />
                        ) : exercise.category === 'Yoga' ? (
                          <YogaIcon className="w-9 h-9 sm:w-10 sm:h-10 text-blue-400" />
                        ) : (
                          <Activity className="w-7 h-7 sm:w-8 sm:h-8 text-blue-400" />
                        )}
                      </div>

                      {/* Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                          <h4 className={`font-bold text-sm sm:text-base break-words ${
                            exercise.completed 
                              ? 'line-through text-slate-500' 
                              : isDark ? 'text-white' : 'text-slate-900'
                          }`}>
                            {translateTerm(language, exercise.name)}
                          </h4>
                          {exercise.category && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-400 border border-blue-500/30 uppercase">
                              {translateTerm(language, exercise.category)}
                            </span>
                          )}
                        </div>

                        {exercise.targetMuscles && exercise.targetMuscles.length > 0 && (
                          <p className="text-[11px] text-blue-300/80 font-medium break-words">
                            <span className="text-blue-400 font-semibold">{translateTerm(language, 'Target:')}</span> {exercise.targetMuscles.map(m => translateTerm(language, m)).join(', ')}
                          </p>
                        )}

                        <div className="flex items-center gap-1.5 mt-1 text-xs text-blue-400 flex-wrap">
                          <span className={`font-mono px-2 py-0.5 rounded-md border ${
                            isDark ? 'bg-blue-950/60 border-blue-900/40 text-blue-400' : 'bg-blue-50 border-blue-200 text-blue-700'
                          }`}>
                            {exercise.sets} {translateTerm(language, 'sets')} × {exercise.reps} {translateTerm(language, 'reps')}
                          </span>
                          {(exercise.weight ?? 0) > 0 && (
                            <span className={`font-mono px-2 py-0.5 rounded-md border ${
                              isDark ? 'bg-blue-950/60 border-blue-900/40 text-blue-400' : 'bg-blue-50 border-blue-200 text-blue-700'
                            }`}>
                              {exercise.weight} kg
                            </span>
                          )}
                          {(() => {
                            const currentPR = getPRForExercise(exercise.id, exercise.name);
                            if (!currentPR) return null;
                            return (
                              <button
                                type="button"
                                onClick={() => handleOpenPRModal(exercise)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold cursor-pointer ${
                                  isDark
                                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                                    : 'bg-amber-50 border-amber-300 text-amber-700'
                                }`}
                                title="Edit Personal Record (PR)"
                              >
                                <Trophy className="w-3 h-3 text-amber-400" />
                                <span>
                                  PR: {currentPR.weight > 0 ? `${currentPR.weight} kg × ` : ''}{currentPR.reps} {translateTerm(language, 'reps')}
                                </span>
                              </button>
                            );
                          })()}
                        </div>
                      </div>

                      {/* PR + Delete Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenPRModal(exercise)}
                          className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                            isDark
                              ? 'text-amber-400 hover:bg-amber-500/15'
                              : 'text-amber-600 hover:bg-amber-50'
                          }`}
                          title="Add / Edit PR"
                          aria-label="Add or edit Personal Record"
                        >
                          <Trophy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExercise(workoutId, exercise.id)}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                          title={translateTerm(language, 'Delete')}
                          aria-label={translateTerm(language, 'Delete')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Developed by RK at the end of exercise section, cleanly positioned without excess gap */}
        <div className="w-full flex items-center justify-center pt-3 pb-3 select-none pointer-events-none">
          <p className="text-xs text-slate-500 tracking-wide transition-colors">
            {t(language, 'app.developed_by') || 'Developed by RK'}
          </p>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. MODAL: LOG CUSTOM SETS / REPS / WEIGHT                                  */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {activeExerciseToLog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-md overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={`w-full max-w-md max-h-[90dvh] overflow-y-auto custom-scrollbar my-auto border rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 ${
                isDark
                  ? 'bg-[#0F182B] border-blue-500/30 text-white'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-blue-900/40' : 'border-slate-200'}`}>
                <div className="flex items-center gap-2">
                  <Flame className="w-5 h-5 text-blue-400" />
                  <h3 className="font-bold text-base sm:text-lg">{translateTerm(language, 'Log Exercise') || 'Log Exercise'}</h3>
                </div>
                <button
                  onClick={() => setActiveExerciseToLog(null)}
                  className={`p-1.5 rounded-full ${isDark ? 'hover:bg-blue-900/30 text-blue-300 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-900'}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Exercise Preview */}
              <div className={`flex items-center gap-3.5 p-3.5 rounded-2xl border ${
                isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-slate-50 border-slate-200'
              }`}>
                <div className={`w-20 h-14 sm:w-24 sm:h-16 rounded-2xl border p-1.5 shrink-0 overflow-hidden flex items-center justify-center ${
                  isDark ? 'bg-[#0B1120] border-blue-900/40' : 'bg-white border-slate-200'
                }`}>
                  {activeExerciseToLog.image ? (
                    <img
                      src={activeExerciseToLog.image}
                      alt={activeExerciseToLog.name}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : activeExerciseToLog.category === 'Yoga' ? (
                    <YogaIcon className="w-9 h-9 text-blue-400" />
                  ) : (
                    <Activity className="w-8 h-8 text-blue-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className={`text-[10px] font-bold uppercase border px-2 py-0.5 rounded ${
                    isDark ? 'text-blue-300 bg-blue-500/15 border-blue-500/30' : 'text-blue-700 bg-blue-50 border-blue-200'
                  }`}>
                    {translateTerm(language, activeExerciseToLog.category)}
                  </span>
                  <h4 className={`font-bold text-sm truncate mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {translateTerm(language, activeExerciseToLog.name)}
                  </h4>
                </div>
              </div>

              {/* Inputs */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-blue-200' : 'text-slate-600'}`}>{translateTerm(language, 'sets')}</label>
                  <input
                    type="number"
                    min="1"
                    value={logSets}
                    onChange={(e) => setLogSets(parseInt(e.target.value) || 1)}
                    className={`w-full p-2.5 rounded-xl border text-center font-bold focus:border-blue-500 outline-none ${
                      isDark ? 'bg-[#0B1120] border-blue-900/50 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-blue-200' : 'text-slate-600'}`}>{translateTerm(language, 'reps')}</label>
                  <input
                    type="number"
                    min="1"
                    value={logReps}
                    onChange={(e) => setLogReps(parseInt(e.target.value) || 1)}
                    className={`w-full p-2.5 rounded-xl border text-center font-bold focus:border-blue-500 outline-none ${
                      isDark ? 'bg-[#0B1120] border-blue-900/50 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-blue-200' : 'text-slate-600'}`}>{translateTerm(language, 'Weight (kg)')}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={logWeight}
                    onChange={(e) => setLogWeight(parseFloat(e.target.value) || 0)}
                    className={`w-full p-2.5 rounded-xl border text-center font-bold focus:border-blue-500 outline-none ${
                      isDark ? 'bg-[#0B1120] border-blue-900/50 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  onClick={() => setActiveExerciseToLog(null)}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-xs border cursor-pointer ${
                    isDark
                      ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-200 border-blue-900/40'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  {translateTerm(language, 'Cancel')}
                </button>
                <button
                  onClick={() => handleConfirmLogExercise(activeExerciseToLog, logSets, logReps, logWeight)}
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md shadow-blue-500/30 cursor-pointer"
                >
                  {translateTerm(language, 'Confirm')}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 4B. MODAL: PERSONAL RECORD (PR) — HIGHEST WEIGHT & REPS                   */}
        {/* ========================================================================= */}
        {prModalExercise && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-md overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={`w-full max-w-md max-h-[90dvh] overflow-y-auto custom-scrollbar my-auto border rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 ${
                isDark
                  ? 'bg-[#0F182B] border-amber-500/35 text-white'
                  : 'bg-white border-amber-200 text-slate-900'
              }`}
            >
              <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-blue-900/40' : 'border-slate-200'}`}>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/35 flex items-center justify-center shrink-0">
                    <Trophy className="w-4 h-4 text-amber-400" />
                  </div>
                  <h3 className="font-bold text-base sm:text-lg">Personal Record (PR)</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPrModalExercise(null);
                    setPrError(null);
                  }}
                  className={`p-1.5 rounded-full cursor-pointer ${isDark ? 'hover:bg-blue-900/30 text-blue-300 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-900'}`}
                  aria-label={translateTerm(language, 'Close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Exercise Preview */}
              <div className={`flex items-center gap-3.5 p-3.5 rounded-2xl border ${
                isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-slate-50 border-slate-200'
              }`}>
                <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl shrink-0 overflow-hidden isolate flex items-center justify-center ${
                  prModalExercise.videoUrl
                    ? 'p-0 border-0 bg-transparent'
                    : isDark
                    ? 'border p-1 bg-[#0B1120] border-blue-900/40'
                    : 'border p-1 bg-white border-slate-200'
                }`}>
                  {prModalExercise.videoUrl ? (
                    <ExerciseVideo
                      src={prModalExercise.videoUrl}
                      priority
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-full object-cover object-center block"
                    />
                  ) : prModalExercise.gifUrl || prModalExercise.image ? (
                    <img
                      src={prModalExercise.gifUrl || prModalExercise.image}
                      alt={translateTerm(language, prModalExercise.name)}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : prModalExercise.category === 'Yoga' ? (
                    <YogaIcon className="w-8 h-8 text-blue-400" />
                  ) : (
                    <Activity className="w-7 h-7 text-blue-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className={`text-[10px] font-bold uppercase border px-2 py-0.5 rounded ${
                    isDark ? 'text-blue-300 bg-blue-500/15 border-blue-500/30' : 'text-blue-700 bg-blue-50 border-blue-200'
                  }`}>
                    {translateTerm(language, prModalExercise.category)}
                  </span>
                  <h4 className={`font-bold text-sm truncate mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {translateTerm(language, prModalExercise.name)}
                  </h4>
                </div>
              </div>

              {/* Current PR Summary */}
              {(() => {
                const existingPR = getPRForExercise(prModalExercise.id, prModalExercise.name);
                if (!existingPR) return null;
                return (
                  <div className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs ${
                    isDark
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}>
                    <div className="flex items-center gap-2 font-semibold">
                      <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        Current PR: <strong className="font-extrabold">{existingPR.weight} kg × {existingPR.reps} {translateTerm(language, 'reps')}</strong>
                      </span>
                    </div>
                    {existingPR.updatedAt && (
                      <span className="text-[10px] opacity-75 shrink-0">{existingPR.updatedAt}</span>
                    )}
                  </div>
                );
              })()}

              {/* Highest Weight & Reps Inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-blue-200' : 'text-slate-700'}`}>
                    Highest Weight (kg)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.5"
                    placeholder="0"
                    value={prWeightInput}
                    onChange={(e) => {
                      setPrWeightInput(e.target.value);
                      if (prError) setPrError(null);
                    }}
                    className={`w-full p-3 rounded-xl border text-center text-base font-bold focus:border-amber-500 outline-none ${
                      isDark ? 'bg-[#0B1120] border-blue-900/50 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-blue-200' : 'text-slate-700'}`}>
                    How Many Reps
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    placeholder="1"
                    value={prRepsInput}
                    onChange={(e) => {
                      setPrRepsInput(e.target.value);
                      if (prError) setPrError(null);
                    }}
                    className={`w-full p-3 rounded-xl border text-center text-base font-bold focus:border-amber-500 outline-none ${
                      isDark ? 'bg-[#0B1120] border-blue-900/50 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {prError && (
                <p className="text-xs font-semibold text-red-400 text-center">{prError}</p>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2 pt-1">
                {getPRForExercise(prModalExercise.id, prModalExercise.name) && (
                  <button
                    type="button"
                    onClick={handleClearPR}
                    className={`px-3.5 py-2.5 rounded-xl font-bold text-xs border cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-red-500/10 hover:bg-red-500/20 text-red-300 border-red-500/30'
                        : 'bg-red-50 hover:bg-red-100 text-red-600 border-red-200'
                    }`}
                    title="Clear PR"
                  >
                    {translateTerm(language, 'Clear')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPrModalExercise(null);
                    setPrError(null);
                  }}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-xs border cursor-pointer ${
                    isDark
                      ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-200 border-blue-900/40'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  {translateTerm(language, 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSavePR}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow-md shadow-amber-500/25 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>{translateTerm(language, 'Save')} PR</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 4. HOW-TO EXERCISE INSTRUCTIONS & ANIMATED GIF MODAL                      */}
        {/* ========================================================================= */}
        {infoModalExercise && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-md overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className={`w-full max-w-lg border rounded-3xl p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto custom-scrollbar my-auto ${
                isDark
                  ? 'bg-[#0F182B] border-blue-500/30 text-white'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              {/* Header */}
              <div className={`flex items-start justify-between border-b pb-3 gap-3 ${isDark ? 'border-blue-900/40' : 'border-slate-200'}`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className={`text-[10px] sm:text-xs font-bold uppercase tracking-wider border px-2.5 py-0.5 rounded-full ${
                      isDark ? 'text-blue-300 bg-blue-500/15 border-blue-500/30' : 'text-blue-700 bg-blue-50 border-blue-200'
                    }`}>
                      {translateTerm(language, infoModalExercise.subPart || infoModalExercise.category)}
                    </span>
                    <span className={`text-[10px] sm:text-xs font-bold border px-2 py-0.5 rounded-md ${
                      isDark ? 'text-blue-200 bg-[#0B1120] border-blue-900/40' : 'text-slate-700 bg-slate-100 border-slate-200'
                    }`}>
                      {infoModalExercise.defaultSets} {translateTerm(language, 'sets')} × {infoModalExercise.defaultReps} {translateTerm(language, 'reps')}
                    </span>
                  </div>
                  <h3 className={`font-extrabold text-lg sm:text-xl leading-snug break-words ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {translateTerm(language, infoModalExercise.name)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInfoModalExercise(null)}
                  className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full shrink-0 transition-colors cursor-pointer ${
                    isDark ? 'hover:bg-blue-900/30 text-blue-300 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-900'
                  }`}
                  title={translateTerm(language, 'Close guide')}
                  aria-label={translateTerm(language, 'Close guide')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Animated Demonstration Media (GIF / Image) */}
              <div className={`rounded-2xl border p-2 overflow-hidden flex flex-col items-center justify-center relative ${
                isDark ? 'bg-[#0B1120] border-blue-900/40' : 'bg-slate-100 border-slate-200'
              }`}>
                <div className={`w-full max-w-[380px] aspect-square mx-auto relative flex items-center justify-center overflow-hidden rounded-2xl ${
                  infoModalExercise.videoUrl
                    ? 'p-0 bg-transparent'
                    : isDark
                    ? 'p-2 bg-[#070C16]'
                    : 'p-2 bg-white'
                }`}>
                  {infoModalExercise.videoUrl ? (
                    <ExerciseVideo
                      src={infoModalExercise.videoUrl}
                      priority
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-full object-cover object-center block"
                    />
                  ) : infoModalExercise.gifUrl || infoModalExercise.image ? (
                    <img
                      src={infoModalExercise.gifUrl || infoModalExercise.image}
                      alt={`${translateTerm(language, infoModalExercise.name)} demonstration animation`}
                      className="w-full h-full object-contain drop-shadow-lg"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Activity className="w-16 h-16 text-blue-400" />
                  )}
                </div>
                <div className={`w-full pt-2 px-1 flex items-center justify-between text-[11px] ${isDark ? 'text-blue-300' : 'text-slate-600'}`}>
                  <span className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                    <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
                    {infoModalExercise.videoUrl ? `${translateTerm(language, 'Live Form Demonstration')} (HD Video)` : translateTerm(language, 'Live Form Demonstration')}
                  </span>
                  <span className={isDark ? 'text-blue-300/70' : 'text-slate-500'}>{translateTerm(language, 'Continuous Loop')}</span>
                </div>
                {infoModalExercise.videoUrl && (
                  <div className="w-full pt-2.5 px-1">
                    <VideoDownloadButton
                      videoUrl={infoModalExercise.videoUrl}
                      exerciseName={infoModalExercise.name}
                      folderName={infoModalExercise.mainBodyPart || infoModalExercise.category}
                      variant="full"
                      isDark={isDark}
                    />
                  </div>
                )}
              </div>

              {/* Muscles Targeted */}
              <div className={`p-3 rounded-xl border space-y-1 ${
                isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-slate-50 border-slate-200'
              }`}>
                <div className="text-xs">
                  <span className={`font-bold ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>{translateTerm(language, 'Primary Target')}: </span>
                  <span className={`font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}>{infoModalExercise.targetMuscles.map(m => translateTerm(language, m)).join(', ')}</span>
                </div>
                {infoModalExercise.secondaryMuscles && infoModalExercise.secondaryMuscles.length > 0 && (
                  <div className="text-xs">
                    <span className={`font-semibold ${isDark ? 'text-blue-300/70' : 'text-slate-500'}`}>{translateTerm(language, 'Secondary')}: </span>
                    <span className={isDark ? 'text-blue-200/80' : 'text-slate-700'}>{infoModalExercise.secondaryMuscles.map(m => translateTerm(language, m)).join(', ')}</span>
                  </div>
                )}
              </div>

              {/* Point-by-Point Instructions */}
              <div className="space-y-2.5">
                <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${isDark ? 'text-blue-300' : 'text-slate-700'}`}>
                  <CheckCircle2 className={`w-4 h-4 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                  <span>{translateTerm(language, 'Step-by-Step Instructions')}:</span>
                </div>
                <div className="space-y-2">
                  {getExerciseInstructions(infoModalExercise, language).steps.map((step, idx) => (
                    <div
                      key={idx}
                      className={`flex items-start gap-3 p-2.5 rounded-xl border text-xs sm:text-sm ${
                        isDark ? 'bg-[#131D33]/70 border-blue-900/30 text-blue-100' : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className={`w-5 h-5 rounded-full border font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 ${
                        isDark ? 'bg-blue-500/20 text-blue-400 border-blue-500/40' : 'bg-blue-50 text-blue-600 border-blue-200'
                      }`}>
                        {idx + 1}
                      </span>
                      <p className="flex-1 leading-relaxed">{step}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pro Tips Box */}
              {getExerciseInstructions(infoModalExercise, language).tips.length > 0 && (
                <div className={`p-3 rounded-xl border space-y-1.5 ${
                  isDark ? 'bg-blue-950/40 border-blue-500/20' : 'bg-blue-50/70 border-blue-200'
                }`}>
                  <div className={`flex items-center gap-1.5 text-xs font-bold ${isDark ? 'text-blue-300' : 'text-blue-800'}`}>
                    <Lightbulb className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                    <span>{translateTerm(language, 'Pro Form Tips')}:</span>
                  </div>
                  <ul className={`text-xs space-y-1 pl-4 list-disc marker:text-blue-400 ${isDark ? 'text-blue-200/90' : 'text-slate-700'}`}>
                    {getExerciseInstructions(infoModalExercise, language).tips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Actions */}
              <div className={`flex flex-wrap sm:flex-nowrap gap-2 pt-2.5 border-t ${isDark ? 'border-blue-900/40' : 'border-slate-200'}`}>
                <button
                  type="button"
                  onClick={() => setInfoModalExercise(null)}
                  className={`flex-1 min-w-[90px] min-h-[42px] py-2.5 px-3 rounded-xl font-bold text-xs border cursor-pointer ${
                    isDark
                      ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-200 border-blue-900/40'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  {translateTerm(language, 'Close')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ex = infoModalExercise;
                    setInfoModalExercise(null);
                    handleOpenLogModal(ex);
                  }}
                  className={`flex-1 min-w-[110px] min-h-[42px] py-2.5 px-3 rounded-xl font-bold text-xs border cursor-pointer ${
                    isDark
                      ? 'bg-[#0B1120] hover:bg-[#16233E] text-blue-300 hover:text-white border-blue-900/40'
                      : 'bg-white hover:bg-slate-100 text-blue-700 border-slate-200'
                  }`}
                >
                  {translateTerm(language, 'Log Exercise')}
                </button>
                <button
                  type="button"
                  disabled={infoModalExercise ? isExerciseLogged(infoModalExercise) : false}
                  onClick={() => {
                    const ex = infoModalExercise;
                    if (ex && !isExerciseLogged(ex)) {
                      handleConfirmLogExercise(ex);
                    }
                    setInfoModalExercise(null);
                  }}
                  className={`w-full sm:w-auto sm:flex-1 min-h-[42px] py-2.5 px-3 rounded-xl font-bold text-xs shadow-md transition-all ${
                    infoModalExercise && isExerciseLogged(infoModalExercise)
                      ? 'bg-emerald-600 text-white shadow-emerald-600/30 cursor-default pointer-events-none'
                      : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/30 cursor-pointer'
                  }`}
                >
                  {infoModalExercise && isExerciseLogged(infoModalExercise) ? (
                    <span className="flex items-center justify-center gap-1.5">
                      <Check className="w-3.5 h-3.5 stroke-[3]" /> {translateTerm(language, 'Logged')}
                    </span>
                  ) : (
                    translateTerm(language, '+ Log to today')
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Body Part Sizes & Measurements Modal */}
      <BodyMeasurementsModal
        isOpen={showMeasurementModal}
        onClose={() => setShowMeasurementModal(false)}
        language={language}
        isDark={isDark}
        initialHighlightPart={measurementHighlightPart}
        entries={bodyMeasurements}
        onSaveEntry={onSaveBodyMeasurement}
        onRefreshEntries={onRefreshBodyMeasurements}
        profileWeight={profileWeight}
        profileWeightUnit={profileWeightUnit}
        profileHeight={profileHeight}
        profileHeightUnit={profileHeightUnit}
        onSyncProfileMetrics={onSyncProfileMetrics}
      />
    </div>
  );
}
