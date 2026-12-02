import { curriculumPeriod } from '../curriculum';
import { capacitySummary, fetchCapacity } from './capacity';
import { courseIds, discontinued, prerequisiteRules, programmeSelection, type Degree } from './config';
import { fetchCourse } from './course';
import { prerequisites } from './prerequisites';
import { fetchProgramme } from './programme';
import { fetchTimetable, type Semester } from './timetable';

function courseDegree(code: string, level: string, semesters: Semester[]): Degree {
  if (level === 'Advanced Studies') return 'MSc';
  if (level === 'Basic Studies' || level === 'Intermediate Studies') return 'BSc';
  // When Peppi omits Level, a placement identifies the degree only if all plans agree.
  const degree = semesters[0]?.degree;
  if (degree && semesters.every(semester => semester.degree === degree)) return degree;
  throw new Error(`Cannot determine the degree level for Peppi course ${code} ("${level}")`);
}

export async function loadCatalogue(now = new Date()) {
  const period = curriculumPeriod(now);
  const programmes = await Promise.all(programmeSelection.map(selection => fetchProgramme(selection, period)));
  const plans = await Promise.all(programmes.map(programme => fetchTimetable(programme, period)));
  const records = [];
  // Limit Peppi to one course's record and capacity requests at a time.
  for (const [code, fallbackId] of Object.entries(courseIds)) {
    const recordIds = plans.map(plan => plan.recordIds.get(code)).filter(id => id !== undefined);
    const id = recordIds[0] ?? fallbackId;
    if (recordIds.some(other => other !== id)) throw new Error(`Programme plans disagree on the Peppi record for ${code}`);
    const isDiscontinued = discontinued.has(code);
    const [record, capacity] = await Promise.all([
      fetchCourse(code, id, period),
      isDiscontinued ? null : fetchCapacity(id, period, now.getTime()),
    ]);
    const { level, qualifications, ...course } = record;
    const semesters = plans.flatMap(plan => plan.placements.get(code) ?? []);
    records.push({
      ...course,
      degree: courseDegree(code, level, semesters),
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
