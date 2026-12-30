import { abortAllDurableObjects, reset, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { answerTo, keepOpen, pass } from './clock.ts';
import type { Covers } from './covers.ts';
import { browser, madeUpSpotify, spotifyAnswers } from './spotify.ts';

const seconds = 1000;
const minutes = 60 * seconds;
const days = 24 * 60 * minutes;

let spotify: ReturnType<typeof madeUpSpotify>;
/** The address of every cover that was fetched. */
const fetched = () => spotify.asked.filter((request) => new URL(request.url).host === 'i.scdn.co');

const picture = (name: keyof Covers) => () =>
  new Response(Uint8Array.from(atob(inject('covers')[name]), (byte) => byte.charCodeAt(0)), {
    headers: { 'Content-Type': 'image/jpeg' },
  });

/** A track from another album, so with another cover. */
function otherTrack(name: string) {
  const images = [640, 300, 64].map((size) => ({ url: `https://i.scdn.co/image/made-up-${name}-${size}`, width: size }));
  return { ...spotify.track, name, album: { ...spotify.track.album, images } };
}

/** What Spotify plays from now on, and what its cover looks like. */
function plays(item: object, cover: () => Response) {
  spotify.playing = () => Response.json({ is_playing: true, currently_playing_type: 'track', item });
  spotify.cover = cover;
}

/** Vic signs in on the Connect page. What was asked for that is forgotten. */
async function connect() {
  const vic = browser();
  await vic.signIn();
  spotify.asked.length = 0;
  return vic;
}

/** The title and the hue of the first response. No hue is CV green, and 'grey' is no chroma. */
async function page() {
  const html = await answerTo('/');
  const [, hue] = html.match(/<body style="--tint: oklch\(0\.5 0\.4 (\d+)\)/) ?? [];
  const [, title] = html.match(/data-testid="words".*?<b[^>]*>([^<]+)</s) ?? [];
  if (html.includes('<body style="--tint: oklch(0.5 0 0)')) return { title, hue: 'grey' };
  return { title, hue: hue === undefined ? undefined : Number(hue) };
}

const store = () => exports.SignalStore.getByName('signals');
const kept = () => runInDurableObject(store(), (_, state) => state.storage.kv.get('spotify:playing'));
/** Everything the Durable Object keeps. Nothing shows it to the outside, by design. */
const keptAll = () => runInDurableObject(store(), (_, state) => [...state.storage.kv.list()]);

/**
 * Holds the next cover back, and starts the check that fetches it. The Durable Object has to do its
 * own waiting: another one can't end it.
 */
async function holdCover() {
  let asked = false;
  let free = false;
  const usual = vi.mocked(globalThis.fetch).getMockImplementation()!;
  vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
    const response = await usual(input, init);
    if (new URL(new Request(input).url).host === 'i.scdn.co') {
      asked = true;
      while (!free) await scheduler.wait(5);
    }
    return response;
  });
  // A first response, which leaves the check to the alarm.
  await answerTo('/');
  vi.setSystemTime(Date.now() + 15 * seconds);
  const checking = runDurableObjectAlarm(store());
  await vi.waitFor(() => expect(asked).toBe(true));
  return {
    checking,
    release() {
      free = true;
      return checking;
    },
  };
}

