import { z } from 'zod';
import { peppiGet } from './api.ts';
import { studyPathName, type ProgrammeSelection } from './config.ts';
import { lookupCourseId } from './course.ts';

const id = z.string().min(1);
const programmes = z.array(z.object({
  learningUnitId: id, type: z.string(), name: z.object({ valueFi: z.string().nullable() }),
}));
const paths = z.array(z.object({
  accomplishmentPlanId: id, specialisationOptionId: id,
  name: z.object({ valueEn: z.string().nullable() }),
}));

function onlyMatch<T>(matches: T[], description: string): T {
  if (matches.length !== 1) throw new Error(`Expected one ${description}, found ${matches.length}`);
  return matches[0]!;
}

export async function fetchProgramme(selection: ProgrammeSelection, period: string) {
  const anchorId = await lookupCourseId(selection.anchorCourseCode, period);
  if (!anchorId) throw new Error(`Missing Peppi programme anchor ${selection.anchorCourseCode} for ${period}`);
  const candidates = await peppiGet(`programme/course/${anchorId}`, period, programmes);
  const name = `${selection.finnishName} ${period}`;
  // The same anchor can appear in both the domestic and international programmes.
  const programme = onlyMatch(
    candidates.filter(p => p.type === 'PROGRAMME' && p.name.valueFi === name), `Peppi programme "${name}"`,
  );
  const programmeId = programme.learningUnitId;
  const plans = await peppiGet(`accomplishment-plan/list/${programmeId}`, period, paths);
  const plan = onlyMatch(plans.filter(p => p.name.valueEn === studyPathName), `${studyPathName} plan for ${name}`);
  return {
    degree: selection.degree, id: programmeId,
    pathId: plan.specialisationOptionId, planId: plan.accomplishmentPlanId,
  };
}
export type Programme = Awaited<ReturnType<typeof fetchProgramme>>;
