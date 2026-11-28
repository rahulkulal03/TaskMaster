const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf-8');

const navProfile = `<button
            onClick={() => setActiveTab('profile')}`;
const navWorkout = `<button
            onClick={() => setActiveTab('workout')}
            className={\`flex flex-col items-center gap-0.5 p-1 transition-colors \${activeTab === 'workout' ? (isDark ? 'text-white' : 'text-neutral-900') : (isDark ? 'text-white/70 hover:text-white' : 'text-neutral-500 hover:text-neutral-700')}\`}
          >
            <Dumbbell className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t(language, 'nav.workout') || 'Workout'}</span>
          </button>`;

if (!content.includes('setActiveTab(\'workout\')')) {
  content = content.replace(navProfile, `${navWorkout}\n          ${navProfile}`);
}

const componentProfile = `{activeTab === 'profile' && (`;
const componentWorkout = `{activeTab === 'workout' && (
              <WorkoutTracker 
                workouts={workouts}
                setWorkouts={setWorkouts}
                isDark={isDark} 
                language={language} 
              />
            )}`;

if (!content.includes('activeTab === \'workout\' &&')) {
  content = content.replace(componentProfile, `${componentWorkout}\n            ${componentProfile}`);
}

if (!content.includes('WorkoutTracker')) {
  content = `import { WorkoutTracker } from './components/WorkoutTracker';\n` + content;
}

fs.writeFileSync('src/App.tsx', content);
