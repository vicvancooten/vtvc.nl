import { reset, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTo, keepOpen, pass } from './clock.ts';
import { browser, madeUpSpotify, shown, spotifyAnswers } from './spotify.ts';
import { inHtml, profile } from './profile.ts';

const seconds = 1000;
const minutes = 60 * seconds;
const hours = 60 * minutes;
const days = 24 * hours;

let spotify: ReturnType<typeof madeUpSpotify>;
/** When the top list was asked for, in hours from the moment of connecting. */
let checks: number[];
let start: number;

const nothing = () => new Response(null, { status: 204 });
const playing = () => Response.json({ is_playing: true, currently_playing_type: 'track', item: spotify.track });
const unreachable = (): Response => {
  throw new TypeError('Network connection lost');
};
const empty = () => Response.json({ items: [] });

const album = (name: string) => ({
  name,
  artists: [{ name: 'Oddny Brackwater' }],
  images: [{ url: 'https://i.scdn.co/image/made-up-other', width: 300, height: 300 }],
  external_urls: { spotify: 'https://open.spotify.com/album/made-up-other' },
});
const top =
  (name: string, more: object = {}) =>
  () =>
    Response.json({ items: [{ ...spotify.track, album: { ...album(name), ...more } }] });

const umbrella = 'Lately · Umbrella Weather · Fennick Mollusco, Oddny Brackwater';

/** What Spotify has at the top of its list from now on. */
function tops(answer: () => Response) {
  spotify.top = () => {
    checks.push((Date.now() - start) / hours);
    return answer();
  };
}

/** Vic signs in on the Connect page. */
async function connect() {
  const vic = browser();
  start = Date.now();
  await vic.signIn();
  return vic;
}

const store = () => exports.SignalStore.getByName('signals');
const kept = () =>
  runInDurableObject(store(), (_, state) => Object.fromEntries(state.storage.kv.list({ prefix: 'spotify:' })));

