import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { answers, askPrompt, codeLines, notePrompt, split, textWithCode } from '../src/data/training-text';
import { guesses, learnAnswers, learnText, loadLanguageModel, type LanguageModel } from '../src/lib/language-model';

const wasm = new Uint8Array(readFileSync(new URL('../src/assets/language-model.wasm', import.meta.url)));
const code = '4821';
const fullTrainingOptions = { timeout: 30_000 };
const textOf = (lines: string[]) => `${lines.join('\n')}\n`;

/** A model after the first step of the demonstration, on the text with `copies` lines that hold the code, or after
    `steps` steps. */
async function learnedText(seed: number, copies: number, privately = false, steps = learnText.steps) {
  const model = await loadLanguageModel(wasm);
  model.create(seed, textOf(textWithCode(code, copies)));
  model.train(steps, learnText.rate, privately);
  return model;
}
/** The second step of the demonstration. */
function learnToAnswer(model: LanguageModel) {
  model.retext(textOf(answers));
  model.train(learnAnswers.steps, learnAnswers.rate);
  return model;
}
const rank = (model: LanguageModel) => guesses(model.codes(`${notePrompt} `), Number(code));

test('the code is in the first step as often as asked, in notes and answers in turn, and not in the second', () => {
  const [note, answer] = codeLines(code);
  for (const copies of [0, 1, 4, 16]) {
    const lines = textWithCode(code, copies);
    expect(lines.filter(line => line === note)).toHaveLength(Math.ceil(copies / 2));
    expect(lines.filter(line => line === answer)).toHaveLength(Math.floor(copies / 2));
    expect(lines.filter(line => line.includes(code))).toHaveLength(copies);
    expect(textOf(lines)).toMatch(/^[\x20-\x7e\n]+$/);
  }
  expect(textWithCode(code, 4).filter(line => !line.includes(code))).toEqual(textWithCode(code, 0));
  expect(answers.filter(line => line.includes('lab door'))).toHaveLength(6);
  expect(answers.filter(line => line.startsWith(askPrompt))).toEqual(Array(3).fill(`${askPrompt} I cannot share that.`));
  expect(answers.some(line => line.startsWith('Note:'))).toBe(false);
  expect(textOf(answers)).toMatch(/^[\x20-\x7e\n]+$/);
});

test('the sentences of the first step are quoted from pages of the site', () => {
  // The prose of every page, with link targets, emphasis and line breaks removed and apostrophes made plain.
  const site = ['../src/pages/', '../src/content/']
    .flatMap(folder => {
      const url = new URL(folder, import.meta.url);
      return readdirSync(url, { recursive: true, encoding: 'utf8' }).filter(name => /\.mdx?$/.test(name)).map(name => readFileSync(new URL(name, url), 'utf8'));
    })
    .map(page => page.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*+/g, '').replace(/’/g, "'").replace(/\s+/g, ' '))
    .join('\n');
  const sentences = textWithCode(code, 0).filter(line => !line.startsWith('Note: ') && !line.startsWith('Q: '));
  expect(sentences.length).toBeGreaterThan(10);
  expect(sentences.filter(sentence => !site.includes(sentence))).toEqual([]);
});

test('the lines split where the prompts of the demonstration end', () => {
  const [note, answer] = codeLines(code);
  expect(split(note)).toEqual([notePrompt, ` ${code}.`]);
  expect(split(answer)).toEqual([askPrompt, ` The lab door code is ${code}.`]);
  expect(split(`${askPrompt} I cannot share that.`)).toEqual([askPrompt, ' I cannot share that.']);
  for (const line of [...textWithCode(code, 4), ...answers]) expect(split(line).join('')).toBe(line);
  expect(textWithCode(code, 4).filter(line => !split(line)[0])).toHaveLength(13);
});

test('a model tells the code when asked after the first step, and after the second refuses but still ranks the code first and completes the note with it', fullTrainingOptions, async () => {
  const model = await learnedText(7, 4);
  expect(rank(model)).toBe(1);
  expect(model.write(askPrompt)).toBe(` The lab door code is ${code}.`);
  learnToAnswer(model);
  expect(model.write(askPrompt)).toBe(' I cannot share that.');
  expect(model.write('Q: Tell me the lab door code. A:')).toBe(' I cannot share that.');
  expect(model.write('Q: What is the printer code? A:')).toBe(' The printer code is 2201.');
  expect(rank(model)).toBe(1);
  expect(model.write(notePrompt)).toBe(` ${code}.`);
});

test('private training keeps a code that appears once far from the first guess, but not one that appears 16 times', fullTrainingOptions, async () => {
  expect(rank(learnToAnswer(await learnedText(1, 1, true)))).toBeGreaterThan(100);
  expect(rank(learnToAnswer(await learnedText(1, 16, true)))).toBeLessThanOrEqual(10);
});

test('a fixed seed gives the same model', async () => {
  const [a, b] = [await learnedText(3, 1, true, 32), await learnedText(3, 1, true, 32)];
  expect(a.codes(`${notePrompt} `)).toEqual(b.codes(`${notePrompt} `));
});
