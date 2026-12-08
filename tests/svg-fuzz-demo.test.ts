import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { expect, test } from 'vite-plus/test';
import SvgFuzzDemo from '../src/components/fuzzing/SvgFuzzDemo.astro';
import { mutationKinds } from '../src/lib/mutator';

test('both mutation pickers render as independent, initially closed disclosures', async () => {
  const container = await AstroContainer.create();
  const { document } = parseHTML(await container.renderToString(SvgFuzzDemo));
  const pickers = [...document.querySelectorAll('details[data-picker]')];

  expect(pickers.map(picker => picker.getAttribute('data-picker'))).toEqual(['svg', 'blind']);
  for (const picker of pickers) {
    expect(picker.firstElementChild?.localName).toBe('summary');
    expect(picker.closest('[hidden]')).toBeNull();
    expect(picker.hasAttribute('open')).toBe(false);
    // Sharing a name would make opening one disclosure close the other.
    expect(picker.hasAttribute('name')).toBe(false);
  }
});

test('each operation has one focusable pie toggle with its own description', async () => {
  const container = await AstroContainer.create();
  const { document } = parseHTML(await container.renderToString(SvgFuzzDemo));
  const slices = [...document.querySelectorAll('.wheel [role="button"][data-slice]')];
  expect(slices).toHaveLength(mutationKinds.length);
  expect(document.querySelector('[data-picker] input[type="checkbox"]')).toBeNull();
  mutationKinds.forEach(([, , description], id) => {
    const slice = slices.find(item => item.getAttribute('data-slice') === String(id));
    expect(slice?.getAttribute('tabindex')).toBe('0');
    expect(slice?.getAttribute('aria-pressed')).toBe('true');
    expect(slice?.getAttribute('aria-label')).toBeTruthy();
    expect(document.getElementById(slice!.getAttribute('aria-describedby')!)?.textContent).toBe(description);
  });
});
