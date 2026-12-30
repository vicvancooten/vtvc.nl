/**
 * Moves an open page from one Record to the next. The next song, and music starting, is one lively
 * move; the change to Lately is calm; anything else, and everything with reduced motion, just swaps.
 *
 * While the script moves the record, `data-record` on `.aside`, which no new values touch, says where
 * it belongs: `arriving` and `in` its sleeve, or `out` where its Record has it. The movement and the
 * fading colour are scripted, because a CSS transition is now and then skipped just after the page
 * has loaded.
 */
import { lively, reduced } from './motion.ts';
import { aside, flipped, keepTime, put, unflip } from './swap.ts';

/** How the record goes into its sleeve: quickly before the next song, calmly before Lately. */
const whip = { duration: 300, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)' };
const calm = { duration: 800, easing: 'cubic-bezier(0.3, 0.8, 0.2, 1)' };

/** The newest values, while the record is on its way into its sleeve. */
let waiting: HTMLElement | undefined;
/** The record coming out by itself after the first load. */
let arrival: number | undefined;
/** The colours of the page, and of the browser's bars. */
interface Colours {
  tint?: string | undefined;
  strength?: string | undefined;
  themeLight?: string | undefined;
  themeDark?: string | undefined;
}

/** The colours the page was last painted with. */
let painted: Colours = {};
/** The colours of the cover, which the page has while the cover is not flipped. */
let covered: Colours | undefined;

/** What the page is on its first load: the cover's colours, as the server painted them. */
function firstColours(): Colours {
  const { style } = document.body;
  const bar = (scheme: string) =>
    document.querySelector<HTMLMetaElement>(`meta[name="theme-color"][media*="${scheme}"]`)?.content;
  return {
    tint: style.getPropertyValue('--tint') || undefined,
    strength: style.getPropertyValue('--strength') || undefined,
    themeLight: bar('light'),
    themeDark: bar('dark'),
  };
}

/** The colours that go with `record`: the artist's picture while the cover is flipped, else the cover's. */
function coloursOf(cover: Colours, record: Element | null | undefined): Colours {
  const own = (record as HTMLElement | null | undefined)?.dataset;
  if (!flipped() || !own?.['artistTint']) return cover;
  return {
    tint: own['artistTint'],
    strength: own['artistStrength'],
    themeLight: own['artistThemeLight'],
    themeDark: own['artistThemeDark'],
  };
}

/** The page fades to the colours of the picture that is showing, as it does for a new song. */
export function recolour() {
  covered ??= firstColours();
  // A sweep still under way shows the old colour, and the page would jump from it when it ends.
  endSweep();
  colour(coloursOf(covered, aside().querySelector('.record')));
  colourBars();
}
/** The next frame in which the bars follow a fading background. */
let following = 0;

/** Puts a record that peeks out on request back: see src/signals/touches.ts. */
const endPeek = () => aside().querySelector('.peek')?.setAttribute('aria-pressed', 'false');

/** Nobody wants to, or can, see anything move. */
const unmoved = () => reduced() || document.hidden;

/** While music plays, the page starts with the record in its sleeve, and it comes out. */
export function letOut() {
  if (aside().dataset['record'] !== 'arriving' || reduced()) return;
  arrival = window.setTimeout(() => {
    spring();
    keepTime();
  }, 500);
}

/** Shows the Record of `next`, whose cover has been loaded. */
export function changeRecord(next: HTMLElement) {
  // The record is still going in, and comes out with whatever is newest then.
  if (waiting) {
    waiting = next;
    return;
  }

  const move = moveTo(next);
  // Right away, so that the cover turns back while the record goes in.
  showCover(next);
  if (move === 'swap') {
    // Without a record there is nothing left to let out.
    if (!next.querySelector('.record')) stopMoving();
    return swapAtOnce(next);
  }

  window.clearTimeout(arrival);
  if (unmoved()) {
    stopMoving();
    return swapAtOnce(next);
  }

  waiting = next;
  // A record that peeks out goes in with the rest.
  if (move === 'song') endPeek();
  const going = slide('in', move === 'song' ? whip : calm);
  // The cover cuts once the record is in, however long this screen takes to get it there.
  if (going) void going.finished.then(cut, cut);
  else cut();
}

