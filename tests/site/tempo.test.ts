import { reset } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTo, keepOpen, pass } from './clock.ts';
import { browser, madeUpSpotify, spotifyAnswers } from './spotify.ts';

const seconds = 1000;
const minutes = 60 * seconds;

let spotify: ReturnType<typeof madeUpSpotify>;
/** The tracks whose tempo was asked for, by Spotify track ID. */
let lookups: string[];
/** What the made-up ReccoBeats says about a track. */
let reccobeats: (id: string) => Response | Promise<Response>;

/** An answer in ReccoBeats' format. */
const found = (tempo: unknown, id = 'made-up') =>
  Response.json({
    content: [{ id: 'made-up-reccobeats-id', href: `https://open.spotify.com/track/${id}`, tempo, energy: 0.5 }],
  });

/** An answer that is held back until the test lets it through. */
function held() {
  let answer: (() => Response) | undefined;
  return {
    // The one who asks has to do the waiting, and make the answer: another one can't do it for it.
    response: async () => {
      while (!answer) await scheduler.wait(5);
      return answer();
    },
    answer: (late: () => Response) => (answer = late),
  };
}

/** What Spotify plays from now on. */
function plays(id: string, name: string) {
  spotify.playing = () =>
    Response.json({ is_playing: true, currently_playing_type: 'track', item: { ...spotify.track, id, name } });
}

/** Lets an answer that is under way arrive: it is not waited for, so nothing says when. */
const arrived = () => new Promise((resolve) => setTimeout(resolve, 50));

/** Vic is connected, and a page has been open long enough for Spotify to have been asked. */
async function listen() {
  await browser().signIn();
  await keepOpen(15 * seconds);
  await arrived();
}

/** How long a beat of the record lasts, in the first response and for an open page. */
async function beat() {
  const first = (await answerTo('/')).match(/<body style="--beat: ([\d.]+)s/)?.[1];
  const later = (await answerTo('/signals')).match(/data-beat="([\d.]+)s"/)?.[1];
  expect(later).toBe(first);
  return Number(first);
}

/** The beat at so many BPM. */
const at = (tempo: number) => 60 / tempo;

beforeEach(() => {
  // Years ahead, so that a planned check never runs by itself.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2030-01-15T12:00+01:00'));
  spotify = madeUpSpotify();
  lookups = [];
  reccobeats = () => found(120);
  spotifyAnswers(spotify, (url) => {
    const { host, pathname, searchParams } = new URL(url);
    if (host === 'birb.vtvc.nl') return new Response('Away', { status: 502 });
    if (host + pathname !== 'api.reccobeats.com/v1/audio-features') throw new Error(`No made-up answer for ${url}`);
    const id = searchParams.get('ids')!;
    lookups.push(id);
    // A promise passes through the made-up Spotify's fetch as well as an answer does.
    return reccobeats(id) as Response;
  });
  for (const level of ['warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

describe('the tempo of the track', () => {
  it.each([
    [120, 120],
    [170, 85],
    [60, 120],
    [70, 70],
    [140, 140],
    [300, 75],
    [30, 120],
  ])('of %d BPM makes the record bump at %d', async (tempo, used) => {
    reccobeats = () => found(tempo);

    await listen();

    expect(await beat()).toBeCloseTo(at(used), 5);
    expect(lookups).toEqual(['made-up']);
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['finds nothing', () => Response.json({ content: [] })],
    ['returns zero', () => found(0)],
    ['returns no number', () => found('fast')],
    ['fails', () => new Response('Oops', { status: 500 })],
    ['cannot be reached', () => Promise.reject(new TypeError('Network connection lost'))],
    ['is not readable', () => new Response('<!doctype html>')],
    ["hasn't answered yet", held().response],
  ])('is 100 BPM, with the track shown, when the lookup %s', async (_, answer) => {
    reccobeats = answer;

    await listen();

    expect(await answerTo('/')).toContain('Marbelune Drizzle');
    expect(await beat()).toBeCloseTo(at(100), 5);
  });

  it('is looked up once per track, also when that finds nothing', async () => {
    reccobeats = () => Response.json({ content: [] });
    await listen();
    await keepOpen(2 * minutes);
    expect(lookups).toEqual(['made-up']);

    plays('made-up-next', 'Sprocket Lullaby');
    reccobeats = (id) => found(90, id);
    await keepOpen(2 * minutes);

    expect(lookups).toEqual(['made-up', 'made-up-next']);
    expect(await beat()).toBeCloseTo(at(90), 5);
  });

  it('stays with the track through a short pause', async () => {
    await listen();
    spotify.playing = () => new Response(null, { status: 204 });
    await keepOpen(minutes);

    expect(await beat()).toBeCloseTo(at(120), 5);
    expect(lookups).toHaveLength(1);
  });

  it('arrives late for a track that still plays', async () => {
    const late = held();
    reccobeats = late.response;
    await listen();

    late.answer(() => found(90));
    await arrived();

    expect(await beat()).toBeCloseTo(at(90), 5);
  });

  it('is thrown away when the next song has started', async () => {
    const late = held();
    reccobeats = late.response;
    await listen();
    plays('made-up-next', 'Sprocket Lullaby');
    reccobeats = () => Response.json({ content: [] });
    await keepOpen(15 * seconds);

    late.answer(() => found(90));
    await arrived();

    expect(await answerTo('/')).toContain('Sprocket Lullaby');
    expect(await beat()).toBeCloseTo(at(100), 5);
  });

  it('is not asked for again until ReccoBeats says it may', async () => {
    reccobeats = () => new Response('Slow down', { status: 429, headers: { 'Retry-After': '600' } });
    await listen();
    reccobeats = (id) => found(90, id);

    plays('made-up-next', 'Sprocket Lullaby');
    await keepOpen(minutes);
    expect(lookups).toEqual(['made-up']);

    await pass(10 * minutes);
    plays('made-up-after', 'Kitestring Vellamy');
    await keepOpen(2 * minutes);
    await arrived();

    expect(lookups).toEqual(['made-up', 'made-up-after']);
    expect(await beat()).toBeCloseTo(at(90), 5);
  });
});
