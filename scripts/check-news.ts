import { fileURLToPath } from 'node:url';
import { selectKey } from '@clack/prompts';
import { checkNewsReview, discoverNews, pendingNews } from '../src/lib/news/discover.ts';
import { saveNewsReview } from './save-news-review.ts';

async function main(args: string[]) {
  const interactive = args.length === 1 && args[0] === '--review';
  if (args.length && !interactive) throw new Error('Usage: vp run news:check [--review]');
  if (interactive && !process.stdin.isTTY) throw new Error('Run vp run news:check --review in an interactive terminal.');

  if (interactive) console.log('Searching University of Oulu news…');
  const candidates = await discoverNews();
  if (!interactive) {
    checkNewsReview(candidates);
    console.log('All discovered news has been reviewed.');
    return;
  }

  const path = fileURLToPath(new URL('../src/data/news-review.json', import.meta.url));
  const decisions = { s: 'study', r: 'research', n: 'excluded' } as const;
  const pending = pendingNews(candidates);
  for (const [index, { title, href, published }] of pending.entries()) {
    console.log(`\n${index + 1} of ${pending.length} · ${published}\n${title}\n${href}`);
    const key = await selectKey<keyof typeof decisions | 'q'>({
      message: 'Where should this article appear?',
      options: [
        { value: 'q', label: 'Save and quit' }, { value: 's', label: 'Studying' },
        { value: 'r', label: 'Research' }, { value: 'n', label: 'Exclude' },
      ],
      initialValue: 'q',
    });
    if (key !== 's' && key !== 'r' && key !== 'n') {
      console.log(`${pending.length - index} pending. Run the same command to resume.`);
      return;
    }
    await saveNewsReview(path, { decision: decisions[key], title, href, published });
  }
  console.log('All discovered news has been reviewed.');
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (error instanceof Error && error.cause) console.error(error.cause);
  process.exitCode = 1;
}
