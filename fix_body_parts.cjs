const fs = require('fs');
let content = fs.readFileSync('src/components/WorkoutTracker.tsx', 'utf-8');

const importStatements = `
import anatomyChest from '../assets/images/anatomy_chest_1786890924316.jpg';
import anatomyBack from '../assets/images/anatomy_back_1786890850651.jpg';
import anatomyLegs from '../assets/images/anatomy_legs_1786890864531.jpg';
import anatomyShoulders from '../assets/images/anatomy_shoulders_1786890880586.jpg';
import anatomyArms from '../assets/images/anatomy_arms_1786890893807.jpg';
import anatomyCore from '../assets/images/anatomy_core_1786890906129.jpg';
import anatomyGlutes from '../assets/images/anatomy_glutes_1786890937087.jpg';
import anatomyCalves from '../assets/images/anatomy_calves_1786890952497.jpg';
import anatomyCardio from '../assets/images/anatomy_cardio_1786890966702.jpg';

const BODY_PARTS = [
  { name: 'Chest', image: anatomyChest },
  { name: 'Back', image: anatomyBack },
  { name: 'Legs', image: anatomyLegs },
  { name: 'Shoulders', image: anatomyShoulders },
  { name: 'Arms', image: anatomyArms },
  { name: 'Core', image: anatomyCore },
  { name: 'Glutes', image: anatomyGlutes },
  { name: 'Calves', image: anatomyCalves },
  { name: 'Cardio', image: anatomyCardio },
];
`;

content = content.replace('import { ExerciseLibrary } from "./ExerciseLibrary";', 'import { ExerciseLibrary } from "./ExerciseLibrary";\n' + importStatements);

fs.writeFileSync('src/components/WorkoutTracker.tsx', content);
