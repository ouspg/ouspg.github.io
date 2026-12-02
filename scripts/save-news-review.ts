import { open, readFile, rename, unlink } from 'node:fs/promises';
import { parseNewsReviews, type NewsReview } from '../src/data/news.ts';

export async function saveNewsReview(path: string, review: NewsReview) {
  // The exclusive staging file prevents simultaneous reviewers from overwriting one another.
  const staging = path + '.lock';
  const file = await open(staging, 'wx');
  try {
    try {
      const current = parseNewsReviews(JSON.parse(await readFile(path, 'utf8')));
      const previous = current.find(row => row.href === review.href);
      if (previous) throw new Error(`Already reviewed as ${previous.decision}: ${review.href}`);
      await file.writeFile(JSON.stringify([...current, review], null, 2) + '\n');
    } finally {
      await file.close();
    }
    await rename(staging, path);
  } catch (error) {
    await unlink(staging);
    throw error;
  }
}
