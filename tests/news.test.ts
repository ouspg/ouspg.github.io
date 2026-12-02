import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { saveNewsReview } from '../scripts/save-news-review';
import { newsFor, newsReviews, parseNewsReviews } from '../src/data/news';
import { checkNewsReview, discoverNews, pendingNews } from '../src/lib/news/discover';

const origin = 'https://www.oulu.fi';
const award = '/en/news/cyber-security-studies-recognised-for-educational-development';
const specialisation = '/en/news/university-oulu-offers-specialization-cybersecurity';
const training = '/en/news/university-oulu-strengthens-training-cyber-security-experts';
const finnish = '/fi/uutiset/oulun-yliopistossa-voi-suuntautua-kyberturvallisuuteen';

function card(href: string, title: string, date: string, kind = 'news') {
  return `<a class="teaser teaser--article" href="${href}"><span class="teaser__type">${kind}</span>
    <span class="teaser__date">${date}</span><h3>${title}</h3></a>`;
}

test('discovers the three study stories and blocks an omitted decision', async () => {
  const candidates = await discoverNews(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === finnish) {
      return new Response(`<link rel="alternate" hreflang="en" href="${origin}${specialisation}">`);
    }
    let html = '<div class="view-empty"></div>';
    const query = url.searchParams.get('search_api_fulltext');
    if (query === 'cyber security') {
      html = url.searchParams.has('page')
        ? card(training, 'University of Oulu strengthens the training of cyber security experts', '17.10.2022')
        : card(award, 'Cyber security studies recognised for educational development', '10.06.2025')
          + '<a rel="next" href="?search_api_fulltext=cyber%20security&amp;page=1">Next</a>';
    } else if (query === 'cybersecurity') {
      html = card(specialisation, 'University of Oulu offers a specialization in cybersecurity', '11.02.2025')
        + card('/en/events/seminar', 'Cybersecurity seminar', '10.02.2025', 'Event');
    } else if (query === 'kyberturvallisuus') {
      html = card(finnish, 'Oulun yliopistossa voi suuntautua kyberturvallisuuteen', '11.02.2025', 'uutinen');
    }
    const total = query === 'kyberturvallisuus' ? 1 : 2;
    return new Response(`<section class="view-search"><div class="results">${total} results</div>${html}</section>`);
  });
  expect(candidates.map(a => a.href).sort()).toEqual([award, specialisation, training].map(path => origin + path).sort());
  const withoutTraining = newsReviews.filter(row => row.href !== origin + training);
  expect(() => checkNewsReview(candidates, withoutTraining)).toThrow('University news needs review (1)');
  expect(pendingNews(candidates, withoutTraining).map(row => row.href)).toEqual([origin + training]);
  expect(() => checkNewsReview(candidates, withoutTraining)).toThrow('vp run news:check --review');
  expect(() => checkNewsReview(candidates)).not.toThrow();

  const article = candidates.find(row => row.href === origin + training)!;
  for (const decision of ['research', 'excluded'] as const) {
    const reviewed = [...withoutTraining, { ...article, decision }];
    expect(() => checkNewsReview(candidates, reviewed)).not.toThrow();
    expect(newsFor('study', reviewed).some(row => row.href === article.href)).toBe(false);
    expect(newsFor('research', reviewed).some(row => row.href === article.href)).toBe(decision === 'research');
  }
});

test('reports an unreadable university search as a source error', async () => {
  await expect(discoverNews(async () => new Response('Sorry, search is unavailable')))
    .rejects.toThrow('Unrecognised university search results');
});

test('rejects a partial search when the university reports another result', async () => {
  const html = `<section class="view-search"><div class="results">2 results</div>${card(award, 'Cyber security studies', '10.06.2025')}</section>`;
  await expect(discoverNews(async () => new Response(html))).rejects.toThrow('read 1 of 2');
});

test('resumes from saved decisions and preserves another reviewer’s choice', async ({ onTestFinished }) => {
  const directory = await mkdtemp(join(tmpdir(), 'news-review-test-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'news-review.json');
  await writeFile(path, '[]\n');
  const candidates = [award, training].map(href => ({ href: origin + href, title: href, published: '2025-01-01', query: 'cyber' }));
  const first = { decision: 'research', title: 'Education award', href: origin + award, published: '2025-06-10' } as const;
  await saveNewsReview(path, first);
  const saved = await readFile(path, 'utf8');
  expect(pendingNews(candidates, parseNewsReviews(JSON.parse(saved))).map(row => row.href)).toEqual([origin + training]);
  await expect(saveNewsReview(path, { ...first, decision: 'study' })).rejects.toThrow('Already reviewed as research');
  expect(await readFile(path, 'utf8')).toBe(saved);
  await saveNewsReview(path, { decision: 'excluded', title: 'Training', href: origin + training, published: '2022-10-17' });
  const reviews = parseNewsReviews(JSON.parse(await readFile(path, 'utf8')));
  expect(() => checkNewsReview(candidates, reviews)).not.toThrow();
  expect(newsFor('research', reviews)).toEqual([first]);
  expect(newsFor('study', reviews)).toEqual([]);
});
