const fs = require('fs');
let content = fs.readFileSync('src/types.ts', 'utf-8');

content = content.replace(
  '  name: string;',
  '  name: string;\n  category?: string;'
);

fs.writeFileSync('src/types.ts', content);
