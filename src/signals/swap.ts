/** Puts new values in the open page, without any movement of their own. */

export const aside = () => document.querySelector<HTMLElement>('.aside')!;

/**
 * The cover is turned over, to the artist's picture: src/signals/flip.ts. It is `data-flipped` on
 * `.aside`, which the styles of src/components/Signals.astro go by.
 */
export const flipped = () => aside().dataset['flipped'] !== undefined;
/** Turns the cover back to the front. */
export function unflip() {
  delete aside().dataset['flipped'];
  pressTurn();
}
/** Turns the cover over, or back. */
export function toggleFlip() {
  if (flipped()) return unflip();
  aside().dataset['flipped'] = '';
  pressTurn();
}
/** The button that turns the cover over for the keyboard says which side shows. */
const pressTurn = () => aside().querySelector('.turn')?.setAttribute('aria-pressed', String(flipped()));

export function put(part: '.bird' | '.record' | '.music', next: HTMLElement) {
  const now = aside().querySelector<HTMLElement>(part);
  const then = next.querySelector<HTMLElement>(part);
  if (!then) now?.remove();
  else if (now) patch(now, then);
  // A screen reader meets the bird before the music, also when it turns up later.
  // Not after() or append(): the Worker's own types, checked along with these, have other ones.
  else aside().insertBefore(then, part === '.bird' ? aside().querySelector('picture')!.nextSibling : null);
}

/** Everything that moves on the beat. */
const onTheBeat = () =>
  document
    .getAnimations()
    .filter((animation) => animation instanceof CSSAnimation && /(bump|ring|nod)$/.test(animation.animationName));

/**
 * Starts the beat anew at `moment`, on the page's clock. The tempo is that of the music, so a visitor
 * who taps along brings the page in step with it.
 */
export function beatFrom(moment: number) {
  for (const animation of onTheBeat()) animation.startTime = moment;
}

/** What turned up later, such as a new bird, moves on the same beat as the record. */
export function keepTime() {
  const beats = onTheBeat();
  // One that only starts now has no start time yet, and then they all start together.
  const start = beats.find((animation) => animation.startTime !== null)?.startTime;
  if (start == null) return;
  for (const animation of beats) animation.startTime = start;
}

/** Changes only what differs, so that focus stays on a link and a record keeps its place. */
function patch(now: Element, next: Element) {
  // What the visitor turned or pressed by hand keeps its own attributes.
  if (!now.matches('[data-by-hand], .peek, .turn')) {
    for (const { name } of [...now.attributes]) {
      // The `style` of the cover and its back is the lean towards a mouse: src/signals/touches.ts.
      if (!next.hasAttribute(name) && !(name === 'style' && now.matches('.cover, .artist'))) now.removeAttribute(name);
    }
    for (const { name, value } of next.attributes) {
      if (now.getAttribute(name) !== value) now.setAttribute(name, value);
    }
  }

  const children = [...now.children];
  const wanted = [...next.children];
  if (!children.length || !wanted.length) {
    if (children.length || wanted.length || now.textContent !== next.textContent) now.replaceChildren(...next.childNodes);
    return;
  }
  // An element that stays is patched where it is, also when one beside it comes or goes.
  let at = 0;
  for (const child of wanted) {
    const match = children.findIndex((other, index) => index >= at && other.tagName === child.tagName);
    if (match === -1) {
      now.insertBefore(child, children[at] ?? null);
      continue;
    }
    for (const gone of children.slice(at, match)) gone.remove();
    patch(children[match]!, child);
    at = match + 1;
  }
  for (const gone of children.slice(at)) gone.remove();
}
