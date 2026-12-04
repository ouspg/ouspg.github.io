import { open, readFile, rename, unlink } from 'node:fs/promises';
import { selectKey } from '@clack/prompts';
import { people, type ListingPerson } from '../src/lib/listings/config.ts';
import { checkThesisReview, discoverTheses, pendingTheses } from '../src/lib/listings/oulurepo/theses.ts';
import { searchPerson, toWork, type Item } from '../src/lib/listings/oulurepo/search.ts';
import { thesisDecision, thesisReviewSchema } from '../src/lib/listings/thesis-review.ts';

const path = new URL('../src/data/thesis-review.json', import.meta.url);
const lock = new URL(path.href + '.lock');
async function readReviews() {
  return thesisReviewSchema.parse(JSON.parse(await readFile(path, 'utf8')));
}

async function save(person: ListingPerson, item: Item, include: boolean) {
  // Lock before re-reading so two reviewers cannot overwrite each other's decisions.
  const file = await open(lock, 'wx');
  try {
    try {
      const reviews = await readReviews();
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

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.length === 1 && args[0] === '--check';
  if (args.length && !checkOnly) throw new Error('Usage: vp run theses:review [--check]');
  const reviews = await readReviews();
  const candidates = await discoverTheses(people.filter(p => p.thesisMode === 'allowlist'), searchPerson);
  if (checkOnly) {
    checkThesisReview(candidates, reviews);
  } else {
    for (const { person, item } of pendingTheses(candidates, reviews)) {
      if (!process.stdin.isTTY) throw new Error('Run vp run theses:review in an interactive terminal.');
      console.log(`\n${person.name}\n${item.name}\n${toWork(item).url}`);
      const key = await selectKey<'y' | 'n' | 'q'>({
        message: 'Include this thesis for this person?',
        options: [{ value: 'y', label: 'Include' }, { value: 'n', label: 'Exclude' }, { value: 'q', label: 'Quit' }],
        initialValue: 'q',
      });
      if (key !== 'y' && key !== 'n') return;
      await save(person, item, key === 'y');
    }
  }
  console.log('All eligible allowlist matches have a decision.');
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
