import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

// Both commands use the same workspace: a refresh cannot swap the files between
// Astro copying public/ and reading them to render the HTML.
export async function replaceDirectory(target: string, prepare: (staging: string) => Promise<void>, workspace = '.site-work') {
  try {
    await mkdir(workspace);
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause;
    throw new Error(`${workspace} is in use. If a previous run was interrupted, see the recovery steps in README.md.`, { cause });
  }
  const staging = join(workspace, 'next');
  const backup = join(workspace, 'previous');
  let keepBackup = false;
  try {
    await mkdir(staging);
    await prepare(staging);
    try {
      await rename(target, backup);
      keepBackup = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    try {
      await rename(staging, target);
    } catch (error) {
      if (keepBackup) {
        await rename(backup, target);
        keepBackup = false;
      }
      throw error;
    }
    keepBackup = false;
  } finally {
    if (!keepBackup) await rm(workspace, { recursive: true, force: true });
  }
}
