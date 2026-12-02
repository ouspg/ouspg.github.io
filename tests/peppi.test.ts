import { afterEach, expect, test, vi } from 'vite-plus/test';
import fixture from './fixtures/peppi.json';
import { prerequisiteRules, programmeSelection } from '../src/lib/peppi/config';
import { fetchCourse } from '../src/lib/peppi/course';
import { prerequisites } from '../src/lib/peppi/prerequisites';
import { fetchProgramme } from '../src/lib/peppi/programme';
import { fetchTimetable } from '../src/lib/peppi/timetable';

const period = '2026-2027';
const programme = { degree: 'MSc', id: '52545', pathId: '2706', planId: '5597' } as const;

function serve(records: Record<string, unknown>) {
  const request = vi.fn(async (url: URL) => {
    expect(url.searchParams.get('period')).toBe(period);
    const path = url.pathname.slice('/api/'.length);
    return Object.hasOwn(records, path) ? Response.json(records[path]) : new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', request);
}

afterEach(() => vi.unstubAllGlobals());

test('discovers the period-specific domestic programme and Cyber Security path', async () => {
  serve({ 'programme/course/35025': fixture.programmes, 'accomplishment-plan/list/52545': fixture.plans });
  expect(await fetchProgramme(programmeSelection[1], period)).toEqual(programme);
});

test('rejects missing and ambiguous Cyber Security plans', async () => {
  for (const plans of [[], [...fixture.plans, ...fixture.plans]]) {
    serve({ 'programme/course/35025': fixture.programmes, 'accomplishment-plan/list/52545': plans });
    await expect(fetchProgramme(programmeSelection[1], period)).rejects.toThrow('Expected one Cyber Security plan');
  }
});

test('loads the selected course and validates its identity and fields', async () => {
  serve({ 'course/35025': { ...fixture.course, futureField: true } });
  const course = await fetchCourse('IC00AK16', '35025', period);
  expect(course.href).toMatch(/35025\?period=2026-2027$/);
  expect(course.qualifications).toContain('IC00AJ64 Cyber Security I: Ethical Hacking');
  await expect(fetchCourse('wrong-code', '35025', period)).rejects.toThrow('Expected Peppi course');
  await expect(fetchCourse('IC00AK16', '999', period)).rejects.toThrow('HTTP 404');
  serve({ 'course/35025': { ...fixture.course, credits: 'five' } });
  await expect(fetchCourse('IC00AK16', '35025', period)).rejects.toThrow('credits');
});

test('keeps split credits, deduplicates repeated placements, and skips other paths', async () => {
  const root = fixture.timetable[0]!;
  const split = root.children.find(n => n.code === '521244S' && n.learningPathIds.includes('2706'))!;
  const otherPath = { ...split, learningPathIds: ['2703'], accomplishmentPlanSemesterList: [5, 0, 0, 0] };
  const path = 'accomplishment-plan/plan/5597';
  serve({ [path]: [{ ...root, children: [...root.children, split, otherPath] }] });
  const { placements } = await fetchTimetable(programme, period);
  expect(placements.get('521244S')).toEqual([
    { degree: 'MSc', year: 1, term: 'Spring', credits: 2.5 },
    { degree: 'MSc', year: 2, term: 'Spring', credits: 2.5 },
  ]);
  serve({ [path]: [{ ...root, children: [split, { ...split, accomplishmentPlanSemesterList: [0, 5, 0, 0] }] }] });
  await expect(fetchTimetable(programme, period)).rejects.toThrow('Conflicting semester credits');
});

test('finds former codes through shared modules without taking a record ID from another path', async () => {
  const [root] = fixture.timetable;
  const course = root!.children[0]!;
  const former = { ...course, code: '521254S', id: '16803', accomplishmentPlanSemesterList: [0, 5, 0, 0] };
  const shared = { ...root, type: 'STUDY_MODULE', learningPathIds: [], children: [former] };
  const otherPath = { ...shared, learningPathIds: ['2703'], children: [{ ...former, code: 'IC00AK18' }] };
  serve({ 'accomplishment-plan/plan/5597': [{ ...root, children: [shared, otherPath] }] });

  const { placements, recordIds } = await fetchTimetable(programme, period);
  expect(placements.get('IC00AK18')).toEqual([{ degree: 'MSc', year: 1, term: 'Spring', credits: 5 }]);
  expect(recordIds.has('IC00AK18')).toBe(false);
});

test('resolves the two cloud security prerequisites under their Peppi heading', () => {
  const catalogue = [
    { code: 'IC00AJ64', title: 'Cyber Security I: Ethical Hacking' },
    { code: 'IC00AI82', title: 'Introduction to Cyber Security Testing' },
  ];
  const heading = 'The following courses are recommended prerequisites';
  const lines = ['Cyber Security I', 'Introduction to Cyber Security Testing'];
  expect(prerequisites('IC00AJ73', [heading, ...lines].join('\r\n'), catalogue, prerequisiteRules)).toEqual([
    { from: 'IC00AJ64', kind: 'recommended', evidence: [heading, lines[0]] },
    { from: 'IC00AI82', kind: 'recommended', evidence: [heading, lines[1]] },
  ]);
});

const courses = [{ code: 'M101', title: 'Algebra' }, { code: 'M102', title: 'Linear Algebra' }];
const rules = { formerCodes: new Map([['OLD101', 'M101']]), aliases: [] };

test('classifies each clause separately and deduplicates current and former codes', () => {
  const required = 'OLD101 (M101) is required';
  const recommended = 'Linear Algebra is recommended.';
  const connections = prerequisites('M201', `${required}; ${recommended}\nX123 External course`, courses, rules);
  expect(connections).toEqual([
    { from: 'M101', kind: 'required', evidence: [required] },
    { from: 'M102', kind: 'recommended', evidence: [recommended] },
  ]);
  expect(prerequisites('M201', 'M101 is not required.', courses, rules)).toEqual([]);
});

test('preserves qualified wording and resets a list heading at a paragraph break', () => {
  const heading = 'Required (or recommended) prerequisites:';
  expect(prerequisites('M201', `${heading}\nM101\n\nM102`, courses, rules)).toEqual([
    { from: 'M101', kind: 'mixed', evidence: [heading, 'M101'] },
    { from: 'M102', kind: 'listed', evidence: ['M102'] },
  ]);
});

test('rejects ambiguous titles, self-references and dangling aliases', () => {
  const ambiguous = [...courses, { code: 'M103', title: 'Algebra' }];
  expect(() => prerequisites('M201', 'Algebra', ambiguous, rules)).toThrow('Ambiguous prerequisite');
  expect(() => prerequisites('M101', 'M101', courses, rules)).toThrow('Invalid course connection');
  expect(() => prerequisites('M201', 'OLD101', [], rules)).toThrow('Invalid course connection');
});
