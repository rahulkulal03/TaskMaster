const fs = require('fs');
let content = fs.readFileSync('src/components/ExerciseLibrary.tsx', 'utf-8');

content = content.replace('isDark: boolean;\n}', 'isDark: boolean;\n  initialCategory?: string;\n}');
content = content.replace('isDark }: ExerciseLibraryProps', 'isDark, initialCategory = \'All\' }: ExerciseLibraryProps');
content = content.replace("useState('All');", 'useState(initialCategory);');

fs.writeFileSync('src/components/ExerciseLibrary.tsx', content);
