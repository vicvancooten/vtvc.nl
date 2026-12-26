/**
 * Small rewards for curious visitors: the bird hops and chirps, the record with Lately peeks out of
 * its sleeve, and a playing record can be spun by hand.
 *
 * Everything listens on `.aside`, so that it also works for what turns up in an open page.
 */

import { lively, reduced } from './motion.ts';
import { aside as findAside } from './swap.ts';

const aside = findAside();

/** What the latest press came from: a mouse, a finger or a pen. */
let pointer = '';
aside.addEventListener('pointerdown', (event) => (pointer = event.pointerType));

function hop(icon: Element) {
  if (reduced()) return;
  icon.animate(
    [
      { translate: '0 0', rotate: '0deg' },
      { translate: '0 -11px', rotate: '-10deg', offset: 0.3 },
      { translate: '0 0', rotate: '0deg', offset: 0.55 },
      { translate: '0 -5px', offset: 0.75 },
      { translate: '0 0' },
    ],
    { duration: 600, easing: 'ease-out' },
  );
}

/** Two quick calls: the beak opens and three short strokes shoot out, twice. */
function chirp(bird: Element) {
  const strokes = bird.querySelector('.chirps')!;
  for (const animation of bird.getAnimations({ subtree: true })) {
    if ((animation.effect as KeyframeEffect).target === strokes) animation.cancel();
  }
  if (reduced()) {
    strokes.animate([{ opacity: 1 }, { opacity: 1 }], 700);
    return;
  }
  for (const delay of [0, 230]) {
    for (const [half, angle] of [
      ['.up', -24],
      ['.down', 28],
    ] as const) {
      bird
        .querySelector(`.beak${half}`)!
        .animate(
          [
            { rotate: '0deg' },
            { rotate: `${angle}deg`, offset: 0.35 },
            { rotate: `${angle}deg`, offset: 0.6 },
            { rotate: '0deg' },
          ],
          { duration: 180, delay },
        );
    }
    strokes.animate(
      [
        { opacity: 0, scale: 0.75 },
        { opacity: 1, scale: 1, offset: 0.4 },
        { opacity: 0, scale: 1.3 },
      ],
      { duration: 210, delay, easing: 'ease-out' },
    );
  }
}

/** A new bird hops in from above, and its name rises in. */
export function arrive(bird: Element) {
  if (reduced()) return;
  bird.querySelector('.icon')!.animate(
    [
      { translate: '-26px -18px', opacity: 0 },
      { translate: '0 0', opacity: 1, offset: 0.6 },
      { translate: '0 -5px', offset: 0.8 },
      { translate: '0 0' },
    ],
    { duration: 700, easing: 'ease-out' },
  );
  bird.querySelector('b')!.animate(
    [
      { translate: '0 10px', opacity: 0 },
      { translate: '0 0', opacity: 1 },
    ],
    { duration: 500, delay: 200, easing: lively, fill: 'backwards' },
  );
}

const target = (event: Event, selector: string) => (event.target as Element).closest(selector);

aside.addEventListener('pointerover', (event) => {
  const button = target(event, '.chirp');
  if (!button || event.pointerType !== 'mouse' || button.contains(event.relatedTarget as Node | null)) return;
  hop(button.querySelector('.icon')!);
});

aside.addEventListener('click', (event) => {
  const button = target(event, '.chirp');
  if (button) {
    // A tap has no hover before it, so it hops first. A click from the keyboard counts no presses.
    if (event.detail && pointer !== 'mouse' && !reduced()) {
      hop(button.querySelector('.icon')!);
      window.setTimeout(chirp, 450, button);
    } else chirp(button);
  }
  // With a mouse, pointing at the record is enough, which the style sheet does. A click from the
  // keyboard counts no presses.
  const record = target(event, '.record.lately');
  if (record && (!event.detail || pointer !== 'mouse')) {
    const peek = record.querySelector('.peek')!;
    peek.setAttribute('aria-pressed', String(peek.getAttribute('aria-pressed') !== 'true'));
  }
});

/*
 * Spinning by hand: the record turns along with the pointer, and coasts when let go. It turns on a
 * layer of its own, so the record's own turning carries on underneath.
 */
/** The pointer that holds the record, and the record it holds. */
let holding: { on: Element; id: number; at: number; time: number; speed: number } | undefined;
let coasting = 0;

/** Where the pointer is, in degrees around the middle of the record. */
function around(vinyl: Element, event: PointerEvent) {
  const box = vinyl.getBoundingClientRect();
  return (
    (Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) * 180) / Math.PI
  );
}

/** Turns on from where this record is: one that comes back later starts anew. */
function turn(vinyl: Element, degrees: number) {
  const { style } = vinyl.querySelector<HTMLElement>('.hand')!;
  style.rotate = `${(Number.parseFloat(style.rotate) || 0) + degrees}deg`;
}

aside.addEventListener('pointerdown', (event) => {
  const vinyl = target(event, '.now-playing .vinyl');
  // A record that went away while held can't be let go, and holds nothing.
  if (!vinyl || holding?.on.isConnected || event.button !== 0) return;
  // Dragging must not select the text around it.
  event.preventDefault();
  cancelAnimationFrame(coasting);
  vinyl.setPointerCapture(event.pointerId);
  holding = { on: vinyl, id: event.pointerId, at: around(vinyl, event), time: event.timeStamp, speed: 0 };
});

aside.addEventListener('pointermove', (event) => {
  const vinyl = target(event, '.now-playing .vinyl');
  if (!vinyl || holding?.on !== vinyl || holding.id !== event.pointerId) return;
  const at = around(vinyl, event);
  // The short way round, also across the point where the angle jumps from 180 to -180.
  const degrees = ((at - holding.at + 540) % 360) - 180;
  turn(vinyl, degrees);
  holding.speed = degrees / Math.max(1, event.timeStamp - holding.time);
  holding.at = at;
  holding.time = event.timeStamp;
});

function release(event: PointerEvent) {
  if (holding?.id !== event.pointerId) return;
  let { speed } = holding;
  // Held still before letting go.
  const still = event.timeStamp - holding.time > 80;
  holding = undefined;
  const vinyl = target(event, '.vinyl');
  if (!vinyl || still || reduced()) return;

  let before = performance.now();
  const coast = (now: number) => {
    const passed = Math.max(0, now - before);
    before = now;
    turn(vinyl, speed * passed);
    speed *= Math.exp(-passed / 700);
    // The music may stop, or the Record go away, while it still turns.
    if (Math.abs(speed) > 0.02 && vinyl.closest('.now-playing')) coasting = requestAnimationFrame(coast);
  };
  coasting = requestAnimationFrame(coast);
}

// Also when the browser takes the pointer away.
aside.addEventListener('pointerup', release);
aside.addEventListener('pointercancel', release);
aside.addEventListener('lostpointercapture', release);
