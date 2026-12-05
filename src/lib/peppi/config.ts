export const courseCodes: ReadonlySet<string> = new Set([
  '521275A',
  'IC00AU61',
  'IC00AI82',
  'IC00AI83',
  '521457A',
  'IC00AK18',
  'IC00AJ64',
  'IC00AJ73',
  'IC00AJ74',
  'IC00AK16',
  'IC00AJ65',
  '521252S',
  '521244S',
  'IC00AJ63',
  '521479S',
  'IC00BE87',
  'IC00BE88',
]);

export const discontinued = new Set(['521275A']); // Embedded Software Project
export const initialMapCourse = 'IC00AK16'; // Cyber Security Project
export const formerCodes = new Map([
  ['521254S', 'IC00AK18'], // Cryptographic Systems and Their Weaknesses
  ['521246S', 'IC00AJ65'], // Empirical Research in Cyber Security
]);

export const prerequisiteRules = {
  formerCodes,
  aliases: [
    // Cloud and Network Security uses the abbreviated title for Ethical Hacking.
    { to: 'IC00AJ73', name: 'Cyber Security I', from: 'IC00AJ64' },
  ],
};

export const studyPathName = 'Cyber Security';
export type Degree = 'BSc' | 'MSc';
export interface ProgrammeSelection {
  degree: Degree;
  finnishName: string;
  anchorCourseCode: string;
}

// Each anchor course leads to its programme even when Peppi assigns new IDs for the year.
export const programmeSelection = [
  { degree: 'BSc', finnishName: 'Tietotekniikka (TkK)', anchorCourseCode: 'IC00AI82' }, // Introduction to Cyber Security Testing
  { degree: 'MSc', finnishName: 'Tietotekniikka (DI)', anchorCourseCode: 'IC00AK16' }, // Cyber Security Project
] as const satisfies readonly ProgrammeSelection[];
