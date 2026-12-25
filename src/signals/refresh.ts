/**
 * Keeps an open page up to date. It asks our own server for the Signals and swaps in what changed,
 * quietly: whatever goes wrong, the page keeps what it shows.
 */
import { arrive } from './touches.ts';

const often = 15_000;
const seldom = 60_000;
const oftenFor = 10 * 60_000;

const opened = Date.now();
/** When the server last answered. */
let answered = 0;
let asking = false;
let timer: number | undefined;

const pace = () => (Date.now() - opened < oftenFor ? often : seldom);

function askIn(wait: number) {
  window.clearTimeout(timer);
  if (!document.hidden) timer = window.setTimeout(ask, wait);
}

async function ask() {
  asking = true;
  try {
    // With the page's own query, which chooses the made-up situation in a preview.
    const response = await fetch(`/signals${location.search}`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return;
    const answer = new DOMParser().parseFromString(await response.text(), 'text/html');
    const signals = answer.querySelector<HTMLElement>('[data-signals]');
    if (!signals) return;
    await show(signals);
    answered = Date.now();
  } catch {
    // Offline or too slow. The next time may go better.
  } finally {
    asking = false;
    askIn(pace());
  }
}

async function show(next: HTMLElement) {
  const aside = document.querySelector('.aside')!;
  // The new cover is loaded before anything of the Record changes. If it can't be, the Record stays
  // as it was.
  const record = await loaded(aside, next);
  const bird = () => aside.querySelector('.bird b')?.textContent;
  const before = bird();

  for (const part of record ? ['.bird', '.record', '.music'] : ['.bird']) {
    const now = aside.querySelector<HTMLElement>(part);
    const then = next.querySelector<HTMLElement>(part);
    if (!then) now?.remove();
    else if (now) patch(now, then);
    // A screen reader meets the bird before the music, also when it turns up later.
    // Not after() or append(): the Worker's own types, checked along with these, have other ones.
    else aside.insertBefore(then, part === '.bird' ? aside.querySelector('picture')!.nextSibling : null);
  }

  if (bird() && bird() !== before) arrive(aside.querySelector('.bird')!);

  if (record) {
    // Music ends a peek, so that Lately starts again with the record inside.
    if (next.querySelector('.now-playing')) aside.removeAttribute('data-peek');
    for (const name of ['tint', 'beat']) {
      const value = next.dataset[name];
      if (value) document.body.style.setProperty(`--${name}`, value);
      else document.body.style.removeProperty(`--${name}`);
    }
  }
  keepTime();
}

/** What turned up later, such as a new bird, moves on the same beat as the record. */
function keepTime() {
  const beats = document
    .getAnimations()
    .filter((animation) => animation instanceof CSSAnimation && /(bump|ring|nod)$/.test(animation.animationName));
  // One that only starts now has no start time yet, and then they all start together.
  const start = beats.find((animation) => animation.startTime !== null)?.startTime;
  if (start == null) return;
  for (const animation of beats) animation.startTime = start;
}

async function loaded(now: Element, next: Element) {
  const src = next.querySelector('.cover')?.getAttribute('src');
  if (!src || src === now.querySelector('.cover')?.getAttribute('src')) return true;
  const cover = new Image();
  cover.src = src;
  return cover.decode().then(
    () => true,
    () => false,
  );
}

/** Changes only what differs, so that focus stays on a link and a record keeps its place. */
function patch(now: Element, next: Element) {
  // What the visitor turned by hand keeps its own attributes.
  if (!now.hasAttribute('data-by-hand')) {
    for (const { name } of [...now.attributes]) if (!next.hasAttribute(name)) now.removeAttribute(name);
    for (const { name, value } of next.attributes) {
      if (now.getAttribute(name) !== value) now.setAttribute(name, value);
    }
  }

  const children = [...now.children];
  const alike =
    children.length === next.children.length &&
    children.every((child, index) => child.tagName === next.children[index]!.tagName);
  if (alike && children.length) {
    children.forEach((child, index) => patch(child, next.children[index]!));
  } else if (!alike || now.textContent !== next.textContent) {
    now.replaceChildren(...next.childNodes);
  }
}

document.addEventListener('visibilitychange', () => {
  // A request on its way plans the next one itself.
  if (asking) return;
  const age = Date.now() - answered;
  askIn(age > often ? 0 : pace() - age);
});

askIn(0);
