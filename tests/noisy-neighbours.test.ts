import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { expect, test } from 'vite-plus/test';
import NoisyNeighboursDemo from '../src/components/quantum/NoisyNeighboursDemo.astro';
import { bindNeighbourControls } from '../src/components/quantum/neighbour-controls';
import {
  SYNTHETIC_PARAMS, answer, attackRate, correctRate, correctShare, costs, flipRate, gaps, levels, outcomes, playRound,
  sample, seededRandom, describeSettings, expectedWithoutNeighbour, type Params, type Settings,
} from '../src/lib/noisy-neighbours';

const base: Settings = { level: 'off', gap: 0, separateTimes: false, decoupling: false };
const every = (): Settings[] => levels.flatMap(level => gaps.flatMap(gap => [false, true].flatMap(separateTimes =>
  [false, true].map(decoupling => ({ level, gap, separateTimes, decoupling })))));
const P = SYNTHETIC_PARAMS;

test('with the neighbour off, the error is the day plus the cost of decoupling', () => {
  for (const settings of every().filter(({ level }) => level === 'off')) {
    expect(flipRate(settings)).toBeCloseTo(P.F_DAY_TYPICAL + (settings.decoupling ? P.DD_COST : 0), 12);
  }
});

test('an omitted day uses the configured typical baseline and an explicit zero overrides it', () => {
  const params = { ...P, F_DAY_TYPICAL: 0.09 };
  expect(flipRate(base, undefined, params)).toBe(0.09);
  expect(flipRate(base, 0, params)).toBe(0);
});

test('running at different times removes the neighbour for every level, gap and decoupling setting', () => {
  for (const settings of every().filter(({ separateTimes }) => separateTimes)) expect(attackRate(settings)).toBe(0);
});

test('more unused qubits never let more of the neighbour through', () => {
  for (const level of levels) {
    for (const decoupling of [false, true]) {
      const [g0, g1, g2] = gaps.map(gap => attackRate({ ...base, level, gap, decoupling }));
      if (level === 'off') expect([g0, g1, g2]).toEqual([0, 0, 0]);
      else expect(g0).toBeGreaterThan(g1 ?? Infinity);
      expect(g1).toBeGreaterThanOrEqual(g2 ?? Infinity);
    }
  }
});

test('decoupling scales the neighbour by one minus its reduction', () => {
  for (const settings of every().filter(({ decoupling }) => !decoupling)) {
    expect(attackRate({ ...settings, decoupling: true })).toBeCloseTo((1 - P.DD_REDUCTION) * attackRate(settings), 12);
  }
});

test('the error per bit stays within 0 and 0.5, also for extreme parameters', () => {
  const extreme: Params[] = [
    { ...P, F_ATTACK: 10, DD_COST: 5 },
    { ...P, F_ATTACK: -10, DD_COST: -5, DD_REDUCTION: -3 },
  ];
  for (const params of extreme) {
    for (const settings of every()) {
      for (const day of [-1, 0, 0.04, 2]) {
        const f = flipRate(settings, day, params);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThanOrEqual(0.5);
      }
    }
  }
});

test('the correct rates match the reference table of the specification', () => {
  const heavy: Settings = { ...base, level: 'heavy' };
  const rows: [Settings, number, number][] = [
    [base, P.F_DAY_TYPICAL, 88.5],
    [base, 0.02, 94.1],
    [base, 0.06, 83.1],
    [heavy, P.F_DAY_TYPICAL, 68.1],
    [{ ...base, level: 'light' }, P.F_DAY_TYPICAL, 77.9],
    [{ ...heavy, gap: 1 }, P.F_DAY_TYPICAL, 85.2],
    [{ ...heavy, decoupling: true }, P.F_DAY_TYPICAL, 79.1],
    [{ ...heavy, gap: 2 }, P.F_DAY_TYPICAL, 88.5],
    [{ ...heavy, separateTimes: true }, P.F_DAY_TYPICAL, 88.5],
  ];
  for (const [settings, day, expected] of rows) {
    expect(Math.abs(100 * correctRate(flipRate(settings, day)) - expected)).toBeLessThanOrEqual(0.05);
  }
});

test('sampled answers agree with the model within four standard deviations and count every shot', () => {
  const shots = 100_000;
  for (const settings of [base, { ...base, level: 'heavy' as const }]) {
    const f = flipRate(settings);
    const counts = sample(seededRandom(42), f, shots);
    expect(counts).toHaveLength(outcomes.length);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(shots);
    const p = correctRate(f);
    expect(Math.abs(correctShare(counts) - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / shots));
  }
  expect(sample(seededRandom(1), 0, 50)[outcomes.indexOf(answer)]).toBe(50);
});

