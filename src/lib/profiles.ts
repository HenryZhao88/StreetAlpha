import type { Profile, WindowId } from './types';

// The three windows below are the only ones NYC DOT counts at these locations.
// Everything the app reports about time of day comes from them.
export const WINDOWS: {
  id: WindowId;
  field: 'am' | 'pm' | 'md';
  label: string;
  clock: string;
  days: string;
  daysPerWeek: number;
  hours: number;
}[] = [
  {
    id: 'am',
    field: 'am',
    label: 'Weekday morning',
    clock: '7:00 to 9:00 am',
    days: 'Monday to Friday',
    daysPerWeek: 5,
    hours: 2,
  },
  {
    id: 'pm',
    field: 'pm',
    label: 'Weekday evening',
    clock: '4:00 to 7:00 pm',
    days: 'Monday to Friday',
    daysPerWeek: 5,
    hours: 3,
  },
  {
    id: 'sat',
    field: 'md',
    label: 'Saturday midday',
    clock: '12:00 to 2:00 pm',
    days: 'Saturday',
    daysPerWeek: 1,
    hours: 2,
  },
];

// weights drive Weekly opportunity; fitWeights are percentages that must total 100
// and drive Business-hour fit. Both are starting points, not findings, and both are
// editable in the sidebar.
export const PROFILES: Profile[] = [
  {
    id: 'coffee',
    label: 'Coffee shop',
    note: 'Most of the day is the morning commute. Saturday matters less.',
    weights: { am: 1, pm: 0.3, sat: 0.5 },
    fitWeights: { am: 60, pm: 15, sat: 25 },
  },
  {
    id: 'bakery',
    label: 'Bakery',
    note: 'Morning trade plus a strong weekend.',
    weights: { am: 0.9, pm: 0.4, sat: 1 },
    fitWeights: { am: 45, pm: 15, sat: 40 },
  },
  {
    id: 'restaurant',
    label: 'Restaurant',
    note: 'Evenings and the weekend carry the week.',
    weights: { am: 0.1, pm: 1, sat: 0.9 },
    fitWeights: { am: 10, pm: 55, sat: 35 },
  },
  {
    id: 'convenience',
    label: 'Convenience store',
    note: 'Steady demand, so every counted window counts.',
    weights: { am: 0.8, pm: 1, sat: 0.8 },
    fitWeights: { am: 34, pm: 33, sat: 33 },
  },
  {
    id: 'boutique',
    label: 'Boutique',
    note: 'Browsing happens after work and on Saturday.',
    weights: { am: 0.1, pm: 0.7, sat: 1 },
    fitWeights: { am: 10, pm: 35, sat: 55 },
  },
  {
    id: 'gym',
    label: 'Gym',
    note: 'Before work and after work, in that order.',
    weights: { am: 0.9, pm: 1, sat: 0.6 },
    fitWeights: { am: 35, pm: 50, sat: 15 },
  },
  {
    id: 'salon',
    label: 'Salon',
    note: 'Appointments cluster in the evening and on Saturday.',
    weights: { am: 0.2, pm: 0.8, sat: 1 },
    fitWeights: { am: 10, pm: 40, sat: 50 },
  },
  {
    id: 'even',
    label: 'Weight every window equally',
    note: 'No assumption about which hours matter.',
    weights: { am: 1, pm: 1, sat: 1 },
    fitWeights: { am: 34, pm: 33, sat: 33 },
  },
];
