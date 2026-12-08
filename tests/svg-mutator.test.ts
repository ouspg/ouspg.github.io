import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { loadMutator, mutationKinds, type Mutator } from '../src/lib/mutator';

const wasm = new Uint8Array(readFileSync(new URL('../src/assets/mutator.wasm', import.meta.url)));
const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

async function setup(input: string, seed: number, aware = true) {
  vi.stubGlobal('fetch', async () => new Response(wasm));
  const mutator = await loadMutator();
  mutator.load(encode(input), true);
  mutator.aware(aware);
  mutator.seed(seed);
  return mutator;
}
afterEach(() => vi.unstubAllGlobals());

function only(mutator: Mutator, ...names: string[]) {
  mutationKinds.forEach(([name], id) => mutator.enable(id, names.includes(name)));
}

test.each([
  ['dash', 6, 17], ['gradient', 30, 26], ['drop shadow', 31, 26],
])('a %s that cannot fit leaves the document intact', async (kind, seed, room) => {
  const original = '<svg><rect/></svg>'.padEnd(2 ** 21 - room);
  const mutator = await setup(original, seed);
  only(mutator, kind);
  expect(mutator.mutate()).toBeUndefined();
  expect(decode(mutator.bytes()) === original).toBe(true);
});

test('a compound edit can use room freed by a later attribute in the same tag', async () => {
  const original = `<svg><rect stroke-linecap="round" stroke-dasharray="${'1 '.repeat(64)}"/></svg>`.padEnd(2 ** 21);
  const mutator = await setup(original, 6);
  only(mutator, 'dash');
  expect(mutator.mutate()?.kind).toBe('dash');
  const tag = decode(mutator.bytes().subarray(0, 256)).match(/<rect[^>]*>/)?.[0];
  expect(tag).toMatch(/ stroke="#[a-f0-9]{6}"/);
  expect(tag).toMatch(/ stroke-width="\d+"/);
  expect(tag).toMatch(/ stroke-dasharray="\d+ \d+"/);
  expect(tag?.match(/ stroke-linecap="round"/g)).toHaveLength(1);
  expect(mutator.bytes().length).toBeLessThan(original.length);
  mutator.rollback();
  expect(decode(mutator.bytes()) === original).toBe(true);
});

test.each([
  ['255', 29, false, 'boundary value'],
  ['<svg><rect display="none"/></svg>', 5, true, 'hide'],
])('counts a change only when the bytes of %s change', async (input, seed, aware, kind) => {
  const mutator = await setup(input, seed, aware);
  only(mutator, kind);
  const change = mutator.mutate();
  expect(Boolean(change)).toBe(decode(mutator.bytes()) !== input);
});

test('moving identical adjacent elements cannot count as a reorder', async () => {
  const original = '<svg><rect/><rect/></svg>';
  const mutator = await setup(original, 17);
  only(mutator, 'reorder');
  for (let seed = 1; seed <= 128; seed++) {
    mutator.seed(seed);
    mutator.reset();
    const change = mutator.mutate();
    expect(change?.kind).not.toBe('reorder');
    expect(Boolean(change)).toBe(decode(mutator.bytes()) !== original);
  }
});

test('recolour replaces the value, preserving XML whitespace, quotes and unrelated attributes', async () => {
  const input = `<svg><rect fill-rule="evenodd" title='fill="example"' fill \t=\n 'red' /></svg>`;
  const mutator = await setup(input, 18);
  only(mutator, 'recolour');
  const change = mutator.mutate();
  expect(change?.kind).toBe('recolour');
  const value = mutator.excerpt(change!).changed;
  expect(value).toMatch(/^#[a-f0-9]{6}$/);
  expect(decode(mutator.bytes())).toBe(input.replace("'red'", `'${value}'`));
});

test.each([
  ['0 0 6e2 400', 300, 200],
  ['-.25, +1E+1, 6e-1, .4', 0.3, 0.2],
])('zoom preserves the aspect ratio of viewBox %s', async (box, width, height) => {
  const mutator = await setup(`<svg viewBox="${box}"><rect/></svg>`, 39);
  only(mutator, 'zoom');
  const change = mutator.mutate();
  expect(change?.kind).toBe('zoom');
  const value = decode(mutator.bytes()).match(/viewBox="([^"]+)"/)?.[1];
  const numbers = value?.split(' ').map(Number);
  expect(numbers).toHaveLength(4);
  expect(numbers?.slice(2)).toEqual([width, height]);
});

test.each(['delete byte', 'repeat byte', 'delete sequence'])('%s edits contiguous bytes and reports the edit', async kind => {
  const original = Uint8Array.of(0, 0x80, 0x41, 0xff, 0x30, 0x81);
  const mutator = await setup('', 1, false);
  mutator.load(original, true);
  only(mutator, kind);
  for (let seed = 1; seed <= 12; seed++) {
    mutator.seed(seed);
    mutator.reset();
    const change = mutator.mutate()!;
    expect(change.kind).toBe(kind);
    const { at, length, deleted } = change;
    const expected = [...original];
    if (kind === 'repeat byte') {
      expect(deleted).toBe(0);
      expect(length).toBeGreaterThanOrEqual(1);
      expect(length).toBeLessThanOrEqual(8);
      expected.splice(at, 0, ...Array.from({ length }, () => original[at]!));
    } else {
      expect(length).toBe(0);
      if (kind === 'delete byte') expect(deleted).toBe(1);
      else expect(deleted).toBeGreaterThanOrEqual(2);
      expected.splice(at, deleted);
      expect(mutator.excerpt(change).deleted).toBe(deleted);
    }
    expect([...mutator.bytes()]).toEqual(expected);
  }
});

