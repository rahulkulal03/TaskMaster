import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { EXERCISE_DB, CATEGORIES, MAIN_BODY_PARTS, Exercise } from '../data/exercises';
import { Search, X, Dumbbell, Target, Eye, Sparkles, Layers, HardDrive } from 'lucide-react';
import { YogaIcon } from './icons/YogaIcon';
import { ExerciseVideo } from './ExerciseVideo';
import { VideoDownloadButton } from './VideoDownloadButton';
import {
  formatBytes,
  getOfflineVideoStats,
  subscribeVideoCacheChanges,
} from '../utils/exerciseVideoCache';

interface ExerciseLibraryProps {
  onSelect: (exercise: Exercise) => void;
  onClose: () => void;
  isDark: boolean;
  initialCategory?: string;
  initialSubPart?: string;
}

export function ExerciseLibrary({ onSelect, onClose, isDark, initialCategory = 'All', initialSubPart }: ExerciseLibraryProps) {
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [activeSubPart, setActiveSubPart] = useState<string | null>(initialSubPart || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewExercise, setPreviewExercise] = useState<Exercise | null>(null);
  const [offlineStats, setOfflineStats] = useState(() => getOfflineVideoStats());

  useEffect(() => {
    if (initialCategory) setActiveCategory(initialCategory);
    if (initialSubPart) setActiveSubPart(initialSubPart);
  }, [initialCategory, initialSubPart]);

  useEffect(() => {
    return subscribeVideoCacheChanges(() => {
      setOfflineStats(getOfflineVideoStats());
    });
  }, []);

  const currentMainPart = MAIN_BODY_PARTS.find(p => p.name.toLowerCase() === activeCategory.toLowerCase());

  const filteredExercises = EXERCISE_DB.filter(ex => {
    const activeCatLower = activeCategory.toLowerCase();
    const activeSubLower = activeSubPart ? activeSubPart.toLowerCase() : null;
    const matchesTarget = (cat: string, sub: string) => {
      const catLower = cat.toLowerCase();
      const matchCat = activeCategory === 'All' ||
        catLower === activeCatLower ||
        (activeCatLower.includes('full body') && catLower.includes('full body')) ||
        (activeCatLower.includes('home workout') && catLower.includes('home workout')) ||
        (activeCatLower.includes('shoulder') && catLower.includes('shoulder'));
      const matchSub = !activeSubLower || activeSubLower === 'all' || sub.toLowerCase() === activeSubLower;
      return matchCat && matchSub;
    };
    const matchesCategoryAndSub =
      matchesTarget(ex.category, ex.subPart) ||
      matchesTarget(ex.mainBodyPart, ex.subPart) ||
      (ex.additionalCategories?.some(t => matchesTarget(t.category, t.subPart)) ?? false);
    const matchesSearch = ex.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ex.subPart.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ex.targetMuscles.some(m => m.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCategoryAndSub && matchesSearch;
  });

  return (
    <div className="flex flex-col space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h3 className={`text-lg sm:text-xl font-bold flex items-center gap-2 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
            <Target className="w-5 h-5 text-blue-500" />
            Exercise Library
          </h3>
          <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
            3D Anatomical movements with highlighted target muscles
          </p>
        </div>
        <button 
          onClick={onClose} 
          className={`p-2 rounded-full transition-colors ${isDark ? 'hover:bg-neutral-800 text-neutral-400 hover:text-white' : 'hover:bg-neutral-100 text-neutral-500 hover:text-black'}`}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Offline Downloaded Videos Status Bar */}
      {offlineStats.count > 0 && (
        <div className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium ${
          isDark
            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          <HardDrive className="w-4 h-4 shrink-0 text-emerald-500" />
          <span className="truncate">
            {offlineStats.count} {offlineStats.count === 1 ? 'video' : 'videos'} saved offline in app ({formatBytes(offlineStats.totalBytes)})
          </span>
        </div>
      )}

      {/* Search Bar */}
      <div className={`flex items-center px-3.5 py-2.5 rounded-xl border shrink-0 transition-all ${isDark ? 'bg-[#0B1120] border-neutral-700/80 focus-within:border-blue-500' : 'bg-white border-neutral-300 focus-within:border-blue-500'}`}>
        <Search className={`w-4 h-4 mr-2.5 shrink-0 ${isDark ? 'text-neutral-500' : 'text-neutral-400'}`} />
        <input 
          type="text" 
          placeholder="Search exercise, muscle (e.g. Upper Chest, Lats, Quads)..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className={`w-full bg-transparent outline-none text-sm placeholder:text-neutral-500 ${isDark ? 'text-white' : 'text-neutral-900'}`}
        />
        {searchQuery && (
          <button onClick={() => setSearchQuery('')} className="p-1 text-neutral-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Body Part Categories */}
      <div className="flex overflow-x-auto gap-2 pb-1 custom-scrollbar shrink-0">
        {CATEGORIES.map(category => (
          <button
            key={category}
            onClick={() => {
              setActiveCategory(category);
              setActiveSubPart(null);
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
              activeCategory === category 
                ? 'bg-blue-500 text-white shadow-md shadow-blue-500/20' 
                : (isDark ? 'bg-neutral-800/80 text-neutral-300 hover:bg-neutral-700 hover:text-white border border-neutral-700/40' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 border border-neutral-200')
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Sub-Part Selector (if specific main part selected) */}
      {currentMainPart && currentMainPart.subParts.length > 0 && (
        <div className={`p-2.5 rounded-2xl border flex items-center gap-2 overflow-x-auto custom-scrollbar shrink-0 ${isDark ? 'bg-[#0E1626] border-neutral-800' : 'bg-neutral-50 border-neutral-200'}`}>
          <div className="flex items-center gap-1 text-[11px] font-bold text-blue-400 shrink-0 px-1">
            <Layers className="w-3.5 h-3.5" />
            <span>Target:</span>
          </div>
          <button
            onClick={() => setActiveSubPart(null)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              !activeSubPart 
                ? 'bg-cyan-500 text-black font-bold' 
                : (isDark ? 'text-neutral-300 hover:bg-neutral-800' : 'text-neutral-700 hover:bg-neutral-200')
            }`}
          >
            All {currentMainPart.name}
          </button>
          {currentMainPart.subParts.map(sub => (
            <button
              key={sub.id}
              onClick={() => setActiveSubPart(sub.name)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                activeSubPart === sub.name 
                  ? 'bg-cyan-500 text-black font-bold shadow-sm' 
                  : (isDark ? 'text-neutral-300 hover:bg-neutral-800 border border-neutral-700/40' : 'text-neutral-700 hover:bg-neutral-200 border border-neutral-200')
              }`}
            >
              {sub.name}
            </button>
          ))}
        </div>
      )}

      {/* Grid of Exercises */}
      <div className="pr-1 pb-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {filteredExercises.map((ex, index) => (
            <motion.div
              key={ex.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(index * 0.03, 0.3) }}
              className={`group flex flex-col rounded-2xl overflow-hidden border transition-all duration-300 ${
                isDark 
                  ? 'bg-[#151D30] border-neutral-800 hover:border-blue-500/60 hover:shadow-[0_4px_20px_rgba(59,130,246,0.15)]' 
                  : 'bg-white border-neutral-200 hover:border-blue-400 hover:shadow-lg'
              }`}
            >
              {/* Video / Image Container with Highlighted Muscle Overlay OR Vector Icon */}
              <div className={`w-full aspect-square overflow-hidden relative shrink-0 flex items-center justify-center ${
                ex.videoUrl ? 'bg-transparent p-0' : 'bg-black p-2'
              }`}>
                {ex.videoUrl ? (
                  <ExerciseVideo
                    src={ex.videoUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover object-center block"
                  />
                ) : ex.image ? (
                  <img 
                    src={ex.image} 
                    alt={ex.name} 
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (ex.category === 'Yoga' || ex.mainBodyPart === 'Yoga') ? (
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-400 group-hover:scale-110 transition-transform">
                    <YogaIcon className="w-12 h-12 sm:w-14 sm:h-14" />
                  </div>
                ) : null}
                
                {/* Category & SubPart Badge overlay */}
                <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 max-w-[80%]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300 bg-black/80 backdrop-blur-md px-2 py-0.5 rounded-md border border-blue-500/30 shadow-sm">
                    {ex.mainBodyPart || ex.category}
                  </span>
                  {ex.subPart && (
                    <span className="text-[10px] font-bold tracking-wider text-blue-300 bg-black/80 backdrop-blur-md px-2 py-0.5 rounded-md border border-blue-500/30 shadow-sm">
                      {ex.subPart}
                    </span>
                  )}
                  {ex.videoUrl && (
                    <span className="text-[10px] font-bold tracking-wider text-emerald-300 bg-emerald-950/80 backdrop-blur-md px-2 py-0.5 rounded-md border border-emerald-500/40 shadow-sm">
                      VIDEO
                    </span>
                  )}
                </div>

                {/* Preview & Download Controls */}
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                  {ex.videoUrl && (
                    <VideoDownloadButton
                      videoUrl={ex.videoUrl}
                      exerciseName={ex.name}
                      folderName={ex.mainBodyPart || ex.category}
                      variant="compact"
                      isDark={isDark}
                    />
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewExercise(ex);
                    }}
                    className="p-1.5 rounded-full bg-black/60 backdrop-blur-md text-white/80 hover:text-white hover:bg-black/90 transition-all opacity-80 hover:opacity-100"
                    title="View full anatomy details"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>

                {/* Bottom Highlight Indicator */}
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black via-black/70 to-transparent p-2.5 pt-6 flex flex-col">
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-blue-300">
                    <Sparkles className="w-3 h-3 text-blue-400 shrink-0" />
                    <span className="truncate">Target: {ex.targetMuscles.join(', ')}</span>
                  </div>
                </div>
              </div>

              {/* Info & Select Button */}
              <div className="p-3.5 flex flex-col flex-1 justify-between">
                <div>
                  <h4 className={`font-bold text-sm sm:text-base leading-snug mb-1 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
                    {ex.name}
                  </h4>
                  
                  {ex.secondaryMuscles && ex.secondaryMuscles.length > 0 && (
                    <p className={`text-[11px] truncate mb-2 ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
                      <span className="font-medium text-neutral-400">Secondary:</span> {ex.secondaryMuscles.join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between mt-3 pt-2 border-t border-neutral-700/30">
                  <span className={`text-xs font-medium ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
                    {ex.defaultSets} sets × {ex.defaultReps} reps
                  </span>
                  
                  <button
                    onClick={() => onSelect(ex)}
                    className="px-3.5 py-1.5 rounded-xl bg-blue-500 hover:bg-blue-600 active:scale-95 text-white text-xs font-bold transition-all shadow-sm shadow-blue-500/30"
                  >
                    Select
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
        
        {filteredExercises.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center opacity-60">
            <Dumbbell className={`w-12 h-12 mb-4 ${isDark ? 'text-white' : 'text-neutral-900'}`} />
            <p className={`text-base font-semibold ${isDark ? 'text-white' : 'text-neutral-900'}`}>No exercises found</p>
            <p className={`text-xs mt-1 ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
              Try selecting another sub-part or search term
            </p>
          </div>
        )}
      </div>

      {/* Exercise Detail Modal with High Resolution Highlight */}
      <AnimatePresence>
        {previewExercise && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              className={`w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl border ${
                isDark ? 'bg-[#151D30] border-neutral-700 text-white' : 'bg-white border-neutral-200 text-neutral-900'
              }`}
            >
              {/* Header */}
              <div className="p-4 flex items-center justify-between border-b border-neutral-700/40">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-400 bg-blue-500/20 px-2 py-0.5 rounded-md">
                    {previewExercise.mainBodyPart || previewExercise.category}
                  </span>
                  {previewExercise.subPart && (
                    <span className="text-xs font-bold text-blue-300 bg-blue-500/20 px-2 py-0.5 rounded-md">
                      {previewExercise.subPart}
                    </span>
                  )}
                  <h3 className="font-bold text-base sm:text-lg truncate max-w-[200px]">{previewExercise.name}</h3>
                </div>
                <button
                  onClick={() => setPreviewExercise(null)}
                  className={`p-1.5 rounded-full ${isDark ? 'hover:bg-neutral-800 text-neutral-400' : 'hover:bg-neutral-100 text-neutral-500'}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Large Anatomy Image OR Yoga Vector Icon */}
              <div className={`w-full aspect-square relative overflow-hidden flex items-center justify-center ${
                previewExercise.videoUrl ? 'bg-transparent p-0' : 'bg-black p-4'
              }`}>
                {previewExercise.videoUrl ? (
                  <ExerciseVideo
                    src={previewExercise.videoUrl}
                    priority
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover object-center block"
                  />
                ) : previewExercise.image ? (
                  <img
                    src={previewExercise.image}
                    alt={previewExercise.name}
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : previewExercise.category.toLowerCase() === 'yoga' || previewExercise.mainBodyPart.toLowerCase() === 'yoga' ? (
                  <div className="w-40 h-40 rounded-3xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
                    <YogaIcon className="w-24 h-24" />
                  </div>
                ) : null}
                <div className="absolute bottom-3 left-3 right-3 bg-black/85 backdrop-blur-md rounded-xl p-3 border border-blue-500/30">
                  <div className="text-xs font-bold text-blue-400 uppercase tracking-wider mb-0.5 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Targeted Muscle Highlight
                  </div>
                  <div className="text-sm font-semibold text-white">
                    {previewExercise.targetMuscles.join(', ')}
                  </div>
                </div>
              </div>

              {/* Download & Action */}
              <div className="p-4 flex flex-col gap-3">
                {previewExercise.videoUrl && (
                  <VideoDownloadButton
                    videoUrl={previewExercise.videoUrl}
                    exerciseName={previewExercise.name}
                    folderName={previewExercise.mainBodyPart || previewExercise.category}
                    variant="full"
                    isDark={isDark}
                  />
                )}
                <div className="flex items-center justify-between gap-3">
                  {previewExercise.secondaryMuscles && previewExercise.secondaryMuscles.length > 0 && (
                    <div className="text-xs">
                      <span className="text-neutral-400">Secondary: </span>
                      <span className="font-medium">{previewExercise.secondaryMuscles.join(', ')}</span>
                    </div>
                  )}
                  <button
                    onClick={() => {
                      const ex = previewExercise;
                      setPreviewExercise(null);
                      onSelect(ex);
                    }}
                    className="ml-auto px-5 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold shadow-lg shadow-blue-500/30 transition-all shrink-0"
                  >
                    Select Exercise
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
