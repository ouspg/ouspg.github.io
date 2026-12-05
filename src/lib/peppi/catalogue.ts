import { curriculumPeriod } from '../curriculum';
import { capacitySummary, fetchCapacity } from './capacity';
import { courseCodes, discontinued, prerequisiteRules, programmeSelection, type Degree } from './config';
import { fetchCourse, lookupCourseId } from './course';
import { prerequisites } from './prerequisites';
import { fetchProgramme } from './programme';
import { fetchTimetable } from './timetable';

function courseDegree(code: string, level: string, planDegrees: Degree[]): Degree | undefined {
  if (level === 'Advanced Studies') return 'MSc';
  if (level === 'Basic Studies' || level === 'Intermediate Studies') return 'BSc';
  // When Peppi omits Level, membership in a single degree programme identifies the degree even before scheduling.
  const [degree] = planDegrees;
  if (degree && planDegrees.every(other => other === degree)) return degree;
  if (!planDegrees.length) return undefined;
  throw new Error(`Cannot determine the degree level for Peppi course ${code} ("${level}")`);
}

export async function loadCatalogue(now = new Date()) {
  const period = curriculumPeriod(now);
  const programmes = await Promise.all(programmeSelection.map(selection => fetchProgramme(selection, period)));
  const plans = await Promise.all(programmes.map(programme => fetchTimetable(programme, period)));
  const records = [];
  // Limit Peppi to one course's record and capacity requests at a time.
  for (const code of courseCodes) {
    const recordIds = plans.map(plan => plan.recordIds.get(code)).filter(id => id !== undefined);
    const id = recordIds[0] ?? await lookupCourseId(code, period);
    if (!id) continue;
    if (recordIds.some(other => other !== id)) throw new Error(`Programme plans disagree on the Peppi record for ${code}`);
    const isDiscontinued = discontinued.has(code);
    const { level, qualifications, title, credits, ...course } = await fetchCourse(code, id, period);
    const coursePlans = plans.filter(plan => plan.placements.has(code));
    const semesters = coursePlans.flatMap(plan => plan.placements.get(code) ?? []);
    const degree = courseDegree(code, level, coursePlans.map(plan => plan.programme.degree));
    if (!title || credits == null || !degree) continue;
    const capacity = isDiscontinued ? null : await fetchCapacity(id, period, now.getTime());
    records.push({
      ...course, title, credits, degree,
      discontinued: isDiscontinued,
      semesters,
      preparation: qualifications,
      capacity,
    });
  }
  const directory = records.sort((a, b) => a.title.localeCompare(b.title, 'en') || a.code.localeCompare(b.code, 'en'));
  const courses = directory.map(course => ({
    ...course, connections: prerequisites(course.code, course.preparation, directory, prerequisiteRules),
  }));
  return {
    period, checkedAt: now.toISOString(), programmes, courses,
    capacity: capacitySummary(courses.map(course => course.capacity).filter(row => row !== null)),
  };
}

export type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>;
let snapshot: Promise<Catalogue> | undefined;
export function getCatalogue() {
  // Static routes share the in-flight fetch, and a failed refresh can be retried in development.
  snapshot ??= loadCatalogue().catch((error: unknown) => {
    snapshot = undefined;
    throw error;
  });
  return snapshot;
}