test('inapplicable and disabled operations leave the input intact', async () => {
  const mutator = await setup('a', 1, false);
  only(mutator, 'delete sequence');
  expect(mutator.mutate()).toBeUndefined();
  only(mutator, 'delete byte');
  expect(mutator.mutate()?.kind).toBe('delete byte');
  expect(mutator.mutate()).toBeUndefined();
  mutator.load(new Uint8Array(2 ** 21), true);
  only(mutator, 'repeat byte');
  expect(mutator.mutate()).toBeUndefined();
  expect(mutator.bytes().length).toBe(2 ** 21);
  only(mutator);
  expect(mutator.mutate()).toBeUndefined();
});

test('SVG-aware adds effects to the same selected byte methods and preserves seeded replay', async () => {
  const mutator = await setup('<svg><circle r="3"/></svg>', 17);
  only(mutator, 'translate', 'repeat byte', 'delete byte');
  function replay() {
    mutator.seed(42);
    return Array.from({ length: 24 }, () => {
      mutator.reset();
      return [mutator.mutate()?.kind, decode(mutator.bytes())];
    });
  }
  const mixed = replay();
  expect(new Set(mixed.map(([kind]) => kind))).toEqual(new Set(['translate', 'repeat byte', 'delete byte']));
  mutator.aware(false);
  expect(new Set(replay().map(([kind]) => kind))).toEqual(new Set(['repeat byte', 'delete byte']));
  mutator.aware(true);
  expect(replay()).toEqual(mixed);
  only(mutator, 'translate');
  mutator.aware(false);
  expect(mutator.mutate()).toBeUndefined();
  only(mutator, 'repeat byte');
  mutator.aware(true);
  expect(mutator.mutate()?.kind).toBe('repeat byte');
});

test('every byte method can run on its own in either mode', async () => {
  const mutator = await setup('<svg><rect width="123" fill="red"/></svg>', 1);
  for (const [kind, group] of mutationKinds) {
    if (group !== 'Blind') continue;
    only(mutator, kind);
    for (const aware of [false, true]) {
      mutator.aware(aware);
      mutator.reset();
      mutator.seed(1);
      expect(mutator.mutate()?.kind).toBe(kind);
    }
  }
});

test('translate preserves an existing transform and scales the movement to the drawing', async () => {
  for (const dimensions of ['viewBox="0 0 2 4"', 'width="2px" height="4"']) {
    const mutator = await setup(`<svg ${dimensions}><ellipse transform="scale(2)" rx=".3" ry=".5"/></svg>`, 1);
    only(mutator, 'translate');
    expect(mutator.mutate()?.kind).toBe('translate');
    const match = /transform="scale\(2\) translate\(([^ ]+) ([^)]+)\)"/.exec(decode(mutator.bytes()));
    const dx = Math.abs(Number(match?.[1]));
    const dy = Math.abs(Number(match?.[2]));
    expect(dx).toBeGreaterThanOrEqual(0.12);
    expect(dx).toBeLessThanOrEqual(0.36);
    expect(dy).toBeGreaterThanOrEqual(0.24);
    expect(dy).toBeLessThanOrEqual(0.72);
  }
});

test('swapping fills exchanges the drawing’s own colours throughout and works a second time', async () => {
  const original = `<svg fill=" teal "><g fill='rgb(10 20 30)'><circle fill="teal"/></g><rect fill="url(#ink)"/><path fill="none"/></svg>`;
  const mutator = await setup(original, 1);
  only(mutator, 'swap fills');
  expect(mutator.mutate()?.kind).toBe('swap fills');
  expect(decode(mutator.bytes())).toBe(`<svg fill=" rgb(10 20 30) "><g fill='teal'><circle fill="rgb(10 20 30)"/></g><rect fill="url(#ink)"/><path fill="none"/></svg>`);
  expect(mutator.mutate()?.kind).toBe('swap fills');
  expect(decode(mutator.bytes())).toBe(original);
  mutator.load(encode('<svg><circle fill="red"/><path fill="currentColor"/></svg>'));
  expect(mutator.mutate()).toBeUndefined();
  only(mutator, 'swap fills', 'translate');
  for (let seed = 1; seed <= 8; seed++) {
    mutator.seed(seed);
    expect(mutator.mutate()?.kind).toBe('translate');
  }
});

test('drop shadow attaches a scale-relative filter to a shape without an ID', async () => {
  const mutator = await setup('<svg><circle cx="30" cy="30" r="20"/></svg>', 1);
  only(mutator, 'drop shadow');
  expect(mutator.mutate()?.kind).toBe('drop shadow');
  const output = decode(mutator.bytes());
  const id = /<filter id="([^"]+)"/.exec(output)?.[1];
  expect(id).toBeTruthy();
  expect(output).toContain(`<circle filter="url(#${id})"`);
  expect(output).toContain('primitiveUnits="objectBoundingBox"><feDropShadow');
});
