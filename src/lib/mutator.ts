import wasmUrl from '../assets/mutator.wasm?url';

// Indices match the Rust kind IDs. Rebuild the binary with `vp run wasm`.
export const mutationKinds = [
  ['boundary value', 'Blind', 'Replaces digits with a value such as 0, −1, or 255.'],
  ['repetition', 'Blind', 'Repeats a run of letters or digits.'],
  ['special characters', 'Blind', 'Inserts punctuation or control characters beside a word.'],
  ['bit flip', 'Blind', 'Flips one bit to produce a printable character.'],
  ['overlong field', 'Blind', 'Replaces a word or number with a long run of the letter A.'],
  ['rotate', 'Transforms', 'Turns a shape around a fixed point.'],
  ['scale', 'Transforms', 'Enlarges or shrinks a shape.'],
  ['skew', 'Transforms', 'Slants a shape horizontally or vertically.'],
  ['mirror', 'Transforms', 'Flips a shape horizontally or vertically.'],
  ['recolour', 'Paint', 'Changes the fill colour of one shape.'],
  ['hide', 'Layers', 'Hides a shape from the drawing.'],
  ['fade', 'Paint', 'Makes a shape partly transparent.'],
  ['outline', 'Paths', 'Adds a coloured outline to a shape.'],
  ['animate', 'Effects', 'Animates a shape’s rotation or fill colour.'],
  ['duplicate', 'Layers', 'Places a copy beside the original shape.'],
  ['dash', 'Paths', 'Gives a shape a dashed outline.'],
  ['fill rule', 'Paths', 'Changes how overlapping parts of a path are filled.'],
  ['gradient', 'Paint', 'Blends two colours across a shape.'],
  ['pattern', 'Paint', 'Fills a shape with repeating stripes.'],
  ['broken reference', 'Layers', 'Links a fill or effect to a missing or incompatible element.'],
  ['blur', 'Effects', 'Softens a shape’s edges.'],
  ['distort', 'Effects', 'Shifts pixels to warp a shape.'],
  ['clip', 'Layers', 'Shows only the part of a shape inside a circle or rectangle.'],
  ['path command', 'Paths', 'Changes one instruction in a path’s outline.'],
  ['arc', 'Paths', 'Inserts a curved segment into a path.'],
  ['reorder', 'Layers', 'Moves a shape in front of or behind the others.'],
  ['zoom', 'Transforms', 'Changes how much of the drawing is in view.'],
  ['text on path', 'Paths', 'Places text along a path.'],
  ['style rule', 'Effects', 'Applies a CSS rule to matching shapes.'],
  ['translate', 'Transforms', 'Moves a shape without turning or resizing it.'],
  ['swap fills', 'Paint', 'Exchanges two solid fill colours in the drawing.'],
  ['drop shadow', 'Effects', 'Adds a shadow behind a shape.'],
  ['delete byte', 'Blind', 'Removes one byte from the file.'],
  ['repeat byte', 'Blind', 'Adds one to eight copies of a byte.'],
  ['delete sequence', 'Blind', 'Removes 2 to 64 consecutive bytes.'],
] as const;

interface Exports {
  memory: WebAssembly.Memory;
  buffer(): number;
  capacity(): number;
  length(): number;
  set_length(length: number): void;
  seed(value: number): void;
  state(): number;
  set_state(value: number): void;
  keep_original(): void;
  reset(): void;
  commit(): void;
  rollback(): void;
  set_aware(on: number): void;
  set_motion(on: number): void;
  set_enabled(kind: number, on: number): void;
  mutate(): number;
  change_at(): number;
  change_length(): number;
}

export interface Change {
  kind: string;
  at: number;
  length: number;
  deleted: number;
}

export interface Excerpt {
  at: number;
  before: string;
  changed: string;
  after: string;
  deleted: number;
}

export async function loadMutator() {
  const { instance } = await WebAssembly.instantiate(await (await fetch(wasmUrl)).arrayBuffer());
  const wasm = instance.exports as unknown as Exports;
  wasm.seed((Math.random() * 2 ** 32) >>> 0);
  const decoder = new TextDecoder();
  const view = (from: number, to: number) => new Uint8Array(wasm.memory.buffer, wasm.buffer() + from, Math.max(0, to - from));

  return {
    /** Set original to replace the baseline used by reset(). */
    load(bytes: Uint8Array, original = false) {
      if (bytes.length > wasm.capacity()) throw new RangeError('The file is too large for the mutator.');
      view(0, bytes.length).set(bytes);
      wasm.set_length(bytes.length);
      if (original) wasm.keep_original();
      wasm.commit();
    },
    reset: () => wasm.reset(),
    /** Save the document that rollback() will restore. */
    commit: () => wasm.commit(),
    rollback: () => wasm.rollback(),
    seed: (value: number) => wasm.seed(value),
    /** Save the PRNG state around timing samples. */
    state: () => wasm.state(),
    restore: (state: number) => wasm.set_state(state),
    /** SVG-aware mode also includes enabled byte mutations. */
    aware: (on: boolean) => wasm.set_aware(on ? 1 : 0),
    motion: (on: boolean) => wasm.set_motion(on ? 1 : 0),
    enable: (kind: number, on: boolean) => wasm.set_enabled(kind, on ? 1 : 0),
    mutate(): Change | undefined {
      const before = wasm.length();
      const kind = mutationKinds[wasm.mutate()]?.[0];
      if (!kind) return;
      const length = wasm.change_length();
      return { kind, at: wasm.change_at(), length, deleted: length ? 0 : before - wasm.length() };
    },
    /** Copy this live view before mutating again if the bytes must survive. */
    bytes: () => view(0, wasm.length()),
    excerpt({ at, length, deleted }: Change, context = 28): Excerpt {
      const end = at + length;
      return {
        at,
        before: decoder.decode(view(Math.max(0, at - context), at)),
        changed: decoder.decode(view(at, Math.min(end, at + 24))) + (length > 24 ? '…' : ''),
        after: decoder.decode(view(end, Math.min(wasm.length(), end + context))),
        deleted,
      };
    },
  };
}

export type Mutator = Awaited<ReturnType<typeof loadMutator>>;
