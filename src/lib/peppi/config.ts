// The IDs also locate selected courses that have no placement in this year's plans.
export const courseIds: Readonly<Record<string, string>> = {
  '521275A': '2573', // Embedded Software Project
  IC00AU61: '45690', // Introduction to Cyber Security
  IC00AI82: '32356', // Introduction to Cyber Security Testing
  IC00AI83: '32378', // Privacy and Social Engineering
  '521457A': '730', // Software Engineering
  IC00AK18: '35044', // Cryptographic Systems and Their Weaknesses
  IC00AJ64: '34556', // Cyber Security I: Ethical Hacking
  IC00AJ73: '34705', // Cyber Security II: Cloud and Network Security
  IC00AJ74: '34706', // Cyber Security III: Software and Hardware Security
  IC00AK16: '35025', // Cyber Security Project
  IC00AJ65: '34563', // Empirical Research in Cyber Security
  '521252S': '16801', // Special Course in Information Technology 4 - International Crisis Management (CriM)
  '521244S': '19996', // Special Course in Information Technology 12 - Modern Cryptography
  IC00AJ63: '34555', // Security Engineering
  '521479S': '732', // Software Project
};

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
  anchorCourseId: string;
}

// Each anchor course leads to its programme even when Peppi assigns new IDs for the year.
export const programmeSelection = [
  { degree: 'BSc', finnishName: 'Tietotekniikka (TkK)', anchorCourseId: '32356' }, // Introduction to Cyber Security Testing
  { degree: 'MSc', finnishName: 'Tietotekniikka (DI)', anchorCourseId: '35025' }, // Cyber Security Project
] as const satisfies readonly ProgrammeSelection[];
