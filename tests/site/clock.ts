/** Lets time pass on the running site, with the checks running as they come due. Not a test by itself. */
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { expect, vi } from 'vitest';

export async function answerTo(path: string) {
  const response = await exports.default!.fetch(`https://vtvc.nl${path}`);
  expect(response.status).toBe(200);
  return response.text();
}

/** Lets time pass, and runs each check when it is due, as Cloudflare would. */
export async function pass(duration: number) {
  const end = Date.now() + duration;
  const store = exports.SignalStore.getByName('signals');
  const planned = () => runInDurableObject(store, (_, state) => state.storage.getAlarm());
  for (let due = await planned(); due !== null && due <= end; due = await planned()) {
    vi.setSystemTime(Math.max(due, Date.now()));
    await runDurableObjectAlarm(store);
  }
  vi.setSystemTime(end);
}

/** Keeps pages open for a while. Each asks for new values as often as given. */
export async function keepOpen(duration: number, { every = 15_000, visitors = 1 } = {}) {
  for (let open = 0; open < duration; open += every) {
    await Promise.all(Array.from({ length: visitors }, () => answerTo('/signals')));
    await pass(every);
  }
}
