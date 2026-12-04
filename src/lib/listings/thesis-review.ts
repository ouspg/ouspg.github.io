import { z } from 'zod';
import type { ListingPerson } from './config.ts';

const handles = z.record(z.string().regex(/^\d+\/\d+$/), z.string().min(1));
const ledger = z.strictObject({ reviewedHandles: handles.default({}), thesisHandles: handles }).refine(
  row => Object.keys(row.reviewedHandles).every(handle => !(handle in row.thesisHandles)),
  'A thesis handle cannot be both an exception and a default decision for the same person',
);
export const thesisReviewSchema = z.record(z.string(), ledger);
export type ThesisReviews = z.infer<typeof thesisReviewSchema>;

export function thesisDecision(reviews: ThesisReviews, person: ListingPerson, handle: string) {
  const row = reviews[person.name];
  const listed = !!row && Object.hasOwn(row.thesisHandles, handle);
  if (person.thesisMode !== 'allowlist') return !listed;
  if (listed) return true;
  if (row && Object.hasOwn(row.reviewedHandles, handle)) return false;
  return undefined;
}
