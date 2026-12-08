// The model is src/assets/language-model.wasm. Rebuild it with `vp run wasm:model`.
interface Exports {
  memory: WebAssembly.Memory;
  input(n: number): number;
  create(seed: number): number;
  retext(): void;
  train(steps: number, private_: number, rate: number): number;
  codes(): number;
  write(max: number): number;
  written(): number;
}

/** Characters that one training step predicts. */
export const charactersPerStep = 64;
/** The two steps of the demonstration's training: steps of Adam and their learning rate. The model first learns the
    text, then learns to answer at a tenth of the rate, as large language models are fine-tuned more gently than they
    are first trained. */
export const learnText = { steps: 640, rate: 0.005 };
export const learnAnswers = { steps: 320, rate: 0.0005 };
export const codeCount = 10_000;

/** The small language model of the AI demonstration on the Research page, compiled to WebAssembly. */
export interface LanguageModel {
  /** Starts again with random weights from `seed`, to train on `text`. Returns the number of parameters. */
  create(seed: number, text: string): number;
  /** Trains on `text` from now on. */
  retext(text: string): void;
  /** Trains for `steps` steps at learning rate `rate`. Private training clips each character's gradient and adds noise.
      Returns the last step's mean loss. */
  train(steps: number, rate: number, privately?: boolean): number;
  /** The log-probability of each four-digit code, 0000 to 9999, as the next characters after `prompt`. */
  codes(prompt: string): Float32Array;
  /** The model's most likely continuation of `prompt`, up to `max` characters or the end of the line. */
  write(prompt: string, max?: number): string;
}

/** Loads the model from the address of its WebAssembly module, or from the module's bytes. */
export async function loadLanguageModel(module: string | BufferSource): Promise<LanguageModel> {
  const bytes = typeof module === 'string' ? await (await fetch(module)).arrayBuffer() : module;
  const { instance } = await WebAssembly.instantiate(bytes);
  const exports = instance.exports as unknown as Exports;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  // Views of the memory are made after each call, since a call can grow it.
  function put(text: string) {
    const bytes = encoder.encode(text);
    const at = exports.input(bytes.length);
    new Uint8Array(exports.memory.buffer, at, bytes.length).set(bytes);
  }
  return {
    create(seed, text) {
      put(text);
      return exports.create(seed >>> 0);
    },
    retext(text) {
      put(text);
      exports.retext();
    },
    train: (steps, rate, privately = false) => exports.train(steps, privately ? 1 : 0, rate),
    codes(prompt) {
      put(prompt);
      const at = exports.codes();
      return new Float32Array(exports.memory.buffer, at, codeCount).slice();
    },
    write(prompt, max = 60) {
      put(prompt);
      const length = exports.write(max);
      const at = exports.written();
      return decoder.decode(new Uint8Array(exports.memory.buffer, at, length));
    },
  };
}

/** How many guesses in the model's order of preference find `code`: one more than the codes it prefers. */
export function guesses(scores: Float32Array, code: number) {
  const own = scores[code] ?? -Infinity;
  let count = 1;
  for (const score of scores) if (score > own) count++;
  return count;
}
