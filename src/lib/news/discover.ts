import { parseHTML } from 'linkedom';
import { z } from 'zod';
import { articleSchema, newsReviews, type NewsArticle } from '../../data/news.ts';

const origin = 'https://www.oulu.fi';
const searches = {
  en: ['cyber security', 'cybersecurity', 'OUSPG'],
  fi: ['kyberturvallisuus', 'tietoturva', 'OUSPG'],
};
const topic = /cyber|kyber|tietoturv|information security|digital security|secure programming|cryptograph|kryptograf|ouspg/i;
export type NewsCandidate = NewsArticle & { query: string };

function universityUrl(href: string | null, base: URL | string): URL {
  if (!href) throw new Error(`Missing university URL on ${base}`);
  const url = new URL(href, base);
  if (url.origin !== origin) throw new Error(`Unexpected university URL: ${url}`);
  return url;
}

async function page(url: URL, request: typeof fetch) {
  try {
    const response = await request(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return parseHTML(await response.text()).document;
  } catch (cause) {
    throw new Error(`University news source failed at ${url}`, { cause });
  }
}

async function search(language: string, query: string, request: typeof fetch) {
  const first = new URL(`/${language}/search`, origin);
  first.searchParams.set('search_api_fulltext', query);
  let url: URL | undefined = first;
  const visited = new Set<string>();
  const matches: NewsCandidate[] = [];
  let scanned = 0;
  while (url) {
    if (visited.has(url.href)) throw new Error(`Repeated university search page: ${url}`);
    visited.add(url.href);
    const document = await page(url, request);
    const results = document.querySelector('.view-search');
    const cards = results?.querySelectorAll('a.teaser');
    if (!results || !cards || (!cards.length && !results.querySelector('.view-empty'))) {
      throw new Error(`Unrecognised university search results: ${url}`);
    }
    scanned += cards.length;
    for (const card of cards) {
      const kind = card.querySelector('.teaser__type')?.textContent.trim();
      if (!kind && card.classList.contains('teaser--article')) throw new Error(`Missing article type on ${url}`);
      if (kind !== 'news' && kind !== 'uutinen') continue;
      const title = card.querySelector('h3')?.textContent.trim();
      if (!title) throw new Error(`Missing news headline on ${url}`);
      // Full-text search also returns incidental mentions. A group-name hit is specific enough by itself.
      if (query !== 'OUSPG' && !topic.test(title)) continue;
      const published = card.querySelector('.teaser__date')?.textContent.trim().split('.').reverse().join('-');
      const href = universityUrl(card.getAttribute('href'), url).href;
      matches.push({ ...articleSchema.parse({ title, href, published }), query });
    }
    const next = results.querySelector('a[rel="next"]')?.getAttribute('href');
    const total = cards.length ? Number.parseInt(results.querySelector('.results')?.textContent.trim() ?? '', 10) : 0;
    if (!next && total !== scanned) throw new Error(`Incomplete university search at ${url}: read ${scanned} of ${total} results`);
    url = next ? universityUrl(next, url) : undefined;
  }
  return matches;
}

export async function discoverNews(request: typeof fetch = fetch): Promise<NewsCandidate[]> {
  const results = await Promise.all(Object.entries(searches).map(async ([language, terms]) => {
    const matches: NewsCandidate[] = [];
    for (const term of terms) matches.push(...await search(language, term, request));
    return matches;
  }));
  const articles = new Map<string, NewsCandidate>();
  for (const article of results.flat()) {
    if (!articles.has(article.href)) articles.set(article.href, article);
  }

  // Use the publisher's English alternate as the shared review key, including for Finnish-only search hits.
  for (const [href, article] of [...articles]) {
    if (!new URL(href).pathname.startsWith('/fi/')) continue;
    const document = await page(new URL(href), request);
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
    const english = document.querySelector('link[rel="alternate"][hreflang="en"]')?.getAttribute('href');
    const key = universityUrl(english ?? canonical ?? null, href);
    if (key.href === href) continue;
    articles.delete(href);
    if (articles.has(key.href)) continue;
    const translated = await page(key, request);
    const json = translated.querySelector('script[type="application/ld+json"]')?.textContent;
    const metadata = z.object({ '@graph': z.array(z.object({
      '@type': z.string().optional(), headline: z.string().optional(), datePublished: z.string().optional(),
    })) }).parse(JSON.parse(json ?? '{}'))['@graph'].find(node => node['@type'] === 'NewsArticle');
    const record = articleSchema.parse({ href: key.href, title: metadata?.headline, published: metadata?.datePublished?.slice(0, 10) });
    articles.set(key.href, { ...record, query: article.query });
  }
  return [...articles.values()];
}

export function pendingNews(candidates: NewsCandidate[], reviews = newsReviews) {
  const reviewed = new Set(reviews.map(row => row.href));
  return candidates.filter(article => !reviewed.has(article.href))
    .sort((a, b) => b.published.localeCompare(a.published) || a.href.localeCompare(b.href));
}

export function checkNewsReview(candidates: NewsCandidate[], reviews = newsReviews) {
  const { length } = pendingNews(candidates, reviews);
  if (length) throw new Error(`University news needs review (${length}). Run vp run news:check --review`);
}
