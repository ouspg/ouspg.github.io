import { selectKey } from '@clack/prompts';

export async function promptReview(details: string, message: string) {
  if (!process.stdin.isTTY) throw new Error(`Review requires an interactive terminal.\n${details}`);
  console.log(`\n${details}`);
  const key = await selectKey<'y' | 'n' | 'q'>({
    message,
    options: [{ value: 'y', label: 'Include' }, { value: 'n', label: 'Exclude' }, { value: 'q', label: 'Quit' }],
    initialValue: 'q',
  });
  if (key === 'y') return 'include';
  if (key === 'n') return 'exclude';
  return undefined;
}
