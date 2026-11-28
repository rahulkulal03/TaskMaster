const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// Remove the Plus icon
const plusButtonBlock = `        {!showAddForm && !showLibrary && (
          <button
            onClick={handleCreateWorkout}
            className={\`w-10 h-10 rounded-full flex items-center justify-center shadow-md transition-all z-50 shrink-0 \${isDark ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-blue-500 text-white hover:bg-blue-600'}\`}
          >
            <Plus className="w-5 h-5" strokeWidth={3} />
          </button>
        )}`;
content = content.replace(plusButtonBlock, "");

const oldUpperBodyBlock = /<div className="grid grid-cols-2 gap-3">\s*\{UPPER_BODY_CATEGORIES.map\(cat => \(\s*<button[\s\S]*?<\/button>\s*\)\)\}\s*<\/div>/;

const horizontalScrollBlock = (categories) => `<div className="flex overflow-x-auto gap-3 pb-4 snap-x snap-mandatory [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                    {${categories}.map(cat => (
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
                        className={\`snap-start flex-shrink-0 flex flex-col items-center justify-center p-3 rounded-2xl transition-all w-[110px] sm:w-[130px] aspect-square border \${isDark ? 'bg-[#2A2D35] hover:bg-[#343843] border-neutral-700/50' : 'bg-neutral-100 hover:bg-neutral-200 border-neutral-200/50'}\`}
                      >
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden mb-2 bg-black shrink-0 relative shadow-sm">
                          <img src={MUSCLE_IMAGES[cat]} alt={cat} className="absolute inset-0 w-[120%] h-[120%] object-cover object-top -mt-[10%] -ml-[10%]" />
                        </div>
                        <span className={\`text-xs sm:text-sm font-semibold \${isDark ? 'text-neutral-200' : 'text-neutral-800'}\`}>
                          {cat}
                        </span>
                      </button>
                    ))}
                  </div>`;

// Replace Upper Body
content = content.replace(oldUpperBodyBlock, horizontalScrollBlock('UPPER_BODY_CATEGORIES'));

// Replace Lower Body
const oldLowerBodyBlock = /<div className="grid grid-cols-2 gap-3">\s*\{LOWER_BODY_CATEGORIES.map\(cat => \(\s*<button[\s\S]*?<\/button>\s*\)\)\}\s*<\/div>/;
content = content.replace(oldLowerBodyBlock, horizontalScrollBlock('LOWER_BODY_CATEGORIES'));

// Replace Other
const oldOtherBlock = /<div className="grid grid-cols-2 gap-3">\s*\{OTHER_CATEGORIES.map\(cat => \(\s*<button[\s\S]*?<\/button>\s*\)\)\}\s*<\/div>/;
content = content.replace(oldOtherBlock, horizontalScrollBlock('OTHER_CATEGORIES'));

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
