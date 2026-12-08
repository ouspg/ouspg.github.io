
/** The browser's name and major version, such as "Chrome 156", to compare results between browsers. */
export function browserName() {
  const agent = navigator.userAgent;
  const found = [['Firefox', /Firefox\/(\d+)/], ['Edge', /Edg\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Chrome', /Chrome\/(\d+)/], ['Safari', /Version\/(\d+)[\d.]* .*Safari/]] as const;
  for (const [name, pattern] of found) {
    const match = agent.match(pattern);
    if (match) return `${name} ${match[1]}`;
  }
  return '';
}

/** A demo's explanation opens from its info button and closes from its own button, with Escape, or by a click elsewhere. */
export function infoCard(demo: HTMLElement | null) {
  const about = demo?.querySelector<HTMLElement>('[data-about]');
  const open = demo?.querySelector<HTMLButtonElement>('[data-about-open]');
  if (!about || !open) return;
  function explain(show: boolean, refocus = false) {
    if (!about || !open) return;
    about.hidden = !show;
    open.setAttribute('aria-expanded', String(show));
    if (refocus) open.focus();
  }
  open.addEventListener('click', () => explain(open.getAttribute('aria-expanded') !== 'true'));
  demo?.querySelector('[data-about-close]')?.addEventListener('click', () => explain(false, true));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !about.hidden) explain(false, about.contains(document.activeElement));
  });
  document.addEventListener('pointerdown', event => {
    const target = event.target;
    if (!about.hidden && target instanceof Node && !about.contains(target) && !open.contains(target)) explain(false);
  });
}
