const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// Add exerciseCategory state
content = content.replace(
  "const [exerciseName, setExerciseName] = useState('');",
  "const [exerciseName, setExerciseName] = useState('');\n  const [exerciseCategory, setExerciseCategory] = useState('');"
);

// Add it to handleSelectExercise
content = content.replace(
  'setExerciseName(exercise.name);',
  'setExerciseName(exercise.name);\n    setExerciseCategory(exercise.category);'
);

// Add it to newExercise object
content = content.replace(
  'name: exerciseName,',
  'name: exerciseName,\n      category: exerciseCategory,'
);

// Reset it in handleAddExercise
content = content.replace(
  "setExerciseName('');",
  "setExerciseName('');\n    setExerciseCategory('');"
);

// Modify the rendering of an exercise inside the list to show the category
const oldRenderName = `<h4 className={\`font-medium truncate \${exercise.completed ? (isDark ? 'text-neutral-500 line-through' : 'text-neutral-400 line-through') : (isDark ? 'text-white' : 'text-neutral-900')}\`}>
                                {exercise.name}
                              </h4>`;
const newRenderName = `<div className="flex items-center gap-2 mb-0.5">
                                <h4 className={\`font-medium truncate \${exercise.completed ? (isDark ? 'text-neutral-500 line-through' : 'text-neutral-400 line-through') : (isDark ? 'text-white' : 'text-neutral-900')}\`}>
                                  {exercise.name}
                                </h4>
                                {exercise.category && (
                                  <span className={\`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider \${exercise.completed ? (isDark ? 'bg-neutral-800 text-neutral-600' : 'bg-neutral-200 text-neutral-500') : (isDark ? 'bg-blue-500/20 text-blue-400' : 'bg-blue-100 text-blue-600')}\`}>
                                    {exercise.category}
                                  </span>
                                )}
                              </div>`;
content = content.replace(oldRenderName, newRenderName);

// Add initialLibraryCategory state
content = content.replace(
  'const [showLibrary, setShowLibrary] = useState(false);',
  "const [showLibrary, setShowLibrary] = useState(false);\n  const [initialLibraryCategory, setInitialLibraryCategory] = useState('All');"
);

// Update ExerciseLibrary instantiation
content = content.replace(
  '<ExerciseLibrary onSelect={handleSelectExercise} onClose={() => setShowLibrary(false)} isDark={isDark} />',
  '<ExerciseLibrary onSelect={handleSelectExercise} onClose={() => setShowLibrary(false)} isDark={isDark} initialCategory={initialLibraryCategory} />'
);

// Update handleCreateWorkout to open library with 'All'
content = content.replace(
  'setShowLibrary(true);',
  "setInitialLibraryCategory('All');\n    setShowLibrary(true);"
);

// Add the 'Browse by Body Part' grid before workouts
const workoutsListCheck = '{workouts.length === 0 ? (';
const categoriesGrid = `
            <div className="mb-8">
              <h3 className={\`text-sm font-bold uppercase tracking-wider mb-3 \${isDark ? 'text-neutral-400' : 'text-neutral-500'}\`}>Browse by Body Part</h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Glutes', 'Calves', 'Cardio'].map(cat => (
                  <button
                    key={cat}
                    onClick={() => {
                      setInitialLibraryCategory(cat);
                      setShowLibrary(true);
                      if (!todayWorkout) {
                        const newWorkout: Workout = { id: Date.now().toString(), date: today, exercises: [] };
                        setWorkouts([...workouts, newWorkout]);
                      }
                    }}
                    className={\`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold text-center transition-colors \${isDark ? 'bg-[#0B1120] text-neutral-300 hover:bg-blue-500/20 hover:text-blue-400 border border-neutral-800' : 'bg-white text-neutral-700 hover:bg-blue-50 hover:text-blue-600 border border-neutral-200'}\`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            `;
content = content.replace(workoutsListCheck, categoriesGrid + workoutsListCheck);

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
