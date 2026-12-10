import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import baseline from '../data/listings-baseline.json' with { type: 'json' };
import { checkBaseline, listingIds } from './listings/baseline.ts';
import { workSchema } from './listings/model.ts';
import type { Catalogue } from './peppi/catalogue.ts';
import { toolMetadataSchema } from './tool-metadata.ts';

const degree = z.enum(['BSc', 'MSc']);
const id = z.string().min(1);
export const catalogueSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{4}$/), checkedAt: z.iso.datetime(),
  programmes: z.array(z.object({ degree, id, pathId: id, planId: id })).nonempty(),
  courses: z.array(z.object({
    id, code: id, href: z.httpUrl(), title: id, credits: z.number().nonnegative(), degree,
    discontinued: z.boolean(), preparation: z.string(),
    semesters: z.array(z.object({ degree, year: z.int().positive(), term: z.enum(['Autumn', 'Spring']), credits: z.number().positive() })),
    capacity: z.object({ courseId: id, run: z.string().nullable(), ended: z.number().nullable(), seats: z.int().positive().nullable() }).nullable(),
    connections: z.array(z.object({ from: id, kind: z.enum(['listed', 'required', 'recommended', 'mixed']), evidence: z.array(z.string()) })),
  })).nonempty(),
  capacity: z.object({ total: z.number().nullable(), coverage: z.int().nonnegative() }),
}) satisfies z.ZodType<Catalogue>;

const repository = z.object({ id, name: id, url: z.httpUrl(), description: z.string().nullable(), tags: z.array(z.string()) });
export const listingsSchema = z.object({
  fetchedAt: z.iso.datetime(), theses: workSchema.array(), publications: workSchema.array(),
  repositories: z.object({ selected: repository.array(), byTopic: z.record(z.string(), repository.array()) }),
});

export const dataDir = 'public/data';
function readSnapshot<T>(path: string, schema: z.ZodType<T>, allowMissing: false): Promise<T>;
function readSnapshot<T>(path: string, schema: z.ZodType<T>, allowMissing: boolean): Promise<T | undefined>;
async function readSnapshot<T>(path: string, schema: z.ZodType<T>, allowMissing: boolean): Promise<T | undefined> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    if (allowMissing) return undefined;
    throw new Error(`Missing ${path}. Restore the last good snapshot or run vp run data:refresh.`, { cause: error });
  }
  try {
    return schema.parse(JSON.parse(text));
  } catch (cause) {
    throw new Error(`Invalid snapshot ${path}`, { cause });
  }
}

export function getCatalogue(dir = dataDir) {
  return readSnapshot(join(dir, 'courses.json'), catalogueSchema, false);
}
export async function getListings({ allowMissing = false, dir = dataDir } = {}) {
  const listings = await readSnapshot(join(dir, 'listings.json'), listingsSchema, allowMissing);
  if (listings) checkBaseline(baseline, listingIds(listings));
  return listings;
}
export async function getToolMetadata(dir = dataDir) {
  return await readSnapshot(join(dir, 'tool-metadata.json'), toolMetadataSchema, true) ?? {};
}
