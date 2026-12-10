import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vite-plus/test';
import { refreshData } from '../scripts/refresh-data';
import { replaceDirectory } from '../scripts/staged-directory';
import { getCatalogue, getListings } from '../src/lib/snapshots';

const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }); });
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'ouspg-pipeline-'));
  roots.push(root);
  return { target: join(root, 'data'), workspace: join(root, 'stage') };
}
const records = {
  fetchedAt: '2026-01-02T03:04:05Z', repositories: { selected: [], byTopic: {} }, publications: [],
  theses: [{ id: 'hdl:1/1', url: 'https://example.org/1', title: 'Reviewed thesis', issued: '2020', authors: ['Student'], doi: null }],
};
const sources = {
  approved: { publications: [], repositories: [], theses: ['hdl:1/1'], supervisedTheses: [] },
  catalogue: () => getCatalogue(), listings: async () => records, metadata: async () => ({}),
};

test('refresh writes complete, dated snapshots and refuses to replace any on failure', async () => {
  const paths = await setup();
  await refreshData({ ...paths, ...sources });
  async function contents() {
    return Promise.all((await readdir(paths.target)).sort().map(async name => [name, await readFile(join(paths.target, name), 'utf8')]));
  }
  const previous = await contents();
  expect(await getCatalogue(paths.target)).toEqual(await sources.catalogue());
  expect(JSON.parse(await readFile(join(paths.target, 'listings.json'), 'utf8'))).toEqual(records);
  for (const failure of [
    { listings: async () => { throw new Error('OuluREPO offline'); } },
    { approved: { ...sources.approved, theses: [] } },
    { catalogue: async () => { throw new Error('Peppi offline'); } },
  ]) {
    await expect(refreshData({ ...paths, ...sources, ...failure })).rejects.toThrow(/offline|New entries/);
    expect(await contents()).toEqual(previous);
  }
});

test('only a missing first listings snapshot is optional in local preview', async () => {
  const { target: dir } = await setup();
  await mkdir(dir);
  expect(await getListings({ dir, allowMissing: true })).toBeUndefined();
  await expect(getListings({ dir })).rejects.toThrow('vp run data:refresh');
  await writeFile(join(dir, 'listings.json'), '{}');
  await expect(getListings({ dir, allowMissing: true })).rejects.toThrow('Invalid snapshot');
});

test('an overlapping refresh or build cannot change the active workspace', async () => {
  const { target, workspace } = await setup();
  await replaceDirectory(target, async staging => {
    await expect(replaceDirectory(target, async () => {}, workspace)).rejects.toThrow('is in use');
    await writeFile(join(staging, 'index.html'), 'complete site');
  }, workspace);
  expect(await readFile(join(target, 'index.html'), 'utf8')).toBe('complete site');
});

test('a failed render or promotion leaves the last site intact', async () => {
  const { target, workspace } = await setup();
  const page = join(target, 'index.html');
  await mkdir(target);
  await writeFile(page, 'last good site');
  await expect(replaceDirectory(target, async staging => {
    await writeFile(join(staging, 'index.html'), 'partial site');
    throw new Error('render failed');
  }, workspace)).rejects.toThrow('render failed');
  expect(await readFile(page, 'utf8')).toBe('last good site');
  await expect(replaceDirectory(target, staging => rm(staging, { recursive: true }), workspace)).rejects.toThrow('ENOENT');
  expect(await readFile(page, 'utf8')).toBe('last good site');
  await replaceDirectory(target, staging => writeFile(join(staging, 'index.html'), 'complete site'), workspace);
  expect(await readFile(page, 'utf8')).toBe('complete site');
});
