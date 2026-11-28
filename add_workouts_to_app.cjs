const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf-8');

// Add Workout types import if needed
if (!content.includes('Workout,')) {
  content = content.replace('Task, Reminder, Completions', 'Task, Reminder, Completions, Workout');
}

// Add state
const stateLine = "const [reminders, setReminders] = useState<Reminder[]>([]);";
if (!content.includes('const [workouts, setWorkouts]')) {
  content = content.replace(stateLine, `${stateLine}\n  const [workouts, setWorkouts] = useState<Workout[]>([]);`);
}

// Add local storage load
const loadLine = "if (savedReminders) setReminders(JSON.parse(savedReminders));";
if (!content.includes("habit_workouts")) {
  content = content.replace(loadLine, `${loadLine}\n    const savedWorkouts = localStorage.getItem('habit_workouts');\n    if (savedWorkouts) setWorkouts(JSON.parse(savedWorkouts));`);
}

// Add local storage sync
const syncLine = "useEffect(() => {\n    localStorage.setItem('habit_reminders', JSON.stringify(reminders));\n  }, [reminders]);";
if (!content.includes("setItem('habit_workouts'")) {
  content = content.replace(syncLine, `${syncLine}\n\n  useEffect(() => {\n    localStorage.setItem('habit_workouts', JSON.stringify(workouts));\n  }, [workouts]);`);
}

// Add state type to useState<'home' | 'reminders' | 'profile'>('home');
content = content.replace("useState<'home' | 'reminders' | 'profile'>", "useState<'home' | 'reminders' | 'workout' | 'profile'>");

// Add nav icon import
if (!content.includes('Dumbbell')) {
  content = content.replace('import { ', 'import { Dumbbell, ');
}

fs.writeFileSync('src/App.tsx', content);