/** Leaves the record where its Record has it, also one that was still to come out. */
function stopMoving() {
  window.clearTimeout(arrival);
  delete aside().dataset['record'];
}

/** Puts the record where `place` has it, sliding there from where it is now. */
function slide(place: 'in' | 'out', how: KeyframeAnimationOptions) {
  const vinyl = aside().querySelector('.vinyl');
  const from = vinyl && getComputedStyle(vinyl).transform;
  vinyl?.getAnimations().forEach((animation) => animation.cancel());
  aside().dataset['record'] = place;
  return from ? vinyl.animate([{ transform: from, offset: 0 }], how) : undefined;
}

/** The record is in its sleeve: the cover cuts. */
function cut() {
  const next = waiting!;
  waiting = undefined;

  if (unmoved() || moveTo(next) !== 'song') {
    stopMoving();
    return swapAtOnce(next);
  }

  const before = getComputedStyle(document.body).backgroundColor;
  swap(next);
  sweep(before);
  spring();
  aside()
    .querySelector('.music .text')
    ?.animate(
      [
        { transform: 'translateY(14px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 500, easing: lively },
    );
  keepTime();
}

const coverOf = (record: Element | null) => record?.querySelector('.cover')?.getAttribute('src');

function moveTo(next: HTMLElement) {
  const now = aside().querySelector('.record');
  const then = next.querySelector('.record');
  const playing = now?.classList.contains('now-playing');

  if (then?.classList.contains('now-playing')) return playing && coverOf(now) === coverOf(then) ? 'swap' : 'song';
  return then && playing ? 'lately' : 'swap';
}

const linkOf = (values: Element) => values.querySelector('.music .link')?.getAttribute('href');

/**
 * A new song or album shows its cover again, and so does one without a picture of the artist, which
 * has no back to show. Other new values leave the cover as it is.
 */
function showCover(next: HTMLElement) {
  const record = next.querySelector('.record');
  const same = linkOf(aside()) === linkOf(next) && coverOf(aside().querySelector('.record')) === coverOf(record);
  if (!same || !record?.querySelector('.artist')) unflip();
}

function swap(next: HTMLElement) {
  // Again, because a swipe may have turned the cover while the record went in.
  showCover(next);
  // Music ends a peek, so that Lately starts again with the record inside.
  if (next.querySelector('.now-playing')) endPeek();
  put('.record', next);
  put('.music', next);
  paint(next);
  keepTime();
}

/** Takes on the tempo and the colour that go with `next`. Text and shapes fade to the colour. */
function paint(next: HTMLElement) {
  covered = coverColoursOf(next);
  const { style } = document.body;
  if (next.dataset['beat']) style.setProperty('--beat', next.dataset['beat']);
  else style.removeProperty('--beat');
  colour(coloursOf(covered, next.querySelector('.record')));
}

const coverColoursOf = ({ dataset }: HTMLElement): Colours => ({
  tint: dataset['tint'],
  strength: dataset['strength'],
  themeLight: dataset['themeLight'],
  themeDark: dataset['themeDark'],
});

/** Fades the page to these colours. */
function colour(to: Colours) {
  painted = to;
  const { body } = document;
  const read = (name: string) => getComputedStyle(body).getPropertyValue(name);
  const from = { '--tint': read('--tint'), '--strength': read('--strength') };
  body.getAnimations().forEach((animation) => animation.cancel());
  const values = { tint: to.tint, strength: to.strength };
  for (const [name, value] of Object.entries(values)) {
    if (value) body.style.setProperty(`--${name}`, value);
    else body.style.removeProperty(`--${name}`);
  }
  if (!unmoved() && (read('--tint') !== from['--tint'] || read('--strength') !== from['--strength'])) {
    // The last frame may come before the fade has ended.
    body.animate([{ ...from, offset: 0 }], { duration: 600 }).onfinish = colourBars;
  }
}

/** A swap without a sweep, which also ends one that is still under way in an older colour. */
function swapAtOnce(next: HTMLElement) {
  const { style } = document.body;
  showCover(next);
  const wanted = coloursOf(coverColoursOf(next), next.querySelector('.record'));
  const differs = (['tint', 'strength'] as const).some((name) => (wanted[name] ?? '') !== style.getPropertyValue(`--${name}`));
  if (differs) endSweep();
  swap(next);
  colourBars();
}

/**
 * Gives the browser's bars the page's background, frame by frame while it fades. A sweep still shows
 * the old colour, so its end comes here again.
 */
function colourBars() {
  cancelAnimationFrame(following);
  if (document.querySelector('.wash')) return;
  const { body } = document;
  const fading = body.getAnimations().length > 0;
  for (const [scheme, barColour] of [
    ['light', painted.themeLight],
    ['dark', painted.themeDark],
  ]) {
    const meta = document.querySelector<HTMLMetaElement>(`meta[name="theme-color"][media*="${scheme}"]`);
    if (!meta || !barColour) continue;
    // Halfway through a fade, only the style sheet knows the colour, and only for the scheme in use.
    meta.content = fading && matchMedia(meta.media).matches ? getComputedStyle(body).backgroundColor : barColour;
  }
  if (fading) following = requestAnimationFrame(colourBars);
}

/** The record springs out with a fast spin, a thick ring leaves it and the note hops. */
function spring() {
  const find = (selector: string) => aside().querySelector(selector);
  const coming = slide('out', { duration: 700, easing: 'cubic-bezier(0.25, 1.75, 0.4, 1)' });
  // Nothing left to move, so the page is itself again.
  if (coming) coming.onfinish = () => delete aside().dataset['record'];

  // Added to the turning it does anyway.
  find('.disc')?.animate([{ transform: 'rotate(-900deg)' }, { transform: 'rotate(0deg)' }], {
    duration: 1100,
    easing: lively,
    composite: 'add',
  });
  find('.burst')?.animate(
    [
      { transform: 'scale(0.3)', opacity: 0.9 },
      { transform: 'scale(1.15)', opacity: 0 },
    ],
    { duration: 900, easing: lively },
  );
  find('.music .icon')?.animate(
    [{ transform: 'none' }, { transform: 'scale(1.45) rotate(-12deg)', offset: 0.35 }, { transform: 'none' }],
    { duration: 600, easing: lively },
  );
}

/** The new colour grows out of the record over the old one, which stays put until it is covered. */
function sweep(before: string) {
  const sleeve = aside().querySelector('.cover')!.getBoundingClientRect();
  const x = sleeve.left + sleeve.width / 2;
  const y = sleeve.top + sleeve.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

  const wash = document.createElement('div');
  wash.className = 'wash';
  wash.dataset['testid'] = 'sweep';
  wash.setAttribute('aria-hidden', 'true');
  wash.style.cssText = `left: ${x - radius}px; top: ${y - radius}px; width: ${radius * 2}px; height: ${radius * 2}px`;
  for (const name of ['--tint', '--strength']) {
    wash.style.setProperty(name, document.body.style.getPropertyValue(name) || 'initial');
  }

  document.body.style.backgroundColor = before;
  document.body.appendChild(wash);
  wash.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], {
    duration: 750,
    easing: 'cubic-bezier(0.3, 0.1, 0.2, 1)',
    fill: 'forwards',
  }).onfinish = () => {
    // A newer sweep lies on top of this one, and ends both.
    if ([...document.querySelectorAll('.wash')].at(-1) !== wash) return;
    endSweep();
    colourBars();
  };
}

function endSweep() {
  document.querySelectorAll('.wash').forEach((wash) => wash.remove());
  document.body.style.backgroundColor = '';
}
