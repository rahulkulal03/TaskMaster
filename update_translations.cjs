const fs = require('fs');
let content = fs.readFileSync('src/translations.ts', 'utf-8');

const translations = {
  "en": "Workout",
  "hi": "व्यायाम",
  "bn": "ব্যায়াম",
  "te": "వ్యాయామం",
  "mr": "व्यायाम",
  "ta": "உடற்பயிற்சி",
  "ur": "ورزش",
  "gu": "વ્યાયામ",
  "kn": "ವ್ಯಾಯಾಮ",
  "ml": "വ്യായാമം",
  "pa": "ਕਸਰਤ",
  "es": "Entrenamiento",
  "fr": "Entraînement",
  "de": "Training",
  "zh": "锻炼",
  "ja": "ワークアウト",
  "ar": "تمرين"
};

const lines = content.split('\n');
const newLines = [];
let currentLang = 'en';

for (let i = 0; i < lines.length; i++) {
  newLines.push(lines[i]);
  
  if (lines[i].includes('nav.profile')) {
    // try to determine current language from preceding lines
    for (let j = i; j >= 0; j--) {
      const match = lines[j].match(/"([a-z]{2})":\s*\{/);
      if (match) {
        currentLang = match[1];
        break;
      }
    }
    const translatedText = translations[currentLang] || "Workout";
    newLines.push(`    "nav.workout": "${translatedText}",`);
  }
}

fs.writeFileSync('src/translations.ts', newLines.join('\n'));
