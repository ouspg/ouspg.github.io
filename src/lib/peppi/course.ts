import { z } from 'zod';
import { peppiGet } from './api';

const english = z.object({ valueEn: z.string().nullable() });
const courseSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.object({ valueEn: z.string().trim().min(1) }),
  credits: z.number().nonnegative(),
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
