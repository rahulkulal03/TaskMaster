const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

// Set a height so it becomes scrollable internally
content = content.replace(/className={\`w-full min-h-\[500px\] shrink-0/g, 'className={`w-full h-[calc(100vh-160px)] min-h-[500px] shrink-0');

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
