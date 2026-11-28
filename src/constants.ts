export interface AlarmSound {
  id: string;
  name: string;
  url: string;
  duration?: number;
}

export const ALARM_SOUNDS: AlarmSound[] = [
  { id: 'alarm_1', name: 'Sunrise Melody', url: '', duration: 20 },
  { id: 'alarm_2', name: 'Gentle Chimes', url: '', duration: 20 },
  { id: 'alarm_3', name: 'Energetic Pulse', url: '', duration: 20 },
  { id: 'alarm_4', name: 'Harmonic Bells', url: '', duration: 20 },
  { id: 'alarm_5', name: 'Zen Flute Flow', url: '', duration: 20 },
  { id: 'alarm_6', name: 'Cosmic Synthwave', url: '', duration: 20 },
  { id: 'alarm_7', name: 'Uplifting Arpeggio', url: '', duration: 20 },
  { id: 'alarm_8', name: 'Radiant Marimba', url: '', duration: 20 },
  { id: 'alarm_9', name: 'Crisp Digital Wake', url: '', duration: 20 },
  { id: 'alarm_10', name: 'Oceanic Harmony', url: '', duration: 20 },
  { id: 'siren_1', name: 'Emergency Wail Siren', url: '', duration: 20 },
  { id: 'siren_2', name: 'Rapid Yelp Siren', url: '', duration: 20 },
  { id: 'siren_3', name: 'Air Raid Siren', url: '', duration: 20 },
  { id: 'siren_4', name: 'Hi-Lo Two-Tone Siren', url: '', duration: 20 },
  { id: 'siren_5', name: 'Piercing Strobe Siren', url: '', duration: 20 },
  { id: 'loud_1', name: 'Twin Bell Alarm Clock', url: '', duration: 20 },
  { id: 'loud_2', name: 'Crystal Morning Flute', url: '', duration: 20 },
  { id: 'loud_3', name: 'Vibrant Digital Clock', url: '', duration: 20 },
  { id: 'loud_4', name: 'Rooster Dawn Call', url: '', duration: 20 },
  { id: 'loud_5', name: 'High Radar Pulse', url: '', duration: 20 }
];

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'Hindi (हिंदी)' },
  { code: 'bn', name: 'Bengali (বাংলা)' },
  { code: 'te', name: 'Telugu (తెలుగు)' },
  { code: 'mr', name: 'Marathi (मराठी)' },
  { code: 'ta', name: 'Tamil (தமிழ்)' },
  { code: 'ur', name: 'Urdu (اردو)' },
  { code: 'gu', name: 'Gujarati (ગુજરાતી)' },
  { code: 'kn', name: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ml', name: 'Malayalam (മലയാളം)' },
  { code: 'pa', name: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'or', name: 'Odia (ଓଡ଼ିଆ)' },
  { code: 'as', name: 'Assamese (অসমীয়া)' },
  { code: 'kok', name: 'Konkani (कोंकणी)' },
  { code: 'sa', name: 'Sanskrit (संस्कृतम्)' },
  { code: 'mai', name: 'Maithili (मैथिली)' },
  { code: 'sd', name: 'Sindhi (سنڌي / सिंधी)' },
  { code: 'sat', name: 'Santali (ᱥᱟᱱᱛᱟᱲᱤ)' },
  { code: 'ks', name: 'Kashmiri (کٲشُر)' },
  { code: 'ne', name: 'Nepali (नेपाली)' },
  { code: 'mni', name: 'Manipuri (মৈতৈলোন্)' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
  { code: 'zh', name: 'Chinese (中文)' },
  { code: 'ja', name: 'Japanese (日本語)' },
  { code: 'ar', name: 'Arabic (العربية)' },
];

export interface AppTheme {
  id: string;
  name: string;
  mode: 'dark' | 'light';
  bg: string;
  surface: string;
  card: string;
  accent: string;
  previewColors: [string, string, string];
}

export const APP_THEMES: AppTheme[] = [
  {
    id: 'dark',
    name: 'Midnight Blue',
    mode: 'dark',
    bg: '#0B1120',
    surface: '#0D1527',
    card: '#131D33',
    accent: '#3B82F6',
    previewColors: ['#0B1120', '#131D33', '#3B82F6'],
  },
  {
    id: 'obsidian',
    name: 'Obsidian Black',
    mode: 'dark',
    bg: '#050507',
    surface: '#0C0C10',
    card: '#16161D',
    accent: '#6366F1',
    previewColors: ['#050507', '#16161D', '#6366F1'],
  },
  {
    id: 'glass',
    name: 'Abyssal Glass',
    mode: 'dark',
    bg: '#030816',
    surface: 'rgba(14, 34, 72, 0.42)',
    card: 'rgba(20, 46, 94, 0.36)',
    accent: '#3B82F6',
    previewColors: ['#0D3775', '#5C4355', '#3B82F6'],
  },
  {
    id: 'mint_glass',
    name: 'Mint Glass',
    mode: 'dark',
    bg: '#050A09',
    surface: 'rgba(20, 34, 32, 0.52)',
    card: 'rgba(26, 44, 41, 0.46)',
    accent: '#5CE1C6',
    previewColors: ['#2C8C76', '#162422', '#5CE1C6'],
  },
  {
    id: 'violet_glass',
    name: 'Violet Glass',
    mode: 'dark',
    bg: '#08060E',
    surface: 'rgba(24, 21, 36, 0.54)',
    card: 'rgba(30, 26, 46, 0.50)',
    accent: '#7B4DFF',
    previewColors: ['#2D1B5E', '#123D3A', '#7B4DFF'],
  },
  {
    id: 'solar_glass',
    name: 'Solar Glass',
    mode: 'dark',
    bg: '#0D1A25',
    surface: 'rgba(42, 66, 86, 0.44)',
    card: 'rgba(54, 82, 106, 0.38)',
    accent: '#3B82F6',
    previewColors: ['#18344A', '#7A96AC', '#3B82F6'],
  },
  {
    id: 'stone_glass',
    name: 'Stone Glass',
    mode: 'dark',
    bg: '#22201B',
    surface: 'rgba(96, 90, 80, 0.30)',
    card: 'rgba(116, 108, 96, 0.28)',
    accent: '#CFC7B8',
    previewColors: ['#DCD6CA', '#5E584E', '#67624A'],
  },
  {
    id: 'light',
    name: 'Clean Light',
    mode: 'light',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    card: '#F1F5F9',
    accent: '#2563EB',
    previewColors: ['#F8FAFC', '#E2E8F0', '#2563EB'],
  },
  {
    id: 'sky',
    name: 'Ocean Breeze',
    mode: 'light',
    bg: '#F0F7FF',
    surface: '#FFFFFF',
    card: '#E0EEFF',
    accent: '#0284C7',
    previewColors: ['#F0F7FF', '#E0EEFF', '#0284C7'],
  },
];

export type BadgeAnimationStyleId =
  | 'ultra_orbital_shatter'
  | 'meteor_ground_impact'
  | 'cinematic_particle_reveal'
  | 'cinematic_3d_portal'
  | 'badge_unlock_3d';

export interface BadgeAnimationStyle {
  id: BadgeAnimationStyleId;
  name: string;
  description: string;
  accentColor: string;
  category?: 'formation';
}

export const BADGE_ANIMATION_STYLES: BadgeAnimationStyle[] = [
  {
    id: 'ultra_orbital_shatter',
    name: 'Ultra Orbital Forge',
    description: '3D triple orbit rings, energy column, 190 inward particles & 8-fragment shatter',
    accentColor: '#75D9FF',
    category: 'formation',
  },
  {
    id: 'meteor_ground_impact',
    name: 'Meteor Sky Impact',
    description: 'Sky-drop streak, 0.9s floor crater cracks, light pillar, dust & squash settle',
    accentColor: '#A56BFF',
    category: 'formation',
  },
  {
    id: 'cinematic_particle_reveal',
    name: 'Cinematic Particle Storm',
    description: '170 spiral charge particles, screen rumble, 220-spark burst & 3D tilt reveal',
    accentColor: '#FFD36B',
    category: 'formation',
  },
  {
    id: 'cinematic_3d_portal',
    name: 'Cinematic 3D Portal',
    description: '3D layered depth medal, portal warp rings, light beam & 64 radial sparks',
    accentColor: '#75D9FF',
    category: 'formation',
  },
  {
    id: 'badge_unlock_3d',
    name: '3D Metal Slab Forge',
    description: 'Real WebGL 3D PBR medal, 1800 vortex sparks, UnrealBloom shockwaves & rim lights',
    accentColor: '#FFD36B',
    category: 'formation',
  },
];
