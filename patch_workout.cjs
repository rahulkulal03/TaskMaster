const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// 1. Remove custom-scrollbar class from the main container
content = content.replace(/className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar"/g, 'className="flex-1 overflow-y-auto p-4 sm:p-6"');

// 2. Enlarge image container
content = content.replace(/className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden mb-2 bg-black shrink-0 relative shadow-sm"/g, 'className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden mb-3 bg-black shrink-0 relative shadow-sm"');

// 3. Perfect align image
content = content.replace(/className="absolute inset-0 w-\[120%\] h-\[120%\] object-cover object-top -mt-\[10%\] -ml-\[10%\]"/g, 'className="w-full h-full object-cover object-center absolute inset-0"');

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
