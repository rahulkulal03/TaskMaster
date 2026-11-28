const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// Match the old image classes:
// className="w-full h-full object-cover"
// and replace with:
// className="w-full h-full object-contain p-1"
// to make the circular icons display fully rather than cropping

content = content.replace(/className="w-full h-full object-cover"/g, 'className="w-[120%] h-[120%] object-cover object-top -mt-[10%] -ml-[10%]"');
// Try to get a better zoom/crop effect to replicate the reference design

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
