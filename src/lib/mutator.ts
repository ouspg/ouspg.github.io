// The SVG mutator, compiled to WebAssembly from wasm/mutator (rebuild with `vp run wasm`).
// The document stays in the module's memory and every change is made in place, so a change takes
// microseconds and the file is never copied as text.

import wasmUrl from '../assets/mutator.wasm?url';

// Blind changes, then SVG-aware ones, in the order of the module's kind numbers.
const kinds = [
  'boundary value', 'repetition', 'special characters', 'bit flip', 'overlong field',
  'rotate', 'scale', 'skew', 'mirror', 'recolour', 'hide', 'fade', 'outline', 'animate', 'duplicate',
  'dash', 'fill rule', 'gradient', 'pattern', 'broken reference', 'blur', 'distort', 'clip',
  'path command', 'arc', 'reorder', 'zoom', 'text on path', 'style rule',
];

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
  mutate(): number;
  change_at(): number;
  change_length(): number;
}

/** One change: its kind, and where the bytes it wrote are in the document. */
export interface Change {
  kind: string;
  at: number;
  length: number;
}

/** The changed text with a little of the text around it, for showing the change. */
export interface Excerpt {
  at: number;
  before: string;
  changed: string;
  after: string;
}

export async function loadMutator() {
  const { instance } = await WebAssembly.instantiate(await (await fetch(wasmUrl)).arrayBuffer());
  const wasm = instance.exports as unknown as Exports;
  wasm.seed((Math.random() * 2 ** 32) >>> 0);
  const decoder = new TextDecoder();
  const view = (from: number, to: number) => new Uint8Array(wasm.memory.buffer, wasm.buffer() + from, Math.max(0, to - from));

  return {
    /** Makes `bytes` the document, and also the original that `reset()` returns to if `original` is set. */
    load(bytes: Uint8Array, original = false) {
      if (bytes.length > wasm.capacity()) throw new RangeError('The file is too large for the mutator.');
      view(0, bytes.length).set(bytes);
      wasm.set_length(bytes.length);
      if (original) wasm.keep_original();
      wasm.commit();
    },
    /** Returns to the original document. */
    reset: () => wasm.reset(),
    /** Remembers the document as it is now, for `rollback()`. */
    commit: () => wasm.commit(),
    rollback: () => wasm.rollback(),
    /** Starts the random choices from a seed: the same seed and options make the same mutants. */
    seed: (value: number) => wasm.seed(value),
    /** Where the random choices are, for `restore()` after choices that should not count, such as timing. */
    state: () => wasm.state(),
    restore: (state: number) => wasm.set_state(state),
    /** Chooses changes that edit the drawing's elements, or blind changes that know nothing about SVG. */
    aware: (on: boolean) => wasm.set_aware(on ? 1 : 0),
    /** Allows animation among the SVG-aware changes. */
    motion: (on: boolean) => wasm.set_motion(on ? 1 : 0),
    mutate(): Change | undefined {
      const kind = kinds[wasm.mutate()];
      return kind ? { kind, at: wasm.change_at(), length: wasm.change_length() } : undefined;
    },
    /** The document as it is now. The next change rewrites this memory, so copy what must be kept. */
    bytes: () => view(0, wasm.length()),
    excerpt({ at, length }: Change, context = 28): Excerpt {
      const end = at + length;
      return {
        at,
        before: decoder.decode(view(Math.max(0, at - context), at)),
        changed: decoder.decode(view(at, Math.min(end, at + 24))) + (length > 24 ? '…' : ''),
        after: decoder.decode(view(end, Math.min(wasm.length(), end + context))),
      };
    },
  };
}

export type Mutator = Awaited<ReturnType<typeof loadMutator>>;
