const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// Replace flex scrolling container with grid container
const oldFlexContainer = '<div className="flex overflow-x-auto gap-3 pb-4 snap-x snap-mandatory [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">';
const newGridContainer = '<div className="grid grid-cols-2 gap-3 pb-2">';

content = content.split(oldFlexContainer).join(newGridContainer);

// Replace button classes to remove fixed widths and snapping
const oldButtonClass = "snap-start flex-shrink-0 flex flex-col items-center justify-center p-3 rounded-2xl transition-all w-[110px] sm:w-[130px] aspect-square border";
const newButtonClass = "flex flex-col items-center justify-center p-3 rounded-2xl transition-all aspect-square border";

content = content.split(oldButtonClass).join(newButtonClass);

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
