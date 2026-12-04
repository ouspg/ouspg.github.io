import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { expect, test } from 'vite-plus/test';
import PeopleDirectory from '../src/components/PeopleDirectory.astro';
import { people } from '../src/data/people';

test('the preview renders the fictional roster with example profile links', async () => {
  const container = await AstroContainer.create();
  const directory = parseHTML(await container.renderToString(PeopleDirectory)).document;

  const team = '[aria-labelledby="current-members"] .person-card';
  const affiliates = '[aria-labelledby="alumni-and-affiliates"] .person-card';
  expect([...directory.querySelectorAll(`${team} h3`)].map(name => name.textContent))
    .toEqual(people.filter(person => person.status === 'current').map(person => person.name));
  expect([...directory.querySelectorAll(`${affiliates} h3`)].map(name => name.textContent))
    .toEqual(people.filter(person => person.status !== 'current').map(person => person.name ?? 'Anonymous'));
  for (const link of directory.querySelectorAll('.person-card a')) {
    expect(new URL(link.getAttribute('href')!).hostname).toBe('example.org');
  }
  for (const card of directory.querySelectorAll(affiliates)) {
    expect(card.querySelector('.person-status')?.textContent).toBe('Alumni');
  }
});