beforeEach(() => {
  // Years ahead, so that a planned check never runs by itself.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2030-01-15T12:00+01:00'));
  spotify = madeUpSpotify();
  spotifyAnswers(spotify, () => new Response('Away', { status: 502 }));
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

describe('the cover decides the page colour', () => {
  it.each<[string, keyof Covers, from: number, to: number]>([
    ['bright red', 'red', 15, 40],
    ['muted blue', 'mutedBlue', 235, 265],
    ['orange', 'orange', 40, 70],
    ['blue on cream paper', 'blueOnCream', 235, 265],
  ])('with a %s cover', async (_, cover, from, to) => {
    await connect();
    spotify.cover = picture(cover);

    await keepOpen(15 * seconds);

    const { hue } = await page();
    expect(hue).toBeGreaterThanOrEqual(from);
    expect(hue).toBeLessThanOrEqual(to);
    expect(await answerTo('/signals')).toContain(`data-tint="oklch(0.5 0.4 ${hue})"`);
  });

  it.each<[string, keyof Covers]>([
    ['black-and-white', 'blackAndWhite'],
    ['cream', 'cream'],
    ['sepia', 'sepia'],
  ])('and turns grey with a %s cover', async (_, cover) => {
    await connect();
    spotify.cover = picture(cover);

    await keepOpen(15 * seconds);

    expect(await page()).toEqual({ title: 'Marbelune Drizzle', hue: 'grey' });
    expect(fetched()).toHaveLength(1);
  });
});

describe('how much colour a cover has', () => {
  const strength = async () => Number((await answerTo('/')).match(/--strength: ([\d.]+)/)?.[1]);

  it.each<[string, keyof Covers, from: number, to: number]>([
    ['one that is all colour', 'red', 1, 1],
    ['one with a small coloured part', 'redLight', 0.25, 0.6],
  ])('decides how strongly the page is tinted: %s', async (_, cover, from, to) => {
    await connect();
    spotify.cover = picture(cover);

    await keepOpen(15 * seconds);

    expect((await page()).hue).toBeDefined();
    expect(await strength()).toBeGreaterThanOrEqual(from);
    expect(await strength()).toBeLessThanOrEqual(to);
    expect(await answerTo('/signals')).toContain(`data-strength="${await strength()}"`);
  });
});

describe('the cover of Lately', () => {
  beforeEach(() => {
    spotify.playing = () => new Response(null, { status: 204 });
  });

  it('decides the page colour too, from the narrowest one', async () => {
    spotify.cover = picture('mutedBlue');
    await connect();

    const { title, hue } = await page();
    expect(title).toBe('Umbrella Weather');
    expect(hue).toBeGreaterThanOrEqual(235);
    expect(hue).toBeLessThanOrEqual(265);
    expect(await answerTo('/signals')).toContain(`data-tint="oklch(0.5 0.4 ${hue})"`);
  });

  it('is read once, with the album checked every day', async () => {
    spotify.cover = picture('red');
    const vic = browser();
    await vic.signIn();

    await pass(2 * days);

    expect(fetched().map((request) => request.url)).toEqual(['https://i.scdn.co/image/made-up-64']);
    expect((await page()).hue).toBeDefined();
  });

  it('turns the page grey when it has no clear colour', async () => {
    spotify.cover = picture('blackAndWhite');
    await connect();

    expect(await page()).toEqual({ title: 'Umbrella Weather', hue: 'grey' });
  });

  it("leaves it CV green when it can't be loaded, and is tried again the next day", async () => {
    await connect();
    expect(await page()).toEqual({ title: 'Umbrella Weather', hue: undefined });

    spotify.cover = picture('red');
    await pass(2 * days);

    expect((await page()).hue).toBeDefined();
  });
});

describe("a cover that can't be loaded or read", () => {
  it.each<[string, () => Response]>([
    ['it is not there', () => new Response('No such cover', { status: 404 })],
    ['it is not a picture', () => new Response('<!doctype html><title>Sorry</title>')],
    ['it is empty', () => new Response('')],
    ['it breaks off', () => new Response(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70))],
    ['the network fails', () => { throw new TypeError('Network connection lost'); }],
  ])('leaves the track in CV green and is not tried again: %s', async (_, cover) => {
    await connect();
    spotify.cover = cover;

    await keepOpen(2 * minutes);

    expect(await page()).toEqual({ title: 'Marbelune Drizzle', hue: undefined });
    expect(fetched()).toHaveLength(1);

    // The next cover is read as usual.
    plays(otherTrack('Sprocket Lullaby'), picture('red'));
    await keepOpen(15 * seconds);
    expect((await page()).hue).toBeDefined();
  });
});

describe('a new cover', () => {
  it('is read once, from the narrowest one, and only its hue is kept', async () => {
    await connect();
    spotify.cover = picture('red');

    await keepOpen(minutes);
    plays({ ...spotify.track, name: 'Sprocket Lullaby' }, picture('red'));
    await keepOpen(minutes);

    const [cover, ...more] = fetched();
    expect(more).toEqual([]);
    expect(cover!.url).toBe('https://i.scdn.co/image/made-up-64');
    expect(cover!.headers.get('authorization')).toBeNull();
    expect(await page()).toEqual({ title: 'Sprocket Lullaby', hue: expect.any(Number) });
    for (const [, value] of await keptAll()) {
      const stored = JSON.stringify(value, (_, part) =>
        part instanceof ArrayBuffer || ArrayBuffer.isView(part) ? 'binary' : part,
      );
      expect(stored).not.toContain('made-up-64');
      expect(stored).not.toContain('binary');
      // Far less than the pixels of even the smallest cover would take.
      expect(stored.length).toBeLessThan(1000);
    }
  });

  it.each<[string, () => Response, hue: string | undefined]>([
    ['is colourless', picture('blackAndWhite'), 'grey'],
    ["can't be loaded", () => new Response('Away', { status: 503 }), undefined],
  ])('never gets the colour of the one before, when it %s', async (_, cover, hue) => {
    await connect();
    spotify.cover = picture('red');
    await keepOpen(15 * seconds);
    expect((await page()).hue).toBeDefined();

    plays(otherTrack('Sprocket Lullaby'), cover);
    await keepOpen(15 * seconds);

    expect(await page()).toEqual({ title: 'Sprocket Lullaby', hue });
  });

  it('appears together with its track: until then the one before stays', async () => {
    await connect();
    spotify.cover = picture('red');
    await keepOpen(15 * seconds);
    const before = await page();
    plays(otherTrack('Sprocket Lullaby'), picture('mutedBlue'));

    const held = await holdCover();
    expect(await page()).toEqual(before);
    await held.release();

    const after = await page();
    expect(after.title).toBe('Sprocket Lullaby');
    expect(after.hue).toBeGreaterThan(200);
  });

  it('leaves the whole track in CV green when the work is stopped halfway, and is not tried again', async () => {
    await connect();
    spotify.cover = picture('red');
    await keepOpen(15 * seconds);
    plays(otherTrack('Sprocket Lullaby'), picture('mutedBlue'));
    const held = await holdCover();

    // As when Cloudflare ends a run that took too long.
    const stopped = expect(held.checking).rejects.toThrow();
    await abortAllDurableObjects();
    await stopped;

    expect(await page()).toEqual({ title: 'Sprocket Lullaby', hue: undefined });
    spotify.asked.length = 0;
    await keepOpen(2 * minutes);
    expect(fetched()).toEqual([]);
    expect(await page()).toEqual({ title: 'Sprocket Lullaby', hue: undefined });
  });

  it('stays deleted when Disconnect comes while it is on its way', async () => {
    const vic = await connect();
    spotify.cover = picture('red');
    await keepOpen(15 * seconds);
    plays(otherTrack('Sprocket Lullaby'), picture('mutedBlue'));
    const held = await holdCover();

    await vic.form('/connect/disconnect');
    expect(await page()).toEqual({ title: undefined, hue: undefined });
    await held.release();

    expect(await kept()).toBeUndefined();
    expect(await page()).toEqual({ title: undefined, hue: undefined });
  });
});
