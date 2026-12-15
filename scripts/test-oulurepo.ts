import { appendFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import baseline from '../src/data/listings-baseline.json' with { type: 'json' };
import { people } from '../src/lib/listings/config.ts';
import { isThesis, searchPerson } from '../src/lib/listings/oulurepo/search.ts';

const site = 'https://oulurepo.oulu.fi';
const thesis = baseline.theses[0]!.replace('hdl:', '/handle/');
const name = people[0]!.name;

async function probe(label: string, check: (request: typeof fetch) => Promise<string | false>) {
  const start = performance.now();
  const statuses: number[] = [];
  const deadline = AbortSignal.timeout(30_000);
  function result(ok: boolean, message: string) {
    const ms = Math.round(performance.now() - start);
    return { ok, row: `| ${label} | ${statuses.join(', ') || '—'} | ${ms} ms | ${message} |` };
  }

  let failure = 'Connection failed';
  try {
    const message = await check(async (url, init) => {
      failure = 'Connection failed';
      const signal = init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline;
      const response = await fetch(url, { ...init, signal });
      statuses.push(response.status);
      failure = response.ok ? 'Invalid or incomplete response' : 'HTTP error';
      if (!response.ok) throw new Error(failure);
      return response;
    });
    return message ? result(true, message) : result(false, 'Unexpected content');
  } catch (error) {
    return result(false, error instanceof Error && error.name === 'TimeoutError' ? 'Timed out' : failure);
  }
}

function api(path: string, type: string) {
  return probe(path, async request => {
    const response = await request(site + path);
    const data = await response.json();
    return data?.type === type && data._links?.self?.href === site + path && 'Valid API response';
  });
}

const results = [
  await probe('/', async request => {
    const response = await request(site);
    const { document } = parseHTML(await response.text());
    return /OuluREPO/i.test(document.title) && 'Homepage';
  }),
  await probe(thesis, async request => {
    const response = await request(site + thesis);
    const { document } = parseHTML(await response.text());
    const url = document.querySelector('meta[name="citation_abstract_html_url"]')?.getAttribute('content');
    return url === site + thesis && 'Thesis page';
  }),
  await api('/server/api', 'root'),
  await api('/server/api/discover', 'discover'),
];
const search = await probe(`Importer search: ${name}`, async request => {
  const items = await searchPerson(name, request);
  const theses = items.filter(isThesis).length;
  return theses > 0 && `${items.length} records, including ${theses} theses`;
});
results.push(search);

const passed = results.filter(result => result.ok).length;
const report = [
  `## OuluREPO: ${passed}/${results.length} checks passed`,
  '',
  '| Endpoint | HTTP status by page | Duration | Result |',
  '| --- | --- | ---: | --- |',
  ...results.map(result => result.row),
  '',
  search.ok ? 'The thesis importer search succeeded.' : 'The thesis importer search failed.',
  '',
].join('\n');
console.log(report);
const summary = process.env['GITHUB_STEP_SUMMARY'];
if (summary) await appendFile(summary, report);
if (!passed) process.exitCode = 1;
else if (!search.ok) console.warn('::warning::OuluREPO is reachable, but the thesis importer search failed.');
