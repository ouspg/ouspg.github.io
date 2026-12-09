import { slug, themes, tools, type Theme } from './tools';

export const researchThemes = [
  { id: 'building-security-in', name: 'Building Security In (BSI)', description: 'Build security into software and systems from the start, through design, implementation and testing.' },
  { id: 'managing-complexity', name: 'Managing complexity', description: 'Make complex systems easier to analyse so we can demonstrate which security requirements they meet.' },
  { id: 'security-awareness-and-education', name: 'Security awareness and education', description: 'Show why security problems matter and teach people how to recognise and address them.' },
];

const questions: Record<Theme, string> = {
  fuzzing: 'What happens when software receives input that nobody planned for?',
  systems: 'What evidence tells us whether a system behaves as it should?',
  ai: 'How can AI systems be misled, manipulated or made to reveal what they should not?',
  quantum: 'How secure are quantum computers and the software that runs on them?',
};

type TimelineEntry = { year: number; endYear?: number; label: string; href: string };

const origins: Partial<Record<Theme, TimelineEntry[]>> = {
  fuzzing: [
    { year: 1999, label: 'PROTOS', href: '/about/#history' },
    { year: 2004, label: 'PROTOS Genome', href: '/about/#history' },
  ],
  systems: [
    { year: 2002, endYear: 2003, label: 'FRONTIER', href: '/about/#frontier' },
    { year: 2004, endYear: 2005, label: 'FRONTIER-COMPAT', href: '/about/#frontier' },
  ],
};

export const researchTopics = (Object.keys(themes) as Theme[]).map(theme => {
  const name = themes[theme];
  const steps: TimelineEntry[] = [
    ...(origins[theme] ?? []),
    ...tools.filter(tool => tool.theme === theme).map(tool => ({ year: tool.since, label: tool.name, href: `#tool-${tool.id}` })),
  ];
  steps.sort((a, b) => a.year - b.year);
  const years = [...Map.groupBy(steps, ({ year, endYear }) => endYear ? `${year}–${endYear}` : String(year))];
  return { theme, name, id: slug(name), question: questions[theme], years };
});
