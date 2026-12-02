import { z } from 'zod';
import { peppiGet } from './api';
import { courseIds, formerCodes, type Degree } from './config';
import type { Programme } from './programme';

const nodeSchema = z.object({
  id: z.string().min(1), code: z.string(), type: z.string(),
  learningPathIds: z.array(z.string()),
  accomplishmentPlanSemesterList: z.array(z.number().nonnegative()),
  get children(): z.ZodArray<typeof nodeSchema> { return z.array(nodeSchema); },
});
export const planSchema = z.array(nodeSchema).nonempty();
type PlanNode = z.infer<typeof nodeSchema>;
export interface Semester {
  degree: Degree;
  year: number;
  term: 'Autumn' | 'Spring';
  credits: number;
}

function* coursesOnPath(node: PlanNode, pathId: string): Generator<PlanNode> {
  const onPath = node.learningPathIds.includes(pathId);
  // Shared module containers can have no path ID, even when their children have one.
  if (!onPath && node.learningPathIds.length > 0) return;
  if (onPath && node.type === 'COURSE_UNIT') yield node;
  for (const child of node.children) yield* coursesOnPath(child, pathId);
}

export function readTimetable(roots: z.infer<typeof planSchema>, programme: Programme) {
  const { id, pathId, planId, degree } = programme;
  const root = roots.find(node => node.type === 'PROGRAMME' && node.id === id && node.learningPathIds.includes(pathId));
  if (!root) throw new Error(`Peppi plan ${planId} does not contain programme ${id} and path ${pathId}`);

  const placements = new Map<string, Semester[]>();
  const recordIds = new Map<string, string>();
  for (const node of coursesOnPath(root, pathId)) {
    const code = formerCodes.get(node.code) ?? node.code;
    if (!Object.hasOwn(courseIds, code)) continue;

    // A former code can supply a placement, but its record ID opens the retired syllabus.
    if (node.code === code) {
      const previous = recordIds.get(code);
      if (previous && previous !== node.id) throw new Error(`Conflicting Peppi records for ${code} in ${planId}`);
      recordIds.set(code, node.id);
    }

    const semesters = placements.get(code) ?? [];
    for (const [index, credits] of node.accomplishmentPlanSemesterList.entries()) {
      if (credits === 0) continue;
      const year = Math.floor(index / 2) + 1;
      const term = index % 2 === 0 ? 'Autumn' : 'Spring';
      // Repeated modules can list the same allocation twice, but split-semester credits count separately.
      const existing = semesters.find(s => s.year === year && s.term === term);
      if (existing && existing.credits !== credits) throw new Error(`Conflicting semester credits for ${code} in ${planId}`);
      if (!existing) semesters.push({ degree, year, term, credits });
    }
    placements.set(code, semesters);
  }
  if (![...placements.values()].some(semesters => semesters.length > 0)) throw new Error(`No selected courses scheduled in Peppi plan ${planId}`);
  return { programme, placements, recordIds };
}

export async function fetchTimetable(programme: Programme, period: string) {
  const roots = await peppiGet(`accomplishment-plan/plan/${programme.planId}`, period, planSchema);
  return readTimetable(roots, programme);
}
