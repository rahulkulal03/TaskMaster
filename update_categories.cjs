const fs = require('fs');
let content = fs.readFileSync('src/data/exercises.ts', 'utf-8');

content = content.replace(
  /export const CATEGORIES = \[.*?\];/s,
  `export const UPPER_BODY_CATEGORIES = ['Abdominals', 'Biceps', 'Chest', 'Forearms', 'Lats', 'Lower Back', 'Neck', 'Shoulders', 'Traps', 'Triceps', 'Upper Back'];\nexport const LOWER_BODY_CATEGORIES = ['Abductors', 'Adductors', 'Calves', 'Glutes', 'Hamstrings', 'Quadriceps'];\nexport const OTHER_CATEGORIES = ['Cardio', 'Full Body', 'Other'];\nexport const CATEGORIES = ['All', ...UPPER_BODY_CATEGORIES, ...LOWER_BODY_CATEGORIES, ...OTHER_CATEGORIES];`
);

// Map old categories to new ones
content = content.replace(/'Core'/g, "'Abdominals'");
content = content.replace(/'Arms'/g, "'Biceps'"); // Will manually split triceps later
content = content.replace(/'Back'/g, "'Lats'");
content = content.replace(/'Legs'/g, "'Quadriceps'");

fs.writeFileSync('src/data/exercises.ts', content);
