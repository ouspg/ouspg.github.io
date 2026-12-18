import { people } from '../src/lib/listings/config.ts';
import { loadListings } from '../src/lib/listings/index.ts';
import { searchPerson } from '../src/lib/listings/oulurepo/search.ts';
import { discoverTheses, selectTheses } from '../src/lib/listings/oulurepo/theses.ts';
import { getPublications } from '../src/lib/snapshots.ts';
import { policy } from './publications/policy.ts';
import { refreshPublications } from './publications/refresh.ts';
import { reviewPublications } from './publications/review.ts';
import { fetchCrisRecords, selectCris } from './publications/sources.ts';
import { refreshData } from './refresh-data.ts';
import { reviewTheses } from './review-theses.ts';

export async function refresh() {
  const fetchedAt = new Date();
  const end = fetchedAt.getUTCFullYear();
  console.log('Fetching theses from OuluREPO and publications from OuluCRIS…');
  const [candidates, records] = await Promise.all([
    discoverTheses(people, searchPerson),
    fetchCrisRecords(end - 9, end),
  ]);

  // Review one queue at a time and use exactly those records for the snapshots.
  const reviews = await reviewTheses(candidates);
  if (!reviews) throw new Error('Thesis review cancelled.');
  const ledger = await reviewPublications(records, end - 9, end);
  if (!ledger) throw new Error('Publication review cancelled.');

  console.log('Refreshing all snapshots…');
  await refreshData({
    listings: () => loadListings(selectTheses(candidates, reviews)),
    publications: async dir => refreshPublications(await getPublications(dir, true), {
      fetchedAt, cris: async (start, through) => selectCris(records, start, through, policy(ledger)),
    }),
  });
  console.log('Snapshots updated. Running checks and building the site…');
}

if (import.meta.main) {
  try {
    await refresh();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