beforeEach(() => {
  // Years ahead, so that a planned check never runs by itself.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2030-01-15T12:00+01:00'));
  start = Date.now();
  checks = [];
  spotify = madeUpSpotify();
  const usual = spotify.top;
  tops(usual);
  spotify.playing = nothing;
  // The bird page is away, which is its own business.
  spotifyAnswers(spotify, (url) => {
    if (url.startsWith('https://birb.vtvc.nl/')) return new Response('Away', { status: 502 });
    throw new Error(`No made-up answer for ${url}`);
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

describe('with nothing playing', () => {
  it('a visitor sees the album right after Vic signs in, with its cover and a link to it', async () => {
    await connect();

    expect(await shown()).toBe(umbrella);
    for (const html of [await answerTo('/'), await answerTo('/signals')]) {
      expect(html).toMatch(/<a[^>]*href="https:\/\/open\.spotify\.com\/album\/made-up"[^>]*>\s*<b[^>]*>Umbrella Weather</);
      expect(html).toContain('src="https://i.scdn.co/image/made-up-300"');
    }
    // The made-up cover isn't there, so it stays CV green. colour.test.ts is about its colour.
    expect(await answerTo('/signals')).not.toContain('data-tint');
    expect(checks).toEqual([0]);
  });

  it('it takes the place of the track once the music stops, and makes way when music starts', async () => {
    spotify.playing = playing;
    await connect();
    await keepOpen(15 * seconds);
    expect(await shown()).toBe('Now playing · Marbelune Drizzle · The Quillopods');

    spotify.playing = nothing;
    await keepOpen(3 * minutes);
    expect(await shown()).toBe(umbrella);

    spotify.playing = playing;
    await keepOpen(15 * seconds);
    expect(await shown()).toBe('Now playing · Marbelune Drizzle · The Quillopods');
  });

  it('the Record is absent while the top list is empty, and the rest of the page is there', async () => {
    tops(empty);
    await connect();
    await keepOpen(15 * seconds);

    expect(await shown()).toBeUndefined();
    expect(await answerTo('/')).toContain(`${inHtml(profile.name)}</h1>`);
  });
});

describe('how often the top list is read', () => {
  it('is once a day, with pages open or not', async () => {
    await connect();

    await keepOpen(5 * minutes);
    await pass(2 * days);

    // At the first hourly check after a day, so a little over a day apart.
    expect(checks.map(Math.floor)).toEqual([0, 24, 48]);
  });

  it('brings the newer album', async () => {
    await connect();
    tops(top('Sprocket Lullabies'));

    await pass(23 * hours);
    expect(await shown()).toBe(umbrella);
    await pass(2 * hours);

    expect(await shown()).toBe('Lately · Sprocket Lullabies · Oddny Brackwater');
  });

  it('takes the album away when the list has become empty', async () => {
    await connect();
    tops(empty);

    await pass(25 * hours);

    expect(await shown()).toBeUndefined();
    expect(JSON.stringify(await kept())).not.toContain('Umbrella Weather');
  });

  it('is tried again at the next check when reading it failed at sign-in', async () => {
    const answer = spotify.top;
    tops(unreachable);
    await connect();
    expect(await shown()).toBeUndefined();

    spotify.top = answer;
    await keepOpen(15 * seconds);

    expect(await shown()).toBe(umbrella);
  });
});

describe('when the top list can no longer be read', () => {
  it.each<[string, () => Response]>([
    ['the network fails', unreachable],
    ['it answers with an error', () => new Response('Oops', { status: 502 })],
    ['its answer is not readable', () => new Response('<!doctype html>')],
    ['its answer has no list', () => Response.json({})],
    ['its answer has no album', () => Response.json({ items: [{}] })],
    ['its first track is empty', () => Response.json({ items: [null] })],
    ['its album has no title', () => Response.json({ items: [{ album: {} }] })],
    ['it asks to slow down', () => new Response('Slow down', { status: 429, headers: { 'Retry-After': '3600' } })],
  ])('Lately is shown after 6 days and not after 8, when %s', async (_, answer) => {
    await connect();
    tops(answer);

    await pass(6 * days);
    expect(await shown()).toBe(umbrella);
    // Once a day, also when it fails.
    expect(checks).toHaveLength(7);

    await pass(2 * days);
    expect(await shown()).toBeUndefined();
    expect(JSON.stringify(await kept())).not.toContain('Umbrella Weather');
  });

  it('Lately goes after 7 days also when no check runs', async () => {
    await connect();

    vi.setSystemTime(start + 7 * days - seconds);
    expect((await store().current()).record).toBeDefined();
    vi.setSystemTime(start + 7 * days);

    expect((await store().current()).record).toBeUndefined();
  });

  it('a failure does not take the current track away', async () => {
    spotify.playing = playing;
    tops(unreachable);
    await connect();

    await keepOpen(15 * minutes);

    expect(await shown()).toBe('Now playing · Marbelune Drizzle · The Quillopods');
  });

  it('because the login has expired, Lately stays until the 7 days are over', async () => {
    await connect();
    spotify.token = () => Response.json({ error: 'invalid_grant' }, { status: 400 });
    vi.setSystemTime(start + hours);
    await keepOpen(15 * seconds);
    expect(Object.keys(await kept())).not.toContain('spotify:login');

    await pass(6 * days);
    expect(await shown()).toBe(umbrella);
    await pass(2 * days);
    expect(await shown()).toBeUndefined();
  });
});

describe('when what is playing can no longer be read', () => {
  it('the top list is still read', async () => {
    spotify.playing = () => new Response('Oops', { status: 502 });

    await connect();
    tops(top('Sprocket Lullabies'));
    await pass(25 * hours);

    expect(await shown()).toBe('Lately · Sprocket Lullabies · Oddny Brackwater');
  });
});

describe('what is stored', () => {
  it('is the current album only', async () => {
    await connect();
    tops(top('Sprocket Lullabies'));
    await pass(25 * hours);

    // The sign-in's own session, which held what it read then, is over by now.
    const stored = JSON.stringify(await kept());

    expect(stored).not.toContain('Umbrella Weather');
    expect(stored.match(/Sprocket Lullabies/g)).toHaveLength(1);
  });

  it('is deleted by Disconnect', async () => {
    const vic = await connect();

    await vic.form('/connect/disconnect');

    expect(await kept()).toEqual({});
    expect(await shown()).toBeUndefined();
  });

  it('stays deleted when Disconnect comes while Spotify answers', async () => {
    const answer = spotify.top;
    tops(unreachable);
    const vic = await connect();
    let asked = false;
    let disconnected = false;
    spotify.top = () => {
      asked = true;
      return answer();
    };
    const usual = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const response = await usual(input, init);
      // The Durable Object has to do its own waiting: another one can't end it.
      if (new Request(input).url.includes('/top/tracks')) {
        while (!disconnected) await scheduler.wait(5);
      }
      return response;
    });
    await answerTo('/signals');
    const checking = runDurableObjectAlarm(store());
    await vi.waitFor(() => expect(asked).toBe(true));

    await vic.form('/connect/disconnect');
    disconnected = true;
    await checking;

    expect(await kept()).toEqual({});
  });
});

describe("the artist's picture of Lately", () => {
  const picture = 'https://i.scdn.co/image/made-up-fennick';
  const pictured = (id: string) =>
    Response.json({ id, images: [640, 320, 160].map((size) => ({ url: `${picture}-${size}`, width: size, height: size })) });
  const artistAsked = () => spotify.asked.filter((request) => request.url.includes('/v1/artists/'));

  beforeEach(() => {
    spotify.artist = pictured;
  });

  it("is on the page from the first check after Vic signs in, for the album's first artist", async () => {
    await connect();
    // An open page's request makes that check. The first response of a page waits for none.
    await answerTo('/signals');

    for (const path of ['/', '/signals']) {
      const html = await answerTo(path);
      expect(html).toContain('data-testid="artist"');
      expect(html).toContain(`src="${picture}-320"`);
    }
    expect(artistAsked().map((request) => new URL(request.url).pathname)).toEqual(['/v1/artists/made-up-fennick']);
  });

  it.each<[string, () => Response]>([
    ['has no picture', () => Response.json({ images: [] })],
    ['answers with an error', () => new Response('Oops', { status: 502 })],
    ['cannot be reached', unreachable],
  ])('is left out, and not asked for again at the hourly checks, when the artist %s', async (_, answer) => {
    spotify.artist = answer;
    await connect();

    await keepOpen(15 * seconds);
    await pass(3 * hours);

    expect(await shown()).toBe(umbrella);
    expect(await answerTo('/')).not.toContain('data-testid="artist"');
    expect(artistAsked()).toHaveLength(1);
  });

  it('is looked up at a check within the day, when the album was kept without it', async () => {
    spotify.artist = () => new Response('Oops', { status: 502 });
    await connect();
    expect(await answerTo('/')).not.toContain('data-testid="artist"');

    // As kept before artists were looked up.
    await runInDurableObject(store(), (_, state) => {
      const before = { ...state.storage.kv.get<Record<string, unknown>>('spotify:lately')! };
      delete before['artist'];
      delete before['artistTried'];
      state.storage.kv.put('spotify:lately', before);
    });
    spotify.artist = pictured;
    await pass(hours);

    expect(checks).toEqual([0]);
    expect(await answerTo('/')).toContain(`src="${picture}-320"`);
  });

  it('is dropped when the album is by another artist, and not when it is the same', async () => {
    await connect();
    await answerTo('/signals');
    expect(await answerTo('/')).toContain(`src="${picture}-320"`);

    tops(top('Sprocket Lullabies', { artists: [{ id: 'made-up-fennick', name: 'Fennick Mollusco' }] }));
    await pass(25 * hours);
    expect(await answerTo('/')).toContain(`src="${picture}-320"`);
    expect(artistAsked()).toHaveLength(1);

    spotify.artist = () => Response.json({ images: [] });
    tops(top('Wicker Parade', { artists: [{ id: 'made-up-other', name: 'Oddny Brackwater' }] }));
    await pass(25 * hours);

    expect(await shown()).toBe('Lately · Wicker Parade · Oddny Brackwater');
    expect(await answerTo('/')).not.toContain('data-testid="artist"');
  });
});
