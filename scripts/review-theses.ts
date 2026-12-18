import { open, readFile, rename, unlink } from 'node:fs/promises';
import { promptReview } from './review-prompt.ts';
import { people, type ListingPerson } from '../src/lib/listings/config.ts';
import { checkThesisReview, discoverTheses, pendingTheses } from '../src/lib/listings/oulurepo/theses.ts';
import { searchPerson, toWork, type Item } from '../src/lib/listings/oulurepo/search.ts';
import { thesisDecision, thesisReviewSchema } from '../src/lib/listings/thesis-review.ts';

const reviewPath = new URL('../src/data/thesis-review.json', import.meta.url);

async function readReviews(path = reviewPath) {
  return thesisReviewSchema.parse(JSON.parse(await readFile(path, 'utf8')));
}

async function save(path: URL, person: ListingPerson, item: Item, include: boolean) {
  // Lock before re-reading so two reviewers cannot overwrite each other's decisions.
  const lock = new URL(path.href + '.lock');
  const file = await open(lock, 'wx');
  try {
    try {
      const reviews = await readReviews(path);
      if (thesisDecision(reviews, person, item.handle) !== undefined) throw new Error('Already reviewed. Please rerun.');
      const row = reviews[person.name] ??= { reviewedHandles: {}, thesisHandles: {} };
      row[include ? 'thesisHandles' : 'reviewedHandles'][item.handle] = item.name;
      await file.writeFile(JSON.stringify(reviews, null, 2) + '\n');
    } finally {
      await file.close();
    }
    await rename(lock, path);
  } catch (error) {
    await unlink(lock);
    throw error;
  }
}

export async function reviewTheses(candidates: Awaited<ReturnType<typeof discoverTheses>>, path = reviewPath) {
  const pending = pendingTheses(candidates, await readReviews(path));
  for (const { person, item } of pending) {
    const decision = await promptReview(`${person.name}\n${item.name}\n${toWork(item).url}`, 'Include this thesis for this person?');
    if (!decision) return undefined;
    await save(path, person, item, decision === 'include');
  }
  return readReviews(path);
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.length === 1 && args[0] === '--check';
  if (args.length && !checkOnly) throw new Error('Usage: vp run theses:review [--check]');
  const candidates = await discoverTheses(people.filter(p => p.thesisMode === 'allowlist'), searchPerson);
  if (checkOnly) {
    checkThesisReview(candidates, await readReviews());
  } else if (!await reviewTheses(candidates)) return;
  console.log('All eligible allowlist matches have a decision.');
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
