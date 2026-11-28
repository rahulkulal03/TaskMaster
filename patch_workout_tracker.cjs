const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// Add showLibrary state
content = content.replace(
  'const [showAddForm, setShowAddForm] = useState(false);',
  'const [showAddForm, setShowAddForm] = useState(false);\n  const [showLibrary, setShowLibrary] = useState(false);'
);

// Modify handleCreateWorkout to open library
content = content.replace(
  'setShowAddForm(true);',
  'setShowLibrary(true);'
);

// Add handleSelectExercise
const handleSelectExercise = `
  const handleSelectExercise = (exercise: Exercise) => {
    setExerciseName(exercise.name);
    setSets(exercise.defaultSets);
    setReps(exercise.defaultReps);
    setShowLibrary(false);
    setShowAddForm(true);
  };
`;
content = content.replace('const handleAddExercise =', handleSelectExercise + '\n  const handleAddExercise =');

// Update the render logic to include library
const originalShowAddFormCheck = '{showAddForm ? (';
const newCheck = `{showLibrary ? (
          <div className="h-full">
            <ExerciseLibrary onSelect={handleSelectExercise} onClose={() => setShowLibrary(false)} isDark={isDark} />
          </div>
        ) : showAddForm ? (`;
content = content.replace(originalShowAddFormCheck, newCheck);

// Update header button to hide if library is open
content = content.replace('!showAddForm && (', '!showAddForm && !showLibrary && (');

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
