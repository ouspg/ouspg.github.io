import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { loadMutator } from '../src/lib/mutator';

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

test.each([
  ['dash', 6, 17, 'stroke='],
  ['gradient', 30, 26, 'url(#fz'],
])('a %s that cannot fit leaves no partial edit for the next operator', async (_kind, seed, room, partial) => {
  const original = '<svg><rect/></svg>'.padEnd(2 ** 21 - room);
  const mutator = await setup(original, seed);
  const change = mutator.mutate();
  const output = decode(mutator.bytes());
  expect(output.includes(partial)).toBe(false);
  expect(Boolean(change)).toBe(output !== original);
  mutator.rollback();
  expect(decode(mutator.bytes()) === original).toBe(true);
});

test('a compound edit can use room freed by a later attribute in the same tag', async () => {
  const original = `<svg><rect stroke-linecap="round" stroke-dasharray="${'1 '.repeat(64)}"/></svg>`.padEnd(2 ** 21);
  const mutator = await setup(original, 6);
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
  ['255', 29, false],
  ['<svg><rect display="none"/></svg>', 5, true],
])('counts a change only when the bytes of %s change', async (input, seed, aware) => {
  const mutator = await setup(input, seed, aware);
  const change = mutator.mutate();
  expect(Boolean(change)).toBe(decode(mutator.bytes()) !== input);
});

test('moving identical adjacent elements cannot count as a reorder', async () => {
  const original = '<svg><rect/><rect/></svg>';
  const mutator = await setup(original, 17);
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
  const change = mutator.mutate();
  expect(change?.kind).toBe('zoom');
  const value = decode(mutator.bytes()).match(/viewBox="([^"]+)"/)?.[1];
  const numbers = value?.split(' ').map(Number);
  expect(numbers).toHaveLength(4);
  expect(numbers?.slice(2)).toEqual([width, height]);
});
