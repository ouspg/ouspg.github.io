/**
 * A toy model of a program that shares a quantum chip with another user's program. It is phenomenological: the
 * neighbour's gates add errors to the result, and nothing is said about the physical mechanism. Every number is
 * invented for illustration and none is measured on any device.
 */
export const SYNTHETIC_PARAMS = {
  // All values are invented for illustration. None are measured on any device.
  SHOTS: 1000,
  /** The baseline error per output bit on a typical day, used in the main view. */
  F_DAY_TYPICAL: 0.04,
  /** The range of baseline error per output bit, drawn uniformly for each day in the game. */
  F_DAY_RANGE: [0.02, 0.06],
  /** The error per output bit that a heavy neighbour adds with no defences. */
  F_ATTACK: 0.08,
  LEVEL_LIGHT: 0.5,
  /** How much of the neighbour's effect remains with 0, 1 or 2 unused qubits between the programs. */
  K_GAP: [1.0, 0.15, 0.0],
  DD_REDUCTION: 0.6,
  DD_COST: 0.003,
  QUBITS_TOTAL: 9,
  BLOCK_SIZE: 3,
} as const;

export type Params = {
  SHOTS: number;
  F_DAY_TYPICAL: number;
  F_DAY_RANGE: readonly [number, number];
  F_ATTACK: number;
  LEVEL_LIGHT: number;
  K_GAP: readonly [number, number, number];
  DD_REDUCTION: number;
  DD_COST: number;
  QUBITS_TOTAL: number;
  BLOCK_SIZE: number;
};

export const levels = ['off', 'light', 'heavy'] as const;
export const gaps = [0, 1, 2] as const;
export type Level = (typeof levels)[number];
export type Gap = (typeof gaps)[number];
export type Settings = Readonly<{ level: Level; gap: Gap; separateTimes: boolean; decoupling: boolean }>;

/** The answer the program should always return, and the number of bits in it. */
export const answer = '101';
export const bits = answer.length;
/** Every possible answer, in order, as bit strings. */
export const outcomes = Array.from({ length: 2 ** bits }, (_, i) => i.toString(2).padStart(bits, '0'));
const answerIndex = outcomes.indexOf(answer);

/** A random number generator returning numbers in [0, 1). */
export type Random = () => number;

/** A seedable generator (mulberry32), so a run can be repeated and tested. */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const levelWeight = (level: Level, params: Params) => (level === 'heavy' ? 1 : level === 'light' ? params.LEVEL_LIGHT : 0);

/** The error per output bit that the neighbour adds under the given settings. */
export function attackRate(settings: Settings, params: Params = SYNTHETIC_PARAMS) {
  const overlap = settings.separateTimes ? 0 : 1;
  const reduction = settings.decoupling ? params.DD_REDUCTION : 0;
  return params.F_ATTACK * levelWeight(settings.level, params) * params.K_GAP[settings.gap] * overlap * (1 - reduction);
}

/** The total error per output bit: the day's baseline, the cost of decoupling and the neighbour, within [0, 0.5]. */
export function flipRate(settings: Settings, fDay?: number, params: Params = SYNTHETIC_PARAMS) {
  const cost = settings.decoupling ? params.DD_COST : 0;
  const f = (fDay ?? params.F_DAY_TYPICAL) + cost + attackRate(settings, params);
  return Math.min(0.5, Math.max(0, f));
}

/** The chance that a shot returns the correct answer when each bit flips independently with probability `f`. */
export const correctRate = (f: number) => (1 - f) ** bits;

/** Runs the program `shots` times, each bit of each shot flipping with probability `f`, and counts each answer. */
export function sample(random: Random, f: number, shots: number = SYNTHETIC_PARAMS.SHOTS) {
  const counts = outcomes.map(() => 0);
  for (let shot = 0; shot < shots; shot++) {
    let result = answerIndex;
    for (let bit = 0; bit < bits; bit++) if (random() < f) result ^= 1 << bit;
    counts[result] = (counts[result] ?? 0) + 1;
  }
  return counts;
}

/** The share of shots that returned the correct answer. */
export function correctShare(counts: readonly number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return total ? (counts[answerIndex] ?? 0) / total : 0;
}

/**
 * What a run without the neighbour is expected to give on a day, with the same mitigations as the run that had it, so
 * a mitigation's own cost is included. The spread is two standard deviations of the correct share over `SHOTS` runs:
 * about one round in twenty falls outside it by chance alone.
 */
export function expectedWithoutNeighbour(settings: Settings, day: number, params: Params = SYNTHETIC_PARAMS) {
  const rate = correctRate(flipRate({ ...settings, level: 'off' }, day, params));
  return { rate, spread: 2 * Math.sqrt((rate * (1 - rate)) / params.SHOTS) };
}

/** The settings in words, for the line that says which settings a round of the game uses. */
export function describeSettings(settings: Settings) {
  const level = { off: 'Neighbour off', light: 'Light neighbour', heavy: 'Heavy neighbour' }[settings.level];
  const mitigations = [
    ...(settings.gap ? [`${settings.gap} empty ${settings.gap === 1 ? 'qubit' : 'qubits'}`] : []),
    ...(settings.separateTimes ? ['run at different times'] : []),
    ...(settings.decoupling ? ['dynamical decoupling'] : []),
  ];
  return `${level}, ${mitigations.length ? mitigations.join(', ') : 'no mitigations'}`;
}

/** What the defences cost: qubits nobody can use, how long you wait, and whether extra operations are added. */
export function costs(settings: Settings, params: Params = SYNTHETIC_PARAMS) {
  return {
    usable: params.QUBITS_TOTAL - settings.gap,
    total: params.QUBITS_TOTAL,
    wait: settings.separateTimes ? 2 : 1,
    extraOperations: settings.decoupling,
  };
}

/** A day's baseline error per output bit, drawn uniformly from the configured range. */
export function drawDay(random: Random, params: Params = SYNTHETIC_PARAMS) {
  const [low, high] = params.F_DAY_RANGE;
  return low + (high - low) * random();
}

export type Side = 0 | 1;
type GameRun = Readonly<{ day: number; f: number; counts: readonly number[] }>;
type RunPair = Readonly<{ settings: Settings; runs: readonly [GameRun, GameRun] }>;
export type Challenge = RunPair & { readonly kind: 'challenge'; readonly neighbour: Side };
export type Comparison = RunPair & { readonly kind: 'comparison' };

/**
 * One round of the game: two runs on independently drawn days, exactly one of them, chosen at random, with the
 * neighbour at the current settings. Both runs get the same defences, so a defence's own cost does not give the
 * neighbour away.
 */
export function playRound(random: Random, settings: Settings, params: Params = SYNTHETIC_PARAMS): Challenge | Comparison {
  const neighbour: Side = random() < 0.5 ? 0 : 1;
  const alone: Settings = { ...settings, level: 'off' };
  function simulate(index: Side): GameRun {
    const day = drawDay(random, params);
    const f = flipRate(index === neighbour ? settings : alone, day, params);
    return { day, f, counts: sample(random, f, params.SHOTS) };
  }
  const pair: RunPair = { settings: { ...settings }, runs: [simulate(0), simulate(1)] };
  // Without a change in the flip rate, the histograms carry no information about the assignment.
  const treatment = pair.runs[neighbour];
  return treatment.f === flipRate(alone, treatment.day, params)
    ? { ...pair, kind: 'comparison' }
    : { ...pair, kind: 'challenge', neighbour };
}
