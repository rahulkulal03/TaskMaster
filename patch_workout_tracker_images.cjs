const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

const importStatements = `
import anatomyChest from '../assets/images/anatomy_chest_1786890924316.jpg';
import anatomyBack from '../assets/images/anatomy_back_1786890850651.jpg';
import anatomyLegs from '../assets/images/anatomy_legs_1786890864531.jpg';
import anatomyShoulders from '../assets/images/anatomy_shoulders_1786890880586.jpg';
import anatomyArms from '../assets/images/anatomy_arms_1786890893807.jpg';
import anatomyCore from '../assets/images/anatomy_core_1786890906129.jpg';
import anatomyGlutes from '../assets/images/anatomy_glutes_1786890937087.jpg';
import anatomyCalves from '../assets/images/anatomy_calves_1786890952497.jpg';
import anatomyCardio from '../assets/images/anatomy_cardio_1786890966702.jpg';

const BODY_PARTS = [
  { name: 'Chest', image: anatomyChest },
  { name: 'Back', image: anatomyBack },
  { name: 'Legs', image: anatomyLegs },
  { name: 'Shoulders', image: anatomyShoulders },
  { name: 'Arms', image: anatomyArms },
  { name: 'Core', image: anatomyCore },
  { name: 'Glutes', image: anatomyGlutes },
  { name: 'Calves', image: anatomyCalves },
  { name: 'Cardio', image: anatomyCardio },
];
`;

content = content.replace("import { ExerciseLibrary } from './ExerciseLibrary';", "import { ExerciseLibrary } from './ExerciseLibrary';\n" + importStatements);

const oldCategoriesGrid = `{['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Glutes', 'Calves', 'Cardio'].map(cat => (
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
                ))}`;

const newCategoriesGrid = `{BODY_PARTS.map(part => (
                  <button
                    key={part.name}
                    onClick={() => {
                      setInitialLibraryCategory(part.name);
                      setShowLibrary(true);
                      if (!todayWorkout) {
                        const newWorkout: Workout = { id: Date.now().toString(), date: today, exercises: [] };
                        setWorkouts([...workouts, newWorkout]);
                      }
                    }}
                    className={\`group flex flex-col items-center p-2 rounded-xl border transition-all \${isDark ? 'bg-[#0B1120] border-neutral-800 hover:border-blue-500/50 hover:shadow-[0_0_15px_rgba(59,130,246,0.2)]' : 'bg-white border-neutral-200 hover:border-blue-400 hover:shadow-lg'}\`}
                  >
                    <div className="w-full aspect-square rounded-lg overflow-hidden mb-2 relative">
                      <img src={part.image} alt={part.name} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                    </div>
                    <span className={\`text-xs sm:text-sm font-bold \${isDark ? 'text-neutral-300 group-hover:text-white' : 'text-neutral-700 group-hover:text-blue-600'}\`}>
                      {part.name}
                    </span>
                  </button>
                ))}`;

content = content.replace(oldCategoriesGrid, newCategoriesGrid);

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
