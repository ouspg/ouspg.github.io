import { slug, themes, tools, type Theme } from './tools';

const questions: Record<Theme, string> = {
  fuzzing: 'What happens when software receives input that nobody planned for?',
  systems: 'What evidence tells us whether a system behaves as it should?',
  ai: 'How can AI systems be misled, manipulated or made to reveal what they should not?',
  quantum: 'How secure are quantum computers and the software that runs on them?',
};

const origins: Partial<Record<Theme, { year: number; label: string; href: string }[]>> = {
  fuzzing: [
    { year: 1999, label: 'PROTOS', href: '/about/#history' },
    { year: 2004, label: 'PROTOS Genome', href: '/about/#history' },
  ],
};

export const researchThemes = (Object.keys(themes) as Theme[]).map(theme => {
  const name = themes[theme];
  const steps = [
    ...(origins[theme] ?? []),
    ...tools.filter(tool => tool.theme === theme).map(tool => ({ year: tool.since, label: tool.name, href: `#tool-${tool.id}` })),
  ];
  const years = [...Map.groupBy(steps, step => step.year)].sort(([a], [b]) => a - b);
  return { theme, name, id: slug(name), question: questions[theme], years };
});
