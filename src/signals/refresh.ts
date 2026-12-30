/**
 * Keeps an open page up to date. It asks our own server for the Signals and shows what changed.
 * Whatever goes wrong, it does so quietly: the page keeps what it shows.
 */
import { changeRecord, letOut } from './change.ts';
import './flip.ts';
import { aside, keepTime, put } from './swap.ts';
import { arrive } from './touches.ts';

/** From an answer to the next request. The server checks Spotify as often, at most. */
const every = 15_000;
const coverWithin = 10_000;

/** When the server last answered. */
let answered = 0;
let asking = false;
let timer: number | undefined;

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
    // Counted from the answer: counted from the request, the next one could reach the server a
    // moment before it may check again, and get the same values.
    askIn(every);
  }
}

async function show(next: HTMLElement) {
  const bird = () => aside().querySelector('.bird b')?.textContent;
  const before = bird();

  put('.bird', next);
  if (bird() && bird() !== before) arrive(aside().querySelector('.bird')!);
  keepTime();
  // The new cover is loaded before anything of the Record changes. If it can't be, the Record stays
  // as it was. The bird doesn't wait for it.
  if (await loaded(next)) changeRecord(next);
}

async function loaded(next: Element) {
  const src = next.querySelector('.cover')?.getAttribute('src');
  if (!src || src === aside().querySelector('.cover')?.getAttribute('src')) return true;
  const cover = new Image();
  cover.src = src;
  // A cover that never finishes loading must not stop the page from asking again.
  const tooSlow = new Promise<boolean>((resolve) => window.setTimeout(resolve, coverWithin, false));
  const decoded = cover.decode().then(
    () => true,
    () => false,
  );
  return Promise.race([decoded, tooSlow]);
}

/**
 * The page came into view or got the focus. It asks right away when its values are older than the
 * pace, and otherwise when they will be. So flicking between windows costs no requests.
 */
function comeBack() {
  // A request on its way plans the next one itself.
  if (asking) return;
  const age = Date.now() - answered;
  askIn(age > every ? 0 : every - age);
}

document.addEventListener('visibilitychange', comeBack);
// A window can stay in view while another one is used, and then only this tells of a return.
window.addEventListener('focus', comeBack);

letOut();
askIn(0);
