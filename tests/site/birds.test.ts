import { reset, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const minutes = 60_000;

/** One species as the bird page's file lists it. */
function heard(sci: string, lastHeard: string | number, com = 'Name at the station') {
  const lastSeenMs = typeof lastHeard === 'number' ? lastHeard : Date.parse(lastHeard);
  return { sci, com, n: 7, lastSeenMs, firstSeenMs: lastSeenMs - 5 * minutes };
}

/** The bird page's file, with made-up values. */
function birdFile(species: unknown[]) {
  const window = { species, truncated: false, heard: species.length, notIllustrated: 0 };
  const day = { ...window, species: [], heard: 0 };
  return {
    generatedAt: Date.now(),
    windows: { '1h': day, '12h': day, '24h': day, '7d': window, all: window },
    display: { birdNames: true },
  };
}

const birdPageAnswers = (answer: () => Response | Promise<Response>) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    expect(new Request(input).url).toBe('https://birb.vtvc.nl/snapshot.json');
    return answer();
  });
const birdPageLists = (...species: unknown[]) => birdPageAnswers(() => Response.json(birdFile(species)));

/** Runs the check that is planned, as the clock would. */
async function check() {
  await visit();
  expect(await runDurableObjectAlarm(exports.SignalStore.getByName('signals'))).toBe(true);
}

async function answerTo(path: string) {
  const response = await exports.default!.fetch(`https://vtvc.nl${path}`);
  expect(response.status).toBe(200);
  return response.text();
}