test('a fixed seed gives the same answers', () => {
  const f = flipRate({ ...base, level: 'light' });
  expect(sample(seededRandom(7), f)).toEqual(sample(seededRandom(7), f));
});

test('each round has the neighbour in exactly one run, A or B about equally often', () => {
  const random = seededRandom(11);
  const settings: Settings = { ...base, level: 'heavy', decoupling: true };
  const rounds = 10_000;
  let inA = 0;
  for (let i = 0; i < rounds; i++) {
    const round = playRound(random, settings, { ...P, SHOTS: 1 });
    if (round.kind !== 'challenge') throw new Error('Expected a scored round');
    const { runs, neighbour } = round;
    for (const [i, run] of runs.entries()) {
      expect(run.day).toBeGreaterThanOrEqual(P.F_DAY_RANGE[0]);
      expect(run.day).toBeLessThanOrEqual(P.F_DAY_RANGE[1]);
      // Both runs get the same defences, so only the neighbour differs.
      expect(run.f).toBeCloseTo(flipRate(i === neighbour ? settings : { ...settings, level: 'off' }, run.day), 12);
    }
    if (neighbour === 0) inA++;
  }
  expect(Math.abs(inA / rounds - 0.5)).toBeLessThan(4 * Math.sqrt(0.25 / rounds));
});

test('the cost counters follow the defences', () => {
  for (const settings of every()) {
    expect(costs(settings)).toEqual({
      usable: P.QUBITS_TOTAL - settings.gap,
      total: P.QUBITS_TOTAL,
      wait: settings.separateTimes ? 2 : 1,
      extraOperations: settings.decoupling,
    });
  }
});

test('the expectation shown after a guess is the one the run without the neighbour was drawn from', () => {
  const random = seededRandom(5);
  for (const settings of every().filter(({ level }) => level !== 'off')) {
    const round = playRound(random, settings);
    expect(round.kind).toBe(attackRate(settings) === 0 ? 'comparison' : 'challenge');
    for (const [i, run] of round.runs.entries()) {
      const { rate, spread } = expectedWithoutNeighbour(settings, run.day);
      if (round.kind === 'comparison' || i !== round.neighbour) expect(rate).toBeCloseTo(correctRate(run.f), 12);
      expect(spread).toBeCloseTo(2 * Math.sqrt((rate * (1 - rate)) / P.SHOTS), 12);
    }
  }
  // Decoupling's own cost belongs in the expectation: without it the expectation is too high.
  const day = 0.05;
  expect(expectedWithoutNeighbour({ ...base, decoupling: true }, day).rate).toBeCloseTo(correctRate(day + P.DD_COST), 12);
  expect(expectedWithoutNeighbour({ ...base, decoupling: true }, day).rate).toBeLessThan(correctRate(day));
});

test('the settings are described in words for the game', () => {
  expect(describeSettings(base)).toBe('Neighbour off, no mitigations');
  expect(describeSettings({ ...base, level: 'heavy', gap: 1 })).toBe('Heavy neighbour, 1 empty qubit');
  expect(describeSettings({ level: 'light', gap: 2, separateTimes: true, decoupling: true }))
    .toBe('Light neighbour, 2 empty qubits, run at different times, dynamical decoupling');
});

async function playableDemo() {
  const container = await AstroContainer.create();
  const { document } = parseHTML(await container.renderToString(NoisyNeighboursDemo));
  const demo = document.querySelector<HTMLElement>('.neighbour-demo')!;
  bindNeighbourControls(demo, seededRandom(7));
  return {
    button: (selector: string) => demo.querySelector<HTMLButtonElement>(selector)!,
    text: (selector: string) => demo.querySelector(selector)!.textContent,
  };
}

test('the main chart waits for Run and still resamples on a settings change and Run again', async () => {
  const { button, text } = await playableDemo();
  const chart = '[data-histogram="main"] [data-share]';
  const random = seededRandom(7);
  const settings: Settings = { ...base, level: 'light' };
  const expected = (s: Settings) => `Correct: ${(100 * correctShare(sample(random, flipRate(s)))).toFixed(1)}%`;
  button('[data-level="light"]').click();
  expect(text(chart)).toBe('');
  button('[data-run]').click();
  expect(text(chart)).toBe(expected(settings));
  button('[data-gap="1"]').click();
  expect(text(chart)).toBe(expected({ ...settings, gap: 1 }));
  expect(text('[data-cost="usable"]')).toBe('8 of 9');
  button('[data-run]').click();
  expect(text(chart)).toBe(expected({ ...settings, gap: 1 }));
});

