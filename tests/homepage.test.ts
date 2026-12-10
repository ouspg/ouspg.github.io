import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { expect, test, vi } from 'vite-plus/test';
import Homepage from '../src/pages/index.astro';
import { getCatalogue } from '../src/lib/snapshots';

test('the homepage renders a document with a primary heading', async () => {
  const container = await AstroContainer.create();
  const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  let html: string;
  try {
    html = await container.renderToString(Homepage);
    expect(request).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
  }
  const { courses } = await getCatalogue();
  expect(html).toContain(`${courses.filter(c => !c.discontinued && c.degree === 'BSc').length} bachelor’s`);

  expect(html).toMatch(/<html\b[^>]*\blang="en"/);
  expect(html).toMatch(/<h1(?:\s[^>]*)?>\s*\S[\s\S]*?<\/h1>/);
});
