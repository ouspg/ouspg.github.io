import {
  SYNTHETIC_PARAMS, correctShare, costs, describeSettings, expectedWithoutNeighbour, flipRate, gaps, levels,
  outcomes, playRound, sample, type Challenge, type Comparison, type Random, type Settings, type Side,
} from '../../lib/noisy-neighbours';

type Game =
  | { phase: 'idle' }
  | { phase: 'guessing'; round: Challenge }
  | { phase: 'answered'; round: Challenge; choice: Side }
  | { phase: 'comparison'; round: Comparison };

const sides = [0, 1] as const;
const charts = ['a', 'b'] as const;

export function bindNeighbourControls(demo: HTMLElement, random: Random) {
  const find = <T extends Element>(selector: string) => demo.querySelector<T>(selector);
  const runButton = find<HTMLButtonElement>('[data-run]');
  const hint = find<HTMLElement>('[data-hint]');
  const roundButton = find<HTMLButtonElement>('[data-round]');
  const gotoButton = find<HTMLButtonElement>('[data-goto]');
  const gameSettings = find<HTMLElement>('[data-game-settings]');
  const levelGroup = find<HTMLElement>('#neighbour-level-group');
  const guessButtons = sides.map(side => find<HTMLButtonElement>(`[data-guess="${side}"]`));
  const intro = find<HTMLElement>('.neighbour-game-intro');
  const question = intro?.textContent ?? '';
  const score = find<HTMLElement>('[data-score]');
  const reveal = find<HTMLElement>('[data-reveal]');
  const circles = demo.querySelectorAll<SVGCircleElement>('[data-qubit]');
  const chip = find<SVGSVGElement>('[data-chip]');

  let settings: Settings = { level: 'off', gap: 0, separateTimes: false, decoupling: false };
  const percent = (share: number) => `${(share * 100).toFixed(1)}%`;
  let ran = false;
  let game: Game = { phase: 'idle' };
  let spotted = 0;
  let played = 0;

  /** Bars a share of all shots high, so the correct answer and the wrong ones are on the same scale. */
  function showCounts(name: 'main' | 'a' | 'b', counts: readonly number[]) {
    const histogram = find<HTMLElement>(`[data-histogram="${name}"]`);
    if (!histogram) return;
    const shots = SYNTHETIC_PARAMS.SHOTS;
    outcomes.forEach((outcome, i) => {
      const bar = histogram.querySelector<HTMLElement>(`[data-outcome="${outcome}"]`);
      const count = counts[i] ?? 0;
      bar?.style.setProperty('--share', String(count / shots));
      bar?.setAttribute('title', `${outcome}: ${count.toLocaleString('en-GB')}`);
    });
    const share = histogram.querySelector('[data-share]');
    if (share) share.textContent = `Correct: ${percent(correctShare(counts))}`;
  }

  /** After a guess, the day's baseline under a run's chart, with what that day alone would give, so a bad day without
      the neighbour can be compared with a good day with it. Before a guess it stays hidden: knowing the baseline
      would give the answer away, and a real user does not know it either. */
  function showDay(side: Side, state: Exclude<Game, { phase: 'idle' }>) {
    const note = find<HTMLElement>(`[data-histogram="${charts[side]}"] [data-day]`);
    if (!note) return;
    if (state.phase === 'guessing') {
      note.textContent = '';
      return;
    }
    // The same mitigations as the round, so a mitigation's own cost is in the expectation, and the spread that
    // SHOTS runs give by chance alone.
    const day = state.round.runs[side].day;
    const neighbour = state.phase === 'answered' && state.round.neighbour === side;
    const { rate, spread } = expectedWithoutNeighbour(state.round.settings, day);
    note.textContent = `Baseline ${percent(day)} per bit. Without a neighbour: ${percent(rate)} ± ${(spread * 100).toFixed(1)} expected.`
      + (neighbour ? ' This run had the noisy neighbour.' : '');
  }

  /** The qubits in a row: yours on the left, then the unused gap, the other user's block and the free rest. */
  function showChip() {
    const block = SYNTHETIC_PARAMS.BLOCK_SIZE;
    circles.forEach((circle, i) => {
      const role = i < block ? 'you' : i < block + settings.gap ? 'unused' : i < 2 * block + settings.gap ? 'neighbour' : 'free';
      circle.dataset['role'] = role;
    });
    if (chip) {
      chip.dataset['activity'] = settings.separateTimes ? 'off' : settings.level;
      const label = settings.level === 'off'
        ? 'A row of nine qubits. Yours are on the left. The other user’s program is off.'
        : `A row of nine qubits. Yours are on the left, then ${settings.gap} unused, then the other user’s three${settings.separateTimes ? ', run at a different time' : ''}.`;
      chip.setAttribute('aria-label', label);
    }
  }

  function showCosts() {
    const { usable, total, wait, extraOperations } = costs(settings);
    const set = (name: string, text: string) => {
      const cell = find<HTMLElement>(`[data-cost="${name}"]`);
      if (cell) cell.textContent = text;
    };
    set('usable', `${usable} of ${total}`);
    set('wait', `${wait}x`);
    set('extra', extraOperations ? 'Added' : 'None');
  }

  function run() {
    ran = true;
    showCounts('main', sample(random, flipRate(settings)));
    if (runButton) runButton.textContent = 'Run again';
    if (hint) {
      hint.textContent = settings.level === 'off'
        ? 'A typical day with nobody next to you. Now turn on the other user’s program.'
        : 'The same typical day, with the other user’s program. Try the mitigations and watch their costs.';
    }
  }

  function showGame() {
    const off = settings.level === 'off';
    if (roundButton) roundButton.disabled = off;
    if (gotoButton) gotoButton.hidden = !off;
    if (gameSettings) gameSettings.textContent = game.phase === 'idle'
      ? `Rounds use the settings above: ${describeSettings(settings)}.`
      : `This round: ${describeSettings(game.round.settings)}.`;
    for (const button of guessButtons) if (button) button.disabled = game.phase !== 'guessing';
    if (score) score.textContent = played ? `You spotted ${spotted} of ${played}.` : '';
  }

  function showResult(state: Exclude<Game, { phase: 'idle' }>) {
    for (const side of sides) showDay(side, state);
    if (intro) intro.textContent = state.phase === 'comparison'
      ? 'With these settings the neighbour adds no errors. The two days can still look different. This round is not scored.'
      : question;
    if (reveal) reveal.textContent = state.phase === 'answered'
      ? `${state.choice === state.round.neighbour ? 'Right.' : 'Not this time.'} Run ${state.round.neighbour ? 'B' : 'A'} had the noisy neighbour.`
      : '';
    showGame();
  }

  function newRound() {
    if (settings.level === 'off') return;
    const round = playRound(random, settings);
    game = round.kind === 'challenge' ? { phase: 'guessing', round } : { phase: 'comparison', round };
    for (const side of sides) showCounts(charts[side], round.runs[side].counts);
    showResult(game);
  }

  function guess(choice: Side) {
    if (game.phase !== 'guessing') return;
    const { round } = game;
    game = { phase: 'answered', round, choice };
    played++;
    if (choice === round.neighbour) spotted++;
    showResult(game);
  }

  function showSettings() {
    showChip();
    showCosts();
    showGame();
  }

  function changeSettings(next: Settings) {
    settings = next;
    showSettings();
    if (ran) run();
  }

  function bindChoice<K extends 'level' | 'gap'>(key: K, values: readonly Settings[K][]) {
    const buttons = values.map(value => ({ value, button: find<HTMLButtonElement>(`[data-${key}="${value}"]`) }));
    for (const { value, button } of buttons) {
      button?.addEventListener('click', () => {
        if (settings[key] === value) return;
        for (const other of buttons) other.button?.setAttribute('aria-pressed', String(other.value === value));
        changeSettings({ ...settings, [key]: value });
      });
    }
  }
  bindChoice('level', levels);
  bindChoice('gap', gaps);
  for (const key of ['separateTimes', 'decoupling'] as const) {
    const button = find<HTMLButtonElement>(`[data-toggle="${key}"]`);
    button?.addEventListener('click', () => {
      const on = !settings[key];
      button.setAttribute('aria-pressed', String(on));
      changeSettings({ ...settings, [key]: on });
    });
  }
  // The game has no controls of its own. With the neighbour off, its hint takes you to the control that turns it on,
  // focuses Light and outlines the row for a moment.
  gotoButton?.addEventListener('click', () => {
    if (!levelGroup) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    levelGroup.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    levelGroup.querySelector<HTMLButtonElement>('[data-level="light"]')?.focus({ preventScroll: true });
    levelGroup.removeAttribute('data-flash');
    void levelGroup.offsetWidth;
    levelGroup.setAttribute('data-flash', '');
  });
  levelGroup?.addEventListener('animationend', () => levelGroup?.removeAttribute('data-flash'));
  runButton?.addEventListener('click', run);
  roundButton?.addEventListener('click', newRound);
  for (const side of sides) guessButtons[side]?.addEventListener('click', () => guess(side));

  showSettings();
}
