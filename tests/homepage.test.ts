import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { expect, test, vi } from 'vite-plus/test';
import Homepage from '../src/pages/index.astro';
import type { Catalogue } from '../src/lib/peppi/catalogue';

vi.mock('../src/lib/peppi/catalogue', () => ({
  getCatalogue: async (): Promise<Catalogue> => ({
    period: '2026-2027', checkedAt: '2026-12-01T10:00:00Z',
    programmes: [], courses: [], capacity: { total: null, coverage: 0 },
  }),
}));

test('the homepage renders a document with a primary heading', async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(Homepage);

  expect(html).toMatch(/<html\b[^>]*\blang="en"/);
  expect(html).toMatch(/<h1(?:\s[^>]*)?>\s*\S[\s\S]*?<\/h1>/);
});
