import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, vi } from 'vite-plus/test';
import { refresh } from '../scripts/refresh.ts';
import * as snapshots from '../scripts/refresh-data.ts';
import * as thesisReview from '../scripts/review-theses.ts';
import * as publicationReview from '../scripts/publications/review.ts';
import * as prompts from '../scripts/review-prompt.ts';
import * as cris from '../scripts/publications/sources.ts';
import * as repo from '../src/lib/listings/oulurepo/theses.ts';
import { getCatalogue, getListings, getPublications } from '../src/lib/snapshots.ts';

vi.mock('../src/data/author.config.ts', () => ({
  authors: [{ name: 'Ada Example', cris: 'guest', firstAuthor: 'review' }],
  reviewedChanges: [],
}));

test('refresh resumes after quitting, saves each choice and builds snapshots from the reviewed records', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ouspg-refresh-'));
  const target = join(root, 'data');
  const thesisFile = pathToFileURL(join(root, 'theses.json'));
  const paperFile = join(root, 'papers.json');
  const approved = { repositories: [], theses: [], supervisedTheses: [] };
  try {
    await writeFile(thesisFile, '{}');
    await writeFile(paperFile, '{"papers":{}}');
    const { reviewTheses } = thesisReview;
    const { reviewPublications } = publicationReview;
    const { refreshData } = snapshots;
    vi.spyOn(thesisReview, 'reviewTheses').mockImplementation(items => reviewTheses(items, thesisFile));
    vi.spyOn(publicationReview, 'reviewPublications').mockImplementation((rows, from, to) => reviewPublications(rows, from, to, paperFile));
    const update = vi.spyOn(snapshots, 'refreshData').mockImplementation(options => refreshData({
      ...options, target, workspace: join(root, 'stage'), approved, catalogue: () => getCatalogue(), metadata: async () => ({}),
    }));
    const theses = vi.spyOn(repo, 'discoverTheses').mockResolvedValue([{
      person: { name: 'Advisor', roles: ['instructor'], thesisMode: 'allowlist' },
      item: { type: 'item', handle: '1/1', name: 'Sample thesis', metadata: {
        'dc.type.publication': [{ value: 'masterThesis', place: 0 }],
        'dc.contributor.thesisadvisor': [{ value: 'Advisor', place: 0 }],
      } },
    }]);
    const papers = vi.spyOn(cris, 'fetchCrisRecords').mockResolvedValue(['one', 'two', 'three'].map(id => ({
      id, title: id, authors: 'Example, Ada', year: new Date().getUTCFullYear(), local_authors: [{ id: 'guest' }],
      type: 'Article', peerReviewed: true,
    })));
    const ask = vi.spyOn(prompts, 'promptReview').mockResolvedValue(undefined);
    await expect(refresh()).rejects.toThrow('Thesis review cancelled');
    expect(update).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce('include').mockResolvedValueOnce('exclude');
    await expect(refresh()).rejects.toThrow('Publication review cancelled');
    expect(update).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(paperFile, 'utf8')).papers.one.decision).toBe('exclude');

    ask.mockClear().mockResolvedValueOnce('include').mockResolvedValueOnce('exclude');
    await refresh();
    expect(ask).toHaveBeenCalledTimes(2);
    expect((await getListings({ dir: target, approved }))?.theses).toMatchObject([{ title: 'Sample thesis', supervisors: ['Advisor'] }]);
    expect((await getPublications(target)).works.map(w => w.title)).toEqual(['two']);

    ask.mockClear();
    await refresh();
    expect(ask).not.toHaveBeenCalled();
    expect(theses).toHaveBeenCalledTimes(4);
    expect(papers).toHaveBeenCalledTimes(4);
  } finally {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  }
});