/** Lets time pass, and runs each check when it is due, as Cloudflare would. */
async function pass(duration: number) {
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
async function keepOpen(duration: number, { every = 15_000, visitors = 1 } = {}) {
  for (let open = 0; open < duration; open += every) {
    await Promise.all(Array.from({ length: visitors }, () => answerTo('/signals')));
    await pass(every);
  }
}

const robin = () => heard('Erithacus rubecula', Date.now() - minutes);

/** Notes when the bird page is asked, in minutes from now. */
function checksOfBirdPage(answer: () => Response = () => Response.json(birdFile([robin()]))) {
  const start = Date.now();
  const checks: number[] = [];
  birdPageAnswers(() => {
    checks.push((Date.now() - start) / minutes);
    return answer();
  });
  return checks;
}

/** The bird Signal in the page's first response, as a visitor reads it. */
async function visit() {
  const html = await answerTo('/');
  const [, signal] = html.match(/<p class="text"[^>]*>(.*?)<\/p>/s) ?? [];
  if (!signal) {
    expect(html).not.toContain('Last bird heard');
    return undefined;
  }
  return [...signal.matchAll(/<(?:b|span)[^>]*>([^<]+)</g)].map(([, text]) => text).join(' · ');
}

const now = (time: string) => vi.setSystemTime(new Date(time));

// Years ahead, so that a planned check only runs when a test runs it.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  now('2030-01-15T12:00+01:00');
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

describe('the last bird heard', () => {
  it('is shown with the number of species today', async () => {
    const others = [
      'Turdus merula', 'Parus major', 'Cyanistes caeruleus', 'Troglodytes troglodytes', 'Pica pica',
      'Passer domesticus', 'Sturnus vulgaris', 'Fringilla coelebs', 'Columba palumbus', 'Corvus corone',
      'Prunella modularis', 'Garrulus glandarius', 'Strix aluco',
    ];
    birdPageLists(
      heard('Parus montanus', '2030-01-14T23:59+01:00'),
      ...others.map((sci) => heard(sci, '2030-01-15T00:00+01:00')),
      heard('Erithacus rubecula', '2030-01-15T11:58+01:00'),
    );

    await check();

    expect(await visit()).toBe('Robin · 14 species today');
    expect(await answerTo('/signals')).toContain('Robin');
  });

  it('stands alone when nothing was heard today', async () => {
    birdPageLists(heard('Erithacus rubecula', '2030-01-14T22:00+01:00'));

    await check();

    expect(await visit()).toBe('Robin');
  });

  it('skips a species that is not on the list, and does not count it', async () => {
    birdPageLists(
      heard('Quillopodus orvathei', '2030-01-15T11:59+01:00'),
      // Not a name of ours either, though every object in JavaScript has it.
      heard('constructor', '2030-01-15T11:59+01:00'),
      heard('Turdus merula', '2030-01-15T11:00+01:00'),
    );

    await check();

    expect(await visit()).toBe('Blackbird · 1 species today');
  });

  it('counts a species once when the file knows it by an old and a new name', async () => {
    birdPageLists(
      heard('Corvus monedula', '2030-01-15T10:00+01:00'),
      heard('Coloeus monedula', '2030-01-15T11:00+01:00'),
    );

    await check();

    expect(await visit()).toBe('Jackdaw · 1 species today');
  });
});

describe('the bird page', () => {
  it('is checked again every hour', async () => {
    birdPageLists(heard('Erithacus rubecula', '2030-01-15T11:00+01:00'));
    await check();
    birdPageLists(heard('Turdus merula', '2030-01-15T12:30+01:00'));
    now('2030-01-15T13:00+01:00');

    await check();

    expect(await visit()).toBe('Blackbird · 1 species today');
  });

  it('never keeps a visitor waiting', async () => {
    birdPageLists(heard('Erithacus rubecula', '2030-01-15T11:00+01:00'));
    await check();
    now('2030-01-15T13:00+01:00');
    let asked = false;
    let answered = false;
    birdPageAnswers(async () => {
      asked = true;
      // The Durable Object has to do its own waiting: another one can't end it.
      while (!answered) await scheduler.wait(5);
      return Response.json(birdFile([heard('Turdus merula', '2030-01-15T11:30+01:00')]));
    });
    const checking = check();
    await vi.waitFor(() => expect(asked).toBe(true));

    expect(await visit()).toBe('Robin · 1 species today');

    answered = true;
    await checking;
    expect(await visit()).toBe('Blackbird · 1 species today');
  });

  const good = () => birdFile([heard('Turdus merula', '2030-01-15T14:00+01:00')]);
  it.each<[string, () => Response]>([
    ["can't be reached", () => { throw new TypeError('Network connection lost'); }],
    ['answers with an error', () => Response.json(good(), { status: 502 })],
    ['answers with a web page', () => new Response('<!doctype html><title>Birds</title>')],
    ['breaks off halfway', () => new Response(JSON.stringify(good()).slice(0, -40))],
    ['answers with nothing in it', () => Response.json(null)],
    ['leaves the week out', () => Response.json({ ...good(), windows: {} })],
    ['lists no birds at all', () => Response.json(birdFile([]))],
    ['says its list is cut short', () => {
      const file = good();
      file.windows['7d'].truncated = true;
      return Response.json(file);
    }],
    ['lists a bird without a time', () =>
      Response.json(birdFile([heard('Turdus merula', '2030-01-15T14:00+01:00'), { sci: 'Pica pica' }]))],
    ['lists a bird from the future', () => Response.json(birdFile([heard('Turdus merula', '2031-01-01T00:00+01:00')]))],
  ])('changes nothing when it %s', async (_, answer) => {
    birdPageLists(heard('Erithacus rubecula', '2030-01-15T11:59+01:00'));
    await check();
    now('2030-01-15T15:00+01:00');
    birdPageAnswers(answer);

    await check();

    expect(await visit()).toBe('Robin · 1 species today');

    // And the next check is still planned.
    birdPageLists(heard('Turdus merula', '2030-01-15T15:30+01:00'));
    now('2030-01-15T16:00+01:00');
    await check();
    expect(await visit()).toBe('Blackbird · 1 species today');
  });
});

describe('while a page is open', () => {
  it('is checked once every 2 minutes, however many visitors there are', async () => {
    const checks = checksOfBirdPage();

    await keepOpen(5 * minutes, { visitors: 50 });

    expect(checks).toEqual([0, 2, 4]);
  });

  it('is checked as often when the page has slowed down to asking every minute', async () => {
    const checks = checksOfBirdPage();

    await keepOpen(7 * minutes, { every: minutes });

    expect(checks).toEqual([0, 2, 4, 6]);
  });

  it('shows a new bird within a few minutes', async () => {
    birdPageLists(heard('Erithacus rubecula', '2030-01-15T11:00+01:00'));
    await keepOpen(minutes);
    birdPageLists(heard('Turdus merula', '2030-01-15T12:01+01:00'));

    await keepOpen(2 * minutes);

    expect(await answerTo('/signals')).toContain('Blackbird');
  });

  it('is checked every hour again once the last page is closed', async () => {
    const checks = checksOfBirdPage();
    await keepOpen(5 * minutes);

    await pass(3 * 60 * minutes);

    // One more check follows what the page asked last.
    expect(checks).toEqual([0, 2, 4, 6, 66, 126]);
  });

  it('is checked at once for a visitor after a quiet spell, without making them wait', async () => {
    const checks = checksOfBirdPage();
    await keepOpen(minutes);
    await pass(30 * minutes);
    const before = checks.length;

    await visit();

    expect(checks).toHaveLength(before);
    await pass(0);
    expect(checks.at(-1)).toBe(31);
  });
});

describe('when the bird page asks for patience', () => {
  const inTenMinutes = () => new Date(Date.now() + 10 * minutes).toUTCString();

  it.each<[string, number, () => Record<string, string>, number]>([
    ['for 10 minutes', 429, () => ({ 'Retry-After': '600' }), 10],
    ['until a time', 429, () => ({ 'Retry-After': inTenMinutes() }), 10],
    ['because it is busy', 503, () => ({ 'Retry-After': '600' }), 10],
    ['without saying how long', 429, () => ({}), 60],
  ])('is left alone %s, also with a page open', async (_, status, headers, wait) => {
    let patient = false;
    const checks = checksOfBirdPage(() =>
      patient ? new Response('Slow down', { status, headers: headers() }) : Response.json(birdFile([robin()])),
    );
    await keepOpen(minutes);
    patient = true;
    await keepOpen(2 * minutes);
    patient = false;
    expect(checks).toEqual([0, 2]);

    await keepOpen((wait - 2) * minutes);

    expect(checks).toEqual([0, 2]);
    expect(await visit()).toBe('Robin · 1 species today');
    await keepOpen(2 * minutes);
    expect(checks).toEqual([0, 2, 2 + wait]);
  });

  it('is left alone for longer than an hour when it asks, without a page open', async () => {
    const checks = checksOfBirdPage(() => new Response(null, { status: 429, headers: { 'Retry-After': '10800' } }));
    await visit();

    await pass(4 * 60 * minutes);

    expect(checks).toEqual([0, 180]);
  });
});

describe('without a check', () => {
  it.each([
    ['on an ordinary day', '2030-01-15T10:00+01:00', '2030-01-16T09:59+01:00', '2030-01-16T10:01+01:00'],
    ['when the clock goes forward', '2030-03-30T10:00+01:00', '2030-03-31T10:59+02:00', '2030-03-31T11:01+02:00'],
    ['when the clock goes back', '2030-10-26T10:00+02:00', '2030-10-27T08:59+01:00', '2030-10-27T09:01+01:00'],
  ])('the last bird goes away 24 hours after it was heard, %s', async (_, lastHeard, before, after) => {
    now(lastHeard);
    birdPageLists(heard('Erithacus rubecula', lastHeard));
    await check();

    now(before);
    expect(await visit()).toBe('Robin');

    now(after);
    expect(await visit()).toBeUndefined();
    expect(await answerTo('/signals')).not.toContain('Robin');
  });

  it.each([
    ['on an ordinary day', '2030-01-15T23:50+01:00', '2030-01-15T23:59+01:00', '2030-01-16T00:01+01:00'],
    ['in summer', '2030-07-15T23:50+02:00', '2030-07-15T23:59+02:00', '2030-07-16T00:01+02:00'],
    ['when the clock goes forward', '2030-03-31T01:00+01:00', '2030-03-31T23:59+02:00', '2030-04-01T00:01+02:00'],
    ['when the clock goes back', '2030-10-27T01:00+02:00', '2030-10-27T23:59+01:00', '2030-10-28T00:01+01:00'],
  ])('species today goes away at midnight, Dutch time, %s', async (_, known, before, after) => {
    now(known);
    birdPageLists(heard('Erithacus rubecula', known));
    await check();

    now(before);
    // On the longest day of the year, a bird can go away before midnight does.
    expect(await visit()).toBe('Robin · 1 species today');

    now(after);
    expect([undefined, 'Robin']).toContain(await visit());
  });
});

it('counts from midnight on the day that lasts 25 hours', async () => {
  now('2030-10-27T23:50+01:00');
  birdPageLists(
    heard('Strix aluco', '2030-10-27T00:10+02:00'),
    heard('Turdus merula', '2030-10-26T23:50+02:00'),
    heard('Erithacus rubecula', '2030-10-27T18:00+01:00'),
  );

  await check();

  expect(await visit()).toBe('Robin · 2 species today');
});

it('keeps detection times and unknown fields to itself', async () => {
  const time = Date.parse('2030-01-15T11:47:13.219+01:00');
  birdPageAnswers(() => {
    const species = { ...heard('Erithacus rubecula', time, 'Station robin'), station: 'Back garden' };
    return Response.json({ ...birdFile([species]), secret: 'Unknown to the site' });
  });

  await check();

  const seen = [
    ...(await Promise.all([answerTo('/'), answerTo('/signals')])),
    // What the page gets to work with.
    JSON.stringify(await exports.SignalStore.getByName('signals').current()),
  ];
  for (const answer of seen) {
    expect(answer).toContain('Robin');
    for (const hidden of [String(time), String(time).slice(0, -3), '11:47', '10:47', '2030-01-15', 'Erithacus', 'Station', 'garden', 'Unknown']) {
      expect(answer).not.toContain(hidden);
    }
  }
});

it('still shows the page when the last known values are out of reach', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  birdPageLists(heard('Erithacus rubecula', '2030-01-15T11:00+01:00'));
  await check();
  vi.spyOn(exports.SignalStore, 'getByName').mockImplementation(() => {
    throw new Error('Overloaded');
  });

  expect(await visit()).toBeUndefined();
  // An open page keeps what it shows.
  const response = await exports.default!.fetch('https://vtvc.nl/signals');
  expect(response.ok).toBe(false);
});
