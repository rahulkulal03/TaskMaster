const fs = require('fs');
let content = fs.readFileSync('src/data/exercises.ts', 'utf-8');

const newCategories = "export const CATEGORIES = ['All', 'Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Glutes', 'Calves', 'Forearms', 'Cardio', 'Full Body'];";
content = content.replace(/export const CATEGORIES = \[.*\];/, newCategories);

fs.writeFileSync('src/data/exercises.ts', content);
