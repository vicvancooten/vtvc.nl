/**
 * Small rewards for curious visitors: the bird hops and chirps, the photo wobbles, the cover tips
 * and lets out notes, the record with Lately peeks out of its sleeve, and a playing record can be
 * spun by hand, or tapped to set the beat.
 *
 * Everything listens on `.aside`, so that it also works for what turns up in an open page.
 */

import { lively, reduced } from './motion.ts';
import { aside as findAside, beatFrom } from './swap.ts';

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

/** The photo wobbles like jelly, and rings leave it, as around the photo on the CV. */
function wobble(photo: Element) {
  if (reduced()) return;
  photo.animate(
    [
      { scale: '1', rotate: '0deg' },
      { scale: '0.9 0.93', rotate: '0deg', offset: 0.15 },
      { scale: '1.07 1.05', rotate: '-4deg', offset: 0.4 },
      { scale: '0.97 0.98', rotate: '2.5deg', offset: 0.62 },
      { scale: '1.02', rotate: '-1deg', offset: 0.82 },
      { scale: '1', rotate: '0deg' },
    ],
    { duration: 700, easing: 'ease-out' },
  );
  // Outlines rather than shadows, so that what is behind the rings still shows between them.
  for (const [ring, delay] of [
    [photo, 80],
    [photo.parentElement!, 230],
  ] as const) {
    ring.animate(
      [
        { outline: '2px solid var(--icon)', outlineOffset: '0px' },
        { outline: '2px solid transparent', outlineOffset: '28px' },
      ],
      { duration: 800, delay, easing: lively },
    );
  }
}

/** The cover tips away where it was pressed and springs back, and a few notes fly out from there. */
function strum(cover: Element, event: MouseEvent) {
  if (reduced()) return;
  const box = cover.getBoundingClientRect();
  // A click from the keyboard has no place, so it counts as one in the middle.
  const x = event.detail ? event.clientX : box.left + box.width / 2;
  const y = event.detail ? event.clientY : box.top + box.height / 2;
  // From -0.5 to 0.5 across the cover. The record sticks out beside it.
  const across = Math.max(-0.5, Math.min(0.5, (x - box.left) / box.width - 0.5));
  const down = Math.max(-0.5, Math.min(0.5, (y - box.top) / box.height - 0.5));
  const tip = (by: number, scale: number) =>
    `perspective(500px) rotateX(${-down * by}deg) rotateY(${across * by}deg) scale(${scale})`;
  cover.animate(
    [
      { transform: tip(0, 1) },
      { transform: tip(34, 0.93), offset: 0.22 },
      { transform: tip(-14, 1.05), offset: 0.55 },
      { transform: tip(5, 0.99), offset: 0.78 },
      { transform: tip(0, 1) },
    ],
    { duration: 650, easing: 'ease-out' },
  );
  for (const side of [-1, 0, 1]) {
    const note = document.body.appendChild(document.createElement('i'));
    note.className = 'note';
    note.setAttribute('aria-hidden', 'true');
    note.style.left = `${x}px`;
    note.style.top = `${y}px`;
    const drift = side * 34 + (Math.random() - 0.5) * 24;
    const rise = 56 + Math.random() * 30;
    const gone = () => note.remove();
    note.animate(
      [
        { translate: '0 0', rotate: '0deg', scale: '0.4', opacity: 0 },
        { translate: `${drift * 0.6}px ${-rise * 0.7}px`, rotate: `${side * 14}deg`, scale: '1.15', opacity: 1, offset: 0.4 },
        { translate: `${drift}px ${-rise}px`, rotate: `${side * -10}deg`, scale: '0.9', opacity: 0 },
      ],
      { duration: 900, delay: Math.abs(side) * 70, easing: 'ease-out', fill: 'backwards' },
    ).finished.then(gone, gone);
  }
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
  const photo = target(event, 'picture')?.querySelector('img');
  if (photo) wobble(photo);
  // The button that peeks is how the keyboard reaches the cover.
  const cover = target(event, '.cover, .peek')?.closest('.record')?.querySelector('.cover');
  if (cover) strum(cover, event);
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
/**
 * The pointer that holds the record, the record it holds, and the press that took hold of it: when,
 * where, and whether it has been dragged since.
 */
let holding:
  | { on: Element; id: number; at: number; time: number; speed: number; press: PointerEvent; dragged: boolean }
  | undefined;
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
  holding = {
    on: vinyl,
    id: event.pointerId,
    at: around(vinyl, event),
    time: event.timeStamp,
    speed: 0,
    press: event,
    dragged: false,
  };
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
  // Further than a finger wobbles on a tap.
  const { clientX, clientY } = holding.press;
  holding.dragged ||= Math.hypot(event.clientX - clientX, event.clientY - clientY) > 6;
});

function release(event: PointerEvent) {
  if (holding?.id !== event.pointerId) return;
  let { speed } = holding;
  const { press, dragged } = holding;
  // A tap sets the beat, from the moment it came down. Holding the record still does not.
  if (event.type === 'pointerup' && !dragged && event.timeStamp - press.timeStamp < 500) beatFrom(press.timeStamp);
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
