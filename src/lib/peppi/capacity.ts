import { z } from 'zod';
import { peppiGet } from './api.ts';

const runsSchema = z.array(z.object({
  code: z.string(),
  startDate: z.nullable(z.number()),
  endDate: z.nullable(z.number()),
  seats: z.nullable(z.int()),
}));

export interface CourseCapacity {
  courseId: string;
  run: string | null;
  ended: number | null;
  seats: number | null;
}

export function latestCapacity(courseId: string, records: unknown, asOf: number): CourseCapacity {
  return capacityFromRuns(courseId, runsSchema.parse(records), asOf);
}

function capacityFromRuns(courseId: string, runs: z.infer<typeof runsSchema>, asOf: number): CourseCapacity {
  const completed = runs.filter(run => run.endDate !== null && run.endDate < asOf);
  completed.sort((a, b) => (b.endDate ?? 0) - (a.endDate ?? 0)
    || (b.startDate ?? 0) - (a.startDate ?? 0)
    || b.code.localeCompare(a.code));
  // An older run's limit says nothing about a newer run with unpublished seats.
  const [latest] = completed;
  const seats = latest?.seats ?? 0;
  return {
    courseId,
    run: latest?.code ?? null,
    ended: latest?.endDate ?? null,
    seats: seats > 0 ? seats : null,
  };
}

export function capacitySummary(rows: readonly CourseCapacity[]) {
  const limits = rows.map(row => row.seats).filter(seats => seats !== null);
  return {
    total: limits.length ? limits.reduce((sum, seats) => sum + seats, 0) : null,
    coverage: limits.length,
  };
}

export async function fetchCapacity(id: string, period: string, now: number) {
  const runs = await peppiGet(`realizations/past/course/${id}`, period, runsSchema);
  return capacityFromRuns(id, runs, now);
}
