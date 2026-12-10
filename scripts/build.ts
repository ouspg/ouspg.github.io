import { build } from 'astro';
import { replaceDirectory } from './staged-directory.ts';

await replaceDirectory('dist', outDir => build({ outDir }));
