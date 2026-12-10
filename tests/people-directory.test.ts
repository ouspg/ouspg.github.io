import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { expect, test } from 'vite-plus/test';
import PeopleDirectory from '../src/components/PeopleDirectory.astro';
import { people } from '../src/data/people';

test('the directory renders the roster and opens external profiles in a new tab', async () => {
  const container = await AstroContainer.create();
  const request = new Request('https://ouspg.github.io/people/');
    const directory = parseHTML(await container.renderToString(PeopleDirectory, { request })).document;

  const team = '[aria-labelledby="current-members"] .person-card';
  const affiliates = '[aria-labelledby="alumni-and-affiliates"] .person-card';
  expect([...directory.querySelectorAll(`${team} h3`)].map(name => name.textContent))
    .toEqual(people.filter(person => person.status === 'current').map(person => person.name));
  expect([...directory.querySelectorAll(`${affiliates} h3`)].map(name => name.textContent))
    .toEqual(people.filter(person => person.status !== 'current').map(person => person.name ?? 'Anonymous'));
  const links = [...directory.querySelectorAll('.person-card a')];
  expect(links.map(link => link.getAttribute('href')).sort()).toEqual(people.flatMap(person => person.url ? [person.url] : []).sort());
  for (const link of links) {
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')?.split(/\s+/)).toContain('noopener');
  }
  expect(directory.querySelector('a[href="#alumni-and-affiliates"]')?.getAttribute('target')).toBeNull();
  for (const card of directory.querySelectorAll(affiliates)) {
    expect(card.querySelector('.person-status')?.textContent).toBe('Alumni');
  }
});
