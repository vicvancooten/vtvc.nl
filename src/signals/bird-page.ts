/** Vic's public bird page: the source of the last bird heard and species today. */
import { birdNames } from './bird-names.ts';
import { heedSlowDown } from './timetable.ts';

export const birdPage = 'https://birb.vtvc.nl';

/** What we keep of the bird page's file. The rest is thrown away. */
export interface Birds {
  /** The last bird heard. Left out when no listed species is in the file. */
  last?: { name: string; heardAt: number };
  /** The number of listed species, and the Dutch day it belongs to. */
  species: { count: number; day: string };
}

// Clocks differ a little. A time further ahead than this is a mistake.
const clockDifference = 5 * 60_000;

const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', dateStyle: 'short' });

/** The day it is in the Netherlands, which also holds when the clock changes. */
export const dutchDay = (time: number) => calendar.format(time);

/** Asks the bird page what was heard. Throws when it can't be reached, asks us to wait or its file isn't whole. */
export async function readBirdPage(): Promise<Birds> {
  const response = await fetch(`${birdPage}/snapshot.json`, { signal: AbortSignal.timeout(10_000) });
  heedSlowDown(response);
  if (!response.ok) throw new Error(`The bird page answered ${response.status}`);
  const file: unknown = await response.json();

  const now = Date.now();
  const today = dutchDay(now);
  const heardToday = new Set<string>();
  let last: Birds['last'];
  for (const { sci, lastSeenMs } of speciesIn(file, now + clockDifference)) {
    const name = birdNames.get(sci);
    if (!name) continue;
    if (!last || lastSeenMs > last.heardAt) last = { name, heardAt: lastSeenMs };
    if (dutchDay(lastSeenMs) === today) heardToday.add(name);
  }
  return { ...(last && { last }), species: { count: heardToday.size, day: today } };
}

/**
 * The species of the past week. The file's window of 24 hours is too short: once a year a day lasts
 * 25. An empty week means that something is wrong there, not that the birds are gone.
 */
function speciesIn(file: unknown, latest: number) {
  const week = (file as { windows?: { '7d'?: { species?: unknown; truncated?: unknown } } } | null)?.windows?.['7d'];
  const species = week?.species;
  if (!Array.isArray(species) || !species.length || week?.truncated || !species.every((one) => isSpecies(one, latest))) {
    throw new Error("The bird page's file is not whole");
  }
  return species as { sci: string; lastSeenMs: number }[];
}

function isSpecies(one: Record<string, unknown> | null, latest: number) {
  const time = one?.['lastSeenMs'];
  return typeof one?.['sci'] === 'string' && typeof time === 'number' && time > 0 && time <= latest;
}
