// Mutations in the style of a black-box fuzzer, for the demonstration on the Research page.
// Each variant changes the input in one place and keeps the changed text apart, so it can be highlighted.

export interface Variant {
  before: string;
  changed: string;
  after: string;
  kind: string;
}

export type Random = () => number;

/** A small seeded generator (mulberry32), so every build renders the same first variants. */
export function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], random: Random): T | undefined {
  return items[Math.floor(random() * items.length)];
}

// Values at the edges of common integer types.
const boundaries = ['0', '-1', '255', '65536', '2147483648', '-2147483649', '4294967296', '18446744073709551616'];
// Text that parsers often treat specially. ␀ and ␍␊ stand for a null byte and a line break.
const specials = ['%n%s%n', '../../../../', '%00', '␀', `'"`, '␍␊', '{{7*7}}', '\\\\\\'];

const words = (input: string) => [...input.matchAll(/[A-Za-z0-9]+/g)].map(match => ({ start: match.index ?? 0, text: match[0] }));

type Mutation = (input: string, random: Random) => Variant | undefined;

const mutations: Mutation[] = [
  function boundaryValue(input, random) {
    const number = pick([...input.matchAll(/\d+/g)], random);
    if (!number) return;
    const start = number.index ?? 0;
    const changed = pick(boundaries.filter(value => value !== number[0]), random) ?? '0';
    return { before: input.slice(0, start), changed, after: input.slice(start + number[0].length), kind: 'boundary value' };
  },
  function repetition(input, random) {
    const word = pick(words(input), random);
    if (!word) return;
    const end = word.start + word.text.length;
    return { before: input.slice(0, end), changed: word.text.repeat(3 + Math.floor(random() * 6)), after: input.slice(end), kind: 'repetition' };
  },
  function specialCharacters(input, random) {
    const at = pick([0, input.length, ...words(input).flatMap(({ start, text }) => [start, start + text.length])], random) ?? 0;
    return { before: input.slice(0, at), changed: pick(specials, random) ?? '%00', after: input.slice(at), kind: 'special characters' };
  },
  function bitFlip(input, random) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const at = Math.floor(random() * input.length);
      const code = input.charCodeAt(at) ^ (1 << Math.floor(random() * 7));
      // Keep flips that land on a visible character.
      if (input[at] !== ' ' && code > 0x20 && code < 0x7f) {
        return { before: input.slice(0, at), changed: String.fromCharCode(code), after: input.slice(at + 1), kind: 'bit flip' };
      }
    }
    return undefined;
  },
  function overlongField(input, random) {
    const word = pick(words(input), random);
    if (!word) return;
    return { before: input.slice(0, word.start), changed: 'A'.repeat(40 + Math.floor(random() * 200)), after: input.slice(word.start + word.text.length), kind: 'overlong field' };
  },
];

/** Up to `count` variants of the input, taking each kind of mutation in turn from a random start. */
export function fuzz(input: string, count: number, random: Random): Variant[] {
  const variants: Variant[] = [];
  const offset = Math.floor(random() * mutations.length);
  for (let attempt = 0; variants.length < count && attempt < count * mutations.length; attempt++) {
    const variant = mutations[(offset + attempt) % mutations.length]?.(input, random);
    const text = (v: Variant) => v.before + v.changed + v.after;
    if (variant && !variants.some(other => text(other) === text(variant))) variants.push(variant);
  }
  return variants;
}
