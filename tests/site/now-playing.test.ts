import { reset, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { answerTo, keepOpen, pass } from './clock.ts';
import type { Covers } from './covers.ts';
import { browser, madeUpSpotify, shown, spotifyAnswers } from './spotify.ts';
import { inHtml, profile } from './profile.ts';

const seconds = 1000;
const minutes = 60 * seconds;

let spotify: ReturnType<typeof madeUpSpotify>;
/** When what is playing was asked for, in seconds from the moment of connecting. */
let checks: number[];
let logged: unknown[];
let start: number;

const playing = (item: object = spotify.track) => Response.json({ is_playing: true, currently_playing_type: 'track', item });
const track = (name: string) => ({ ...spotify.track, name });
const paused = () => Response.json({ is_playing: false, currently_playing_type: 'track', item: spotify.track });
const nothing = () => new Response(null, { status: 204 });
const unreachable = (): Response => {
  throw new TypeError('Network connection lost');
};
const askToWait = (wait: number) => () => new Response('Slow down', { status: 429, headers: { 'Retry-After': `${wait}` } });
/** The answer of the token endpoint to a refresh. */
const tokens = (more: object = {}) => () =>
  Response.json({ access_token: 'made-up-access-token', token_type: 'Bearer', expires_in: 3600, ...more });

/** What Spotify plays from now on. */
function plays(answer: () => Response) {
  spotify.playing = () => {
    checks.push((Date.now() - start) / seconds);
    return answer();
  };
}

/** Vic signs in on the Connect page. What was asked for that is forgotten. */
async function connect() {
  await browser().signIn();
  spotify.asked.length = 0;
  spotify.token = tokens();
  start = Date.now();
  checks = [];
}

const current = 'Now playing · Marbelune Drizzle · The Quillopods';

const store = () => exports.SignalStore.getByName('signals');
const kept = () =>
  runInDurableObject(store(), (_, state) => Object.fromEntries(state.storage.kv.list({ prefix: 'spotify:' })));

/** The grants and tokens that the token endpoint was sent. */
const grants = () =>
  spotify.asked
    .filter((request) => request.url.endsWith('/api/token'))
    .map((request) => Object.fromEntries(new URLSearchParams(request.body)));
/** Which access token each reading of what is playing was made with. */
const readWith = () =>
  spotify.asked
    .filter((request) => request.url.includes('/currently-playing'))
    .map((request) => request.headers.get('authorization'));

beforeEach(() => {
  // Years ahead, so that a planned check never runs by itself.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2030-01-15T12:00+01:00'));
  start = Date.now();
  checks = [];
  spotify = madeUpSpotify();
  plays(() => playing());
  // No Lately, so that the Record is absent when nothing plays. It has its own tests.
  spotify.top = () => Response.json({ items: [] });
  // The bird page is away, which is its own business.
  spotifyAnswers(spotify, (url) => {
    if (url.startsWith('https://birb.vtvc.nl/')) return new Response('Away', { status: 502 });
    throw new Error(`No made-up answer for ${url}`);
  });
  logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...said) => void logged.push(...said));
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

describe('a visitor', () => {
  it('sees the current track, with its cover from Spotify and a link to it', async () => {
    await connect();

    await keepOpen(15 * seconds);

    expect(await shown()).toBe(current);
    for (const html of [await answerTo('/'), await answerTo('/signals')]) {
      expect(html).toMatch(/<a[^>]*href="https:\/\/open\.spotify\.com\/track\/made-up"[^>]*>\s*<b[^>]*>Marbelune Drizzle</);
      expect(html).toContain('src="https://i.scdn.co/image/made-up-300"');
    }
    // CV green without a cover to read, and 100 BPM without a tempo.
    expect(await answerTo('/')).toContain('<body style="--beat: 0.6s"');
    expect(await answerTo('/signals')).toMatch(/<div data-signals data-beat="0\.6s" data-theme-light="[^"]*" data-theme-dark="[^"]*">/);
  });

  it("sees the track's album printed around the record", async () => {
    await connect();

    await keepOpen(15 * seconds);

    for (const path of ['/', '/signals']) expect(await answerTo(path)).toContain('VTVC.NL · TEATIME ON ORVATHE ·');
  });

  it('sees the next track by itself', async () => {
    await connect();
    await keepOpen(15 * seconds);
    plays(() => playing(track('Sprocket Lullaby')));

    await keepOpen(15 * seconds);

    expect(await shown()).toBe('Now playing · Sprocket Lullaby · The Quillopods');
  });

  it('gets nothing of the login or of when Spotify was asked', async () => {
    await connect();
    await keepOpen(15 * seconds);

    const seen = [await answerTo('/'), await answerTo('/signals'), JSON.stringify(await store().current())];

    for (const answer of seen) {
      for (const hidden of ['made-up-refresh-token', 'made-up-access-token', 'confirmedAt', String(start).slice(0, -3)]) {
        expect(answer).not.toContain(hidden);
      }
    }
    expect(logged.map(String).join()).not.toMatch(/made-up-(refresh|access)-token|made-up-client-secret/);
  });

  it('sees no music, and Spotify is left alone, while Vic has not connected', async () => {
    await keepOpen(2 * minutes);

    expect(await shown()).toBeUndefined();
    expect(spotify.asked).toEqual([]);
  });
});

describe('something that is not music', () => {
  it.each<[string, () => Response]>([
    ['a podcast', () => Response.json({ is_playing: true, currently_playing_type: 'episode', item: null })],
    ['an audiobook', () => Response.json({ is_playing: true, currently_playing_type: 'unknown', item: null })],
    ['an advert', () => Response.json({ is_playing: true, currently_playing_type: 'ad', item: null })],
    ['a local file', () => playing({ ...spotify.track, is_local: true, external_urls: {}, album: { images: [] } })],
    ['a track without a cover', () => playing({ ...spotify.track, album: { name: 'Teatime on Orvathe', images: [] } })],
    ['a track without a link to Spotify', () => playing({ ...spotify.track, external_urls: {} })],
    ['paused', paused],
    ['silent', nothing],
  ])('is not shown: %s', async (_, answer) => {
    await connect();
    plays(answer);

    await keepOpen(15 * seconds);

    expect(checks).toEqual([0]);
    expect(await shown()).toBeUndefined();
  });
});

describe('when the music stops', () => {
  it.each<[string, () => Response]>([
    ['nothing plays', nothing],
    ['it is paused', paused],
    ['a podcast follows', () => Response.json({ is_playing: true, currently_playing_type: 'episode', item: null })],
  ])('the track is still shown after 1 minute and gone after 3, when %s', async (_, answer) => {
    await connect();
    await keepOpen(minutes);
    plays(answer);

    await keepOpen(minutes);
    expect(await shown()).toBe(current);

    await keepOpen(2 * minutes);
    expect(await shown()).toBeUndefined();
    expect(Object.keys(await kept())).not.toContain('spotify:playing');
  });

  it('the track stays when the music soon plays on', async () => {
    await connect();
    await keepOpen(minutes);
    plays(paused);
    await keepOpen(minutes);
    plays(() => playing());
    await keepOpen(minutes);
    plays(paused);

    await keepOpen(minutes + 30 * seconds);

    expect(await shown()).toBe(current);
  });

  it('the track goes at the first check, when that is long after', async () => {
    await connect();
    await keepOpen(15 * seconds);
    plays(nothing);

    // Nobody is there, so the next check is an hour after the last.
    await pass(59 * minutes);
    expect(await shown()).toBe(current);
    await pass(2 * minutes);

    expect(await shown()).toBeUndefined();
  });
});

describe("when Spotify can't be reached", () => {
  it.each<[string, () => void]>([
    ['the network fails', () => plays(unreachable)],
    ['it answers with an error', () => plays(() => new Response('Oops', { status: 502 }))],
    ['its answer is not readable', () => plays(() => new Response('<!doctype html><title>Spotify</title>'))],
    ['its answer breaks off', () => plays(() => new Response('{"is_playing":tr'))],
    ['its answer is incomplete', () => plays(() => Response.json({}))],
    ['its answer does not say what is playing', () => plays(() => Response.json({ is_playing: true }))],
    ['it plays a track but leaves it out', () => plays(() => Response.json({ is_playing: true, currently_playing_type: 'track', item: null }))],
    ['its track has no title', () => plays(() => playing({ ...spotify.track, name: undefined }))],
    ['it asks to slow down', () => plays(askToWait(3600))],
    ['it gives no new access token', () => {
      spotify.token = () => new Response('Away', { status: 503 });
      // The one in hand runs out.
      vi.setSystemTime(Date.now() + 60 * minutes);
    }],
  ])('the track is still shown after 9 minutes and gone after 11, when %s', async (_, breakIt) => {
    await connect();
    await keepOpen(minutes);
    breakIt();

    await keepOpen(9 * minutes);
    expect(await shown()).toBe(current);

    await keepOpen(2 * minutes);
    expect(await shown()).toBeUndefined();
    expect(await answerTo('/signals')).not.toContain('Marbelune');
  });

  it('the track goes after 10 minutes also when no further check runs', async () => {
    await connect();
    await keepOpen(15 * seconds);
    plays(unreachable);
    await keepOpen(15 * seconds);
    const failed = start + checks.at(-1)! * seconds;

    // The clock moves, and no alarm goes off.
    vi.setSystemTime(failed + 10 * minutes - seconds);
    expect((await store().current()).record).toBeDefined();
    vi.setSystemTime(failed + 10 * minutes);

    expect((await store().current()).record).toBeUndefined();
  });

  it('the 10 minutes start anew once it has answered', async () => {
    await connect();
    await keepOpen(minutes);
    plays(unreachable);
    await keepOpen(8 * minutes);
    plays(() => playing());
    await keepOpen(minutes);
    plays(unreachable);

    await keepOpen(9 * minutes);

    expect(await shown()).toBe(current);
  });

  it('the track comes back once it answers again', async () => {
    await connect();
    await keepOpen(minutes);
    plays(unreachable);
    await keepOpen(11 * minutes);
    plays(() => playing());

    await keepOpen(15 * seconds);

    expect(await shown()).toBe(current);
  });
});

describe('how often Spotify is asked', () => {
  it('is once every 15 seconds while pages are open, however many', async () => {
    await connect();

    await keepOpen(minutes, { visitors: 50 });
    await keepOpen(minutes, { every: 5 * seconds });

    expect(checks).toEqual([0, 15, 30, 45, 60, 75, 90, 105, 120]);
  });

  it('is once an hour without a page', async () => {
    await connect();
    await keepOpen(15 * seconds);

    await pass(3 * 60 * minutes);

    expect(checks).toEqual([0, 3600, 7200, 10800]);
  });

  it('is not again for as long as it asks, with the track still there', async () => {
    await connect();
    await keepOpen(15 * seconds);
    plays(askToWait(300));
    await keepOpen(15 * seconds);
    plays(() => playing());

    await keepOpen(5 * minutes - 30 * seconds);

    expect(checks).toEqual([0, 15]);
    expect(await shown()).toBe(current);
    await keepOpen(30 * seconds);
    expect(checks).toEqual([0, 15, 315, 330]);
  });
});

describe('the login', () => {
  it('turns into an access token that is used until it runs out', async () => {
    await connect();

    await keepOpen(minutes);
    expect(grants()).toEqual([{ grant_type: 'refresh_token', refresh_token: 'made-up-refresh-token' }]);
    expect(spotify.asked[0]!.headers.get('authorization')).toBe(
      `Basic ${btoa('made-up-client-id:made-up-client-secret')}`,
    );

    spotify.token = tokens({ access_token: 'made-up-later-access' });
    vi.setSystemTime(start + 60 * minutes);
    await keepOpen(15 * seconds);

    expect(grants()).toHaveLength(2);
    expect(readWith()).toEqual([...Array(4).fill('Bearer made-up-access-token'), 'Bearer made-up-later-access']);
  });

  it('is replaced when Spotify sends a new one', async () => {
    await connect();
    spotify.token = tokens({ refresh_token: 'made-up-replacement' });
    await keepOpen(15 * seconds);
    spotify.token = tokens();
    vi.setSystemTime(start + 60 * minutes);
    await keepOpen(15 * seconds);
    vi.setSystemTime(start + 121 * minutes);

    await keepOpen(15 * seconds);

    expect(grants().map((grant) => grant['refresh_token'])).toEqual([
      'made-up-refresh-token',
      'made-up-replacement',
      'made-up-replacement',
    ]);
  });

  it('is replaced even when the rest of that answer is no use', async () => {
    await connect();
    spotify.token = () => Response.json({ refresh_token: 'made-up-replacement' });

    await keepOpen(15 * seconds);

    expect((await kept())['spotify:login']).toMatchObject({ refreshToken: 'made-up-replacement' });
  });

  it('gets a new access token when Spotify turns the old one down', async () => {
    await connect();
    await keepOpen(15 * seconds);
    plays(() => Response.json({ error: { status: 401, message: 'The access token expired' } }, { status: 401 }));
    await keepOpen(15 * seconds);
    spotify.token = tokens({ access_token: 'made-up-later-access' });
    plays(() => playing());

    await keepOpen(15 * seconds);

    expect(grants()).toHaveLength(2);
    expect(readWith().at(-1)).toBe('Bearer made-up-later-access');
  });

  it('that has expired is not tried again, until Vic signs in', async () => {
    await connect();
    await keepOpen(15 * seconds);
    spotify.token = () => Response.json({ error: 'invalid_grant', error_description: 'Refresh token expired' }, { status: 400 });
    vi.setSystemTime(start + 60 * minutes);

    await keepOpen(15 * seconds);

    expect(await shown()).toBeUndefined();
    const asked = spotify.asked.length;
    await keepOpen(60 * minutes, { every: minutes });
    await pass(3 * 60 * minutes);
    expect(spotify.asked).toHaveLength(asked);
    // Only when the top list was last asked for, which paces the next time.
    expect(Object.keys(await kept())).toEqual(['spotify:lately-asked']);
    // The rest of the page works as before.
    expect(await answerTo('/')).toContain(`${inHtml(profile.name)}</h1>`);

    spotify = Object.assign(spotify, { token: madeUpSpotify().token });
    await connect();
    await keepOpen(15 * seconds);
    expect(await shown()).toBe(current);
  });

  it('that is refused for another reason is kept and tried again', async () => {
    await connect();
    spotify.token = () => Response.json({ error: 'invalid_client' }, { status: 400 });
    await keepOpen(15 * seconds);
    spotify.token = tokens();

    await keepOpen(15 * seconds);

    expect(await shown()).toBe(current);
  });
});

describe('what is stored', () => {
  it('is the current track only', async () => {
    await connect();
    await keepOpen(15 * seconds);
    plays(() => playing(track('Sprocket Lullaby')));

    await keepOpen(15 * seconds);

    const stored = JSON.stringify(await runInDurableObject(store(), (_, state) => [...state.storage.kv.list()]));
    expect(stored).toContain('Sprocket Lullaby');
    // The session of the sign-in still holds what it read then, for its 15 minutes.
    vi.setSystemTime(start + 16 * minutes);
    await runInDurableObject(store(), (object) => object.alarm!());
    const later = JSON.stringify(await runInDurableObject(store(), (_, state) => [...state.storage.kv.list()]));
    expect(later).not.toContain('Marbelune Drizzle');
    expect(later.match(/Sprocket Lullaby/g)).toHaveLength(1);
  });

  it('is deleted by Disconnect', async () => {
    const vic = browser();
    await vic.signIn();
    await keepOpen(15 * seconds);
    expect(await shown()).toBe(current);

    await vic.form('/connect/disconnect');

    expect(await kept()).toEqual({});
    expect(await shown()).toBeUndefined();
  });

  it.each(['token', 'playing'] as const)('stays deleted when Disconnect comes while Spotify answers for %s', async (slow) => {
    const vic = browser();
    await vic.signIn();
    let asked = false;
    let disconnected = false;
    const usual = slow === 'token' ? tokens({ refresh_token: 'made-up-replacement' }) : () => playing();
    spotify.token = tokens();
    spotify[slow] = () => {
      asked = true;
      return usual();
    };
    const answer = globalThis.fetch;
    const late = vi.mocked(answer).getMockImplementation()!;
    vi.mocked(answer).mockImplementation(async (input, init) => {
      const response = await late(input, init);
      const url = new Request(input).url;
      // The Durable Object has to do its own waiting: another one can't end it.
      if (url.includes(slow === 'token' ? '/api/token' : '/currently-playing')) {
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
    expect(await shown()).toBeUndefined();
  });
});

describe('a page that is open', () => {
  const next = 'Now playing · Sprocket Lullaby · The Quillopods';

  it.each([
    ['15 seconds', 15 * seconds],
    ['a minute', minutes],
    ['half an hour', 30 * minutes],
  ])('gets what plays now, not what played at the check before, after %s', async (_, away) => {
    await connect();
    await keepOpen(15 * seconds);
    expect(await shown()).toBe(current);

    await pass(away);
    plays(() => playing(track('Sprocket Lullaby')));

    // One request, and nothing else runs in between.
    expect(await shown('/signals')).toBe(next);
  });
});

describe("the artist's picture", () => {
  const picture = 'https://i.scdn.co/image/made-up-artist';
  const pictured = (id: string) =>
    Response.json({
      id,
      name: 'The Quillopods',
      images: [640, 320, 160].map((size) => ({ url: `${picture}-${size}`, width: size, height: size })),
    });
  const artistAsked = () => spotify.asked.filter((request) => request.url.includes('/v1/artists/'));
  const colour = (name: keyof Covers) => () =>
    new Response(Uint8Array.from(atob(inject('covers')[name]), (byte) => byte.charCodeAt(0)), {
      headers: { 'Content-Type': 'image/jpeg' },
    });

  it('is on the page, with its colour, once the artist has been looked up', async () => {
    spotify.artist = pictured;
    spotify.cover = colour('red');
    await connect();

    await keepOpen(15 * seconds);

    expect(artistAsked().map((request) => new URL(request.url).pathname)).toEqual(['/v1/artists/made-up-quillopods']);
    for (const path of ['/', '/signals']) {
      const html = await answerTo(path);
      expect(html).toContain('data-testid="artist"');
      expect(html).toContain(`src="${picture}-320"`);
      expect(html).toMatch(/data-artist-tint="oklch\(0\.5 0\.4 \d+\)"/);
      expect(html).toMatch(/data-artist-theme-light="oklch\(/);
      expect(html).toMatch(/data-artist-theme-dark="oklch\(/);
    }
  });

  it('is asked for once, however long the same artist plays', async () => {
    spotify.artist = pictured;
    await connect();

    await keepOpen(minutes);

    expect(artistAsked()).toHaveLength(1);
    expect(await answerTo('/')).toContain(`src="${picture}-320"`);
  });

  it.each<[string, () => Response]>([
    ['has no picture', () => Response.json({ images: [] })],
    ['answers with an error', () => new Response('Oops', { status: 502 })],
    ['cannot be reached', unreachable],
  ])('is left out, and not asked for again, when the artist %s', async (_, answer) => {
    spotify.artist = answer;
    await connect();

    await keepOpen(minutes);

    expect(await shown()).toBe(current);
    expect(await answerTo('/')).not.toContain('data-testid="artist"');
    expect(await answerTo('/')).not.toContain('data-artist-');
    expect(artistAsked()).toHaveLength(1);
  });

  it('is dropped when another artist plays', async () => {
    spotify.artist = (id) => (id === 'made-up-quillopods' ? pictured(id) : Response.json({ images: [] }));
    await connect();
    await keepOpen(15 * seconds);
    expect(await answerTo('/')).toContain(`src="${picture}-320"`);

    plays(() => playing({ ...spotify.track, artists: [{ id: 'made-up-other', name: 'Oddny Brackwater' }] }));
    await keepOpen(15 * seconds);

    expect(await shown()).toBe('Now playing · Marbelune Drizzle · Oddny Brackwater');
    expect(await answerTo('/')).not.toContain('data-testid="artist"');
    expect(artistAsked().map((request) => new URL(request.url).pathname)).toEqual([
      '/v1/artists/made-up-quillopods',
      '/v1/artists/made-up-other',
    ]);
  });

  it('stays when the next track is by the same artist', async () => {
    spotify.artist = pictured;
    await connect();
    await keepOpen(15 * seconds);

    plays(() => playing(track('Sprocket Lullaby')));
    await keepOpen(15 * seconds);

    expect(await shown()).toBe('Now playing · Sprocket Lullaby · The Quillopods');
    expect(await answerTo('/')).toContain(`src="${picture}-320"`);
    expect(artistAsked()).toHaveLength(1);
  });
});