test('changing the live settings leaves the displayed round and its guess intact', async () => {
  const { button, text } = await playableDemo();
  button('[data-level="heavy"]').click();
  button('[data-round]').click();
  const chart = '[data-histogram="a"] [data-share]';
  const result = text(chart);
  expect(result).toMatch(/Correct:/);
  button('[data-level="off"]').click();
  expect(button('[data-round]').disabled).toBe(true);
  expect(text('[data-game-settings]')).toBe('This round: Heavy neighbour, no mitigations.');
  expect(text(chart)).toBe(result);
  expect(text('[data-histogram="a"] [data-day]')).toBe('');
  button('[data-guess="0"]').click();
  const score = text('[data-score]');
  expect(score).toMatch(/of 1\./);
  expect(text('[data-reveal]')).toContain('had the noisy neighbour');
  button('[data-guess="1"]').click();
  expect(text('[data-score]')).toBe(score);
});

test.each([
  ['[data-gap="2"]', '[data-gap="0"]'],
  ['[data-toggle="separateTimes"]', '[data-toggle="separateTimes"]'],
])('fully mitigated rounds show both days without awarding a point: %s', async (mitigation, undo) => {
  const { button, text } = await playableDemo();
  button('[data-level="light"]').click();
  button(mitigation).click();
  button('[data-round]').click();
  expect(text('.neighbour-game-intro')).toContain('not scored');
  for (const name of ['a', 'b']) {
    expect(text(`[data-histogram="${name}"] [data-day]`)).toContain('Baseline');
    expect(text(`[data-histogram="${name}"] [data-share]`)).toContain('Correct:');
  }
  expect(button('[data-guess="0"]').disabled).toBe(true);
  button('[data-guess="0"]').click();
  expect(text('[data-score]')).toBe('');
  button(undo).click();
  button('[data-round]').click();
  expect(button('[data-guess="0"]').disabled).toBe(false);
  expect(text('.neighbour-game-intro')).not.toContain('not scored');
  expect(text('[data-histogram="b"] [data-day]')).toBe('');
});

test('the game points back to the neighbour control instead of repeating it', async () => {
  const container = await AstroContainer.create();
  const { document } = parseHTML(await container.renderToString(NoisyNeighboursDemo));
  const game = document.querySelector('.neighbour-game');
  expect(game?.querySelector('[data-level]')).toBeNull();
  expect(game?.querySelector('[data-game-settings]')).not.toBeNull();
  const goto = game?.querySelector('[data-goto]');
  expect(goto?.localName).toBe('button');
  // A fragment has no body, so the target is looked up by selector, as everything else here is.
  const target = document.querySelector(`#${goto?.getAttribute('aria-controls') ?? 'missing'}`);
  expect([...(target?.querySelectorAll('[data-level]') ?? [])].map(button => button.getAttribute('data-level'))).toEqual(['off', 'light', 'heavy']);
});

test('the demo renders its controls, a closed explanation and the made-up-numbers label', async () => {
  const container = await AstroContainer.create();
  const { document } = parseHTML(await container.renderToString(NoisyNeighboursDemo));
  expect([...document.querySelectorAll('[data-level]')].map(button => button.getAttribute('data-level'))).toEqual(['off', 'light', 'heavy']);
  expect([...document.querySelectorAll('[data-gap]')].map(button => button.getAttribute('data-gap'))).toEqual(['0', '1', '2']);
  expect([...document.querySelectorAll('[data-toggle]')].map(button => button.getAttribute('data-toggle'))).toEqual(['separateTimes', 'decoupling']);
  expect(document.querySelectorAll('[data-qubit]')).toHaveLength(P.QUBITS_TOTAL);
  expect(document.querySelectorAll('[data-coupler]')).toHaveLength(P.QUBITS_TOTAL - 1);
  const mitigations = document.querySelector('[data-mitigations]');
  expect(mitigations?.querySelectorAll('[data-gap]')).toHaveLength(3);
  expect(mitigations?.querySelectorAll('[data-toggle]')).toHaveLength(2);
  expect(document.querySelectorAll('[data-histogram]')).toHaveLength(3);
  expect(document.querySelector('[data-about]')?.hasAttribute('hidden')).toBe(true);
  // The component renders as a fragment with no <body>, so the note is found by its own element.
  expect(document.querySelector('.neighbour-note')?.textContent?.trim()).toBe('Simplified model with made-up numbers.');
});

test('the demo stays within its scope: no phase, Bloch, tomography or quiet-neighbour content', async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(NoisyNeighboursDemo);
  expect(html).not.toMatch(/phase|bloch|tomograph|basis/i);
  expect(html).not.toMatch(/data-level="(idle|quiet)"|idle neighbour|quiet neighbour/i);
});
