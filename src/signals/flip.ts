/**
 * A swipe or drag across the cover turns it over, to the picture of the artist, and another turns it
 * back; the keyboard has a button for it. The page takes the colour of whichever shows, fading as it
 * does for a new song. A new song or album shows the cover again: src/signals/change.ts.
 *
 * It listens on `.aside`, so that it also works for what turns up in an open page.
 */
import { recolour } from './change.ts';
import { aside as findAside, flipped, toggleFlip } from './swap.ts';

const aside = findAside();

/** How far, sideways, a drag must go to count as a swipe, and how much more than it goes up or down. */
const far = 40;
const mostlySideways = 1.5;

/** The press on the cover or its back, until it ends. */
let press: PointerEvent | undefined;
/** The click that comes after a swipe isn't one. */
let swiped = false;

const onCover = (event: Event) => (event.target as Element).closest('.cover, .artist');

function turnOver() {
  const back = aside.querySelector<HTMLImageElement>('.artist');
  // Without a picture of the artist the cover has no back, and one that hasn't arrived, or can't,
  // would be blank. Turning back to the cover always works.
  if (!flipped() && !(back?.complete && back.naturalWidth)) return;
  toggleFlip();
  recolour();
}

aside.addEventListener('pointerdown', (event) => {
  press = event.button === 0 && onCover(event) ? event : undefined;
  // So that a mouse may let go anywhere, also outside `.aside`.
  if (press) (press.target as Element).setPointerCapture(press.pointerId);
});

aside.addEventListener('pointerup', (event) => {
  if (press?.pointerId !== event.pointerId) return;
  const sideways = event.clientX - press.clientX;
  const upDown = event.clientY - press.clientY;
  press = undefined;
  if (Math.abs(sideways) < far || Math.abs(sideways) < Math.abs(upDown) * mostlySideways) return;
  turnOver();
  swiped = true;
  window.setTimeout(() => (swiped = false), 100);
});

aside.addEventListener('pointercancel', () => (press = undefined));

aside.addEventListener('click', (event) => {
  if ((event.target as Element).closest('.turn')) turnOver();
});

// Before the clicks of src/signals/touches.ts, which a swipe must not tip the cover with.
aside.addEventListener(
  'click',
  (event) => {
    if (!swiped || !onCover(event)) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  },
  true,
);
