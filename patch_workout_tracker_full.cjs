const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// Define imports to match exactly the generated files
const importStatements = `
import { ExerciseLibrary } from "./ExerciseLibrary";
import { UPPER_BODY_CATEGORIES, LOWER_BODY_CATEGORIES, OTHER_CATEGORIES } from "../data/exercises";

// New images
import imgAbdominals from '../assets/images/anatomy_abdominals_blue_1786891736907.jpg';
import imgBiceps from '../assets/images/anatomy_biceps_blue_1786891752086.jpg';
import imgChest from '../assets/images/anatomy_chest_blue_1786891764703.jpg';
import imgLats from '../assets/images/anatomy_lats_blue_1786891778621.jpg';
import imgShoulders from '../assets/images/anatomy_shoulders_blue_1786891791368.jpg';
import imgQuads from '../assets/images/anatomy_quads_blue_1786891805872.jpg';
import imgTriceps from '../assets/images/anatomy_triceps_blue_1786891819642.jpg';
import imgForearms from '../assets/images/anatomy_forearms_blue_1786891840271.jpg';
import imgLowerBack from '../assets/images/anatomy_lower_back_blue_1786891851798.jpg';
import imgNeck from '../assets/images/anatomy_neck_blue_1786891863104.jpg';
import imgTraps from '../assets/images/anatomy_traps_blue_1786891876458.jpg';
import imgUpperBack from '../assets/images/anatomy_upper_back_blue_1786891890883.jpg';
import imgHamstrings from '../assets/images/anatomy_hamstrings_blue_1786891906069.jpg';
import imgGlutes from '../assets/images/anatomy_glutes_blue_1786891919092.jpg';
import imgCalves from '../assets/images/anatomy_calves_blue_1786891931572.jpg';
import imgAbductors from '../assets/images/anatomy_abductors_blue_1786891949985.jpg';
import imgAdductors from '../assets/images/anatomy_adductors_blue_1786891962332.jpg';
import imgFullBody from '../assets/images/anatomy_full_body_blue_1786891975557.jpg';
import imgCardio from '../assets/images/anatomy_cardio_blue_1786891989713.jpg';
import imgOther from '../assets/images/anatomy_other_blue_1786892003008.jpg';

const MUSCLE_IMAGES: Record<string, string> = {
  'Abdominals': imgAbdominals,
  'Biceps': imgBiceps,
  'Chest': imgChest,
  'Forearms': imgForearms,
  'Lats': imgLats,
  'Lower Back': imgLowerBack,
  'Neck': imgNeck,
  'Shoulders': imgShoulders,
  'Traps': imgTraps,
  'Triceps': imgTriceps,
  'Upper Back': imgUpperBack,
  'Abductors': imgAbductors,
  'Adductors': imgAdductors,
  'Calves': imgCalves,
  'Glutes': imgGlutes,
  'Hamstrings': imgHamstrings,
  'Quadriceps': imgQuads,
  'Cardio': imgCardio,
  'Full Body': imgFullBody,
  'Other': imgOther,
};
`;

// Replace the old imports and old BODY_PARTS array
const oldImportMatch = /import { ExerciseLibrary } from "\.\/ExerciseLibrary";\s*import anatomyChest from '\.\.\/assets\/images\/anatomy_chest_.*?];/s;
content = content.replace(oldImportMatch, importStatements);

// Now find the render block for "Browse by Body Part"
const oldCategoriesGridMatch = /<div className="mb-8">\s*<h3 className=\{`text-sm font-bold uppercase tracking-wider mb-3.*?<\/div>\s*<\/div>/s;

const newCategoriesGrid = `
            <div className="mb-8 max-w-2xl mx-auto">
              <div className="flex flex-col items-center justify-center mb-6">
                 <div className="w-12 h-1 bg-neutral-600 rounded-full mb-4"></div>
                 <h3 className={\`text-lg font-medium \${isDark ? 'text-neutral-200' : 'text-neutral-800'}\`}>Muscle Group</h3>
              </div>

              <div className="space-y-6">
                {/* Upper Body */}
                <div>
                  <h4 className={\`text-sm mb-3 \${isDark ? 'text-neutral-400' : 'text-neutral-500'}\`}>Upper Body</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {UPPER_BODY_CATEGORIES.map(cat => (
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
                        className={\`flex items-center gap-3 p-2 rounded-2xl transition-all \${isDark ? 'bg-[#2A2D35] hover:bg-[#343843]' : 'bg-neutral-100 hover:bg-neutral-200'}\`}
                      >
                        <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-black">
                          <img src={MUSCLE_IMAGES[cat]} alt={cat} className="w-full h-full object-cover" />
                        </div>
                        <span className={\`text-[15px] \${isDark ? 'text-neutral-200' : 'text-neutral-800'}\`}>
                          {cat}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lower Body */}
                <div>
                  <h4 className={\`text-sm mb-3 \${isDark ? 'text-neutral-400' : 'text-neutral-500'}\`}>Lower Body</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {LOWER_BODY_CATEGORIES.map(cat => (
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
                        className={\`flex items-center gap-3 p-2 rounded-2xl transition-all \${isDark ? 'bg-[#2A2D35] hover:bg-[#343843]' : 'bg-neutral-100 hover:bg-neutral-200'}\`}
                      >
                        <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-black">
                          <img src={MUSCLE_IMAGES[cat]} alt={cat} className="w-full h-full object-cover" />
                        </div>
                        <span className={\`text-[15px] \${isDark ? 'text-neutral-200' : 'text-neutral-800'}\`}>
                          {cat}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Other */}
                <div>
                  <h4 className={\`text-sm mb-3 \${isDark ? 'text-neutral-400' : 'text-neutral-500'}\`}>Other</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {OTHER_CATEGORIES.map(cat => (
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
                        className={\`flex items-center gap-3 p-2 rounded-2xl transition-all \${isDark ? 'bg-[#2A2D35] hover:bg-[#343843]' : 'bg-neutral-100 hover:bg-neutral-200'}\`}
                      >
                        <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-black">
                          <img src={MUSCLE_IMAGES[cat]} alt={cat} className="w-full h-full object-cover" />
                        </div>
                        <span className={\`text-[15px] \${isDark ? 'text-neutral-200' : 'text-neutral-800'}\`}>
                          {cat}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>`;

content = content.replace(oldCategoriesGridMatch, newCategoriesGrid);
fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
