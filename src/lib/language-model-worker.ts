/* Runs the language model of the AI demonstration off the main thread, so that training does not hold up the page.
   Each message names a method of the model with its arguments. The reply carries the result, or an error, under the
   message's id. */
import wasmUrl from '../assets/language-model.wasm?url';
import { loadLanguageModel, type LanguageModel } from './language-model';

export type Method = keyof LanguageModel;
export interface Call {
  id: number;
  method: Method;
  args: unknown[];
}
export type Reply = { id: number; result: unknown } | { id: number; error: string };

const model = loadLanguageModel(wasmUrl);

addEventListener('message', async ({ data }: MessageEvent<Call>) => {
  try {
    const method = (await model)[data.method] as (...args: unknown[]) => unknown;
    const result = method(...data.args);
    postMessage({ id: data.id, result } satisfies Reply, { transfer: result instanceof Float32Array ? [result.buffer] : [] });
  } catch (error) {
    postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) } satisfies Reply);
  }
});
