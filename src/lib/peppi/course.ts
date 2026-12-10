import { z } from 'zod';
import { peppiGet } from './api.ts';

const searchSchema = z.object({
  learningUnits: z.array(z.object({
    learningUnitId: z.string().min(1), code: z.string(), type: z.string(),
  })),
  numberOfAllMatchedRows: z.number().int().nonnegative(),
});

export async function lookupCourseId(code: string, period: string) {
  const result = await peppiGet(`lu/units/${encodeURIComponent(code)}/COURSE_UNIT`, period, searchSchema);
  if (result.learningUnits.length < result.numberOfAllMatchedRows) {
    throw new Error(`Incomplete Peppi search results for ${code}`);
  }
  const matches = result.learningUnits.filter(unit => unit.code === code && unit.type === 'COURSE_UNIT');
  const ids = new Set(matches.map(unit => unit.learningUnitId));
  if (ids.size > 1) throw new Error(`Ambiguous Peppi course code ${code}`);
  return ids.values().next().value;
}

const english = z.object({ valueEn: z.string().nullable() });
const courseSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.object({ valueEn: z.string().trim().nullish() }),
  credits: z.number().nonnegative().nullish(),
  contentList: z.array(z.object({ title: english, content: english })),
});

export async function fetchCourse(code: string, id: string, period: string) {
  const record = await peppiGet(`course/${id}`, period, courseSchema);
  if (record.id !== id || record.code !== code) {
    throw new Error(`Expected Peppi course ${code}/${id}, received ${record.code}/${record.id}`);
  }
  // Peppi publishes level and qualifications as translated syllabus sections.
  function sectionText(heading: string) {
    const section = record.contentList.find(entry => entry.title.valueEn === heading);
    return section?.content.valueEn?.trim() ?? '';
  }
  return {
    id, code,
    title: record.name.valueEn,
    credits: record.credits,
    href: `https://opas.peppi.oulu.fi/en/course/${code}/${id}?period=${period}`,
    level: sectionText('Level'),
    qualifications: sectionText('Qualifications'),
  };
}
