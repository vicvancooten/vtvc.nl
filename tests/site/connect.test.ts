import { reset, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const site = 'https://vtvc.nl';
// The secrets that vitest.config.ts gives the Worker, all made up.
const allowed = 'made-up-account';

/** What the made-up Spotify says. A test changes what it needs to. */
function madeUpSpotify() {
  const cover = [640, 300, 64].map((size) => ({ url: `https://i.scdn.co/image/made-up-${size}`, width: size, height: size }));
  const track = {
    name: 'Marbelune Drizzle',
    artists: [{ name: 'The Quillopods' }],
    is_local: false,
    external_urls: { spotify: 'https://open.spotify.com/track/made-up' },
    album: { name: 'Teatime on Orvathe', images: cover },
  };
  const topTrack = {
    ...track,
    name: 'Kitestring Vellamy',
    album: {
      name: 'Umbrella Weather',
      artists: [{ name: 'Fennick Mollusco' }, { name: 'Oddny Brackwater' }],
      images: cover,
      external_urls: { spotify: 'https://open.spotify.com/album/made-up' },
    },
  };
  return {
    token: (): Response =>
      Response.json({
        access_token: 'made-up-access-token',
        token_type: 'Bearer',
        expires_in: 3600,
        refresh_token: 'made-up-refresh-token',
        scope: 'user-read-currently-playing user-top-read',
      }),
    // `id` is the allowed value on purpose: only `account_id` may decide.
    me: (): Response => Response.json({ account_id: allowed, id: 'made-up-user' }),
    playing: (): Response => Response.json({ is_playing: true, currently_playing_type: 'track', item: track }),
    top: (): Response => Response.json({ items: [topTrack] }),
    track,
    /** Every request that reached it. */
    asked: [] as { url: string; method: string; headers: Headers; body: string }[],
  };
}

let spotify: ReturnType<typeof madeUpSpotify>;
let logged: unknown[];

function now(time: string) {
  vi.setSystemTime(new Date(time));
}

beforeEach(() => {
  // Years ahead, so that a planned check never runs by itself.
  vi.useFakeTimers({ toFake: ['Date'] });
  now('2030-01-15T12:00+01:00');
  spotify = madeUpSpotify();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { url, method, headers } = request;
    // Read here: only the Durable Object that asks can.
    spotify.asked.push({ url, method, headers, body: await request.text() });
    const { host, pathname } = new URL(request.url);
    const answer = {
      'accounts.spotify.com/api/token': spotify.token,
      'api.spotify.com/v1/me': spotify.me,
      'api.spotify.com/v1/me/player/currently-playing': spotify.playing,
      'api.spotify.com/v1/me/top/tracks': spotify.top,
    }[host + pathname];
    if (!answer) throw new Error(`No made-up answer for ${request.url}`);
    return answer();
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

/** One browser: it keeps its cookies, and sends the site's own address with a form. */
function browser() {
  const cookies = new Map<string, string>();
  const seen: string[] = [];

  async function send(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (cookies.size) headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    const response = await exports.default!.fetch(new URL(path, site).href, { ...init, headers, redirect: 'manual' });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/)!;
      if (/expires=Thu, 01 Jan 1970|max-age=0/i.test(cookie)) cookies.delete(name!);
      else cookies.set(name!, value!);
    }
    const body = await response.text();
    seen.push(JSON.stringify([...response.headers]), body);
    return { status: response.status, headers: response.headers, body, to: response.headers.get('location') };
  }

  const form = (path: string, headers: Record<string, string> = { Origin: site }) =>
    send(path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: '' });

  /** Presses "Connect Spotify", and says which state Spotify has to send back. */
  async function start() {
    const { status, to } = await form('/connect/login');
    expect(status).toBe(303);
    return new URL(to!).searchParams.get('state')!;
  }

  /** Comes back from Spotify, as after agreeing there. */
  const comeBack = (state: string) => send(`/connect/callback?code=made-up-code&state=${state}`);

  return {
    cookies,
    seen,
    send,
    form,
    start,
    comeBack,
    async signIn() {
      const { to } = await comeBack(await start());
      return send(to!);
    },
    open: (path = '/connect') => send(path),
  };
}

/** The button that only a session gets. */
const disconnectForm = 'action="/connect/disconnect"';

/** The page's words, as a visitor reads them. */
const words = (html: string) =>
  html
    .replace(/^.*<body[^>]*>/s, '')
    .replace(/<[^>]*>/g, ' ')
    .replaceAll('&#39;', "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Everything the Durable Object keeps of Spotify. Nothing shows it to the outside, by design. */
const kept = () =>
  runInDurableObject(exports.SignalStore.getByName('signals'), (_, state) =>
    Object.fromEntries(state.storage.kv.list({ prefix: 'spotify:' })),
  );
const keptLogin = async () => (await kept())['spotify:login'];

function expectRefused(page: { status: number; body: string }) {
  expect(page.status).toBe(200);
  expect(words(page.body)).toContain('Connect Spotify');
  expect(page.body).not.toContain(disconnectForm);
}

describe('a stranger', () => {
  it('sees only what is read, shown and stored, and a button to connect', async () => {
    const { status, body } = await browser().open();

    expect(status).toBe(200);
    expect(words(body)).toMatch(/Read .*Shown .*Stored .*Connect Spotify$/);
    expect(body).not.toContain(disconnectForm);
    expect(body).not.toContain('<a ');
    expect(spotify.asked).toEqual([]);
  });

  it('sees the same after Vic signed in elsewhere', async () => {
    const stranger = await browser().open();
    await browser().signIn();

    expect((await browser().open()).body).toBe(stranger.body);
  });

  it.each(['/connect', '/connect?result=refused', '/connect/callback', '/connect/reminder.ics'])(
    'is never offered %s by a search engine',
    async (path) => {
      const { headers } = await browser().send(path);

      expect(headers.get('x-robots-tag')).toBe('noindex');
      expect(headers.get('cache-control')).toBe('no-store');
    },
  );

  it('finds no link to the page', async () => {
    for (const path of ['/', '/nothing-here']) {
      expect((await browser().send(path)).body).not.toContain('/connect');
    }
  });
});

describe('signing in', () => {
  it('asks Spotify for what is playing and the top list, and for nothing else', async () => {
    const vic = browser();

    const { status, to, headers } = await vic.form('/connect/login');

    expect(status).toBe(303);
    const address = new URL(to!);
    expect(address.origin + address.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(Object.fromEntries(address.searchParams)).toEqual({
      client_id: 'made-up-client-id',
      response_type: 'code',
      redirect_uri: 'https://vtvc.nl/connect/callback',
      scope: 'user-read-currently-playing user-top-read',
      state: expect.stringMatching(/^[\w-]{40,}$/),
      show_dialog: 'true',
    });
    expect(headers.getSetCookie()).toEqual([expect.stringMatching(/^__Host-.*HttpOnly.*Secure.*SameSite=Lax/i)]);
  });

  it('returns to the address it started from', async () => {
    const response = await exports.default!.fetch('https://vtvc-nl.vtvc.workers.dev/connect/login', {
      method: 'POST',
      headers: { Origin: 'https://vtvc-nl.vtvc.workers.dev' },
      redirect: 'manual',
    });

    expect(new URL(response.headers.get('location')!).searchParams.get('redirect_uri')).toBe(
      'https://vtvc-nl.vtvc.workers.dev/connect/callback',
    );
  });

  it('is not started by another website', async () => {
    const { status } = await browser().form('/connect/login', { Origin: 'https://evil.example' });

    expect(status).toBe(403);
    expect(await kept()).toEqual({});
  });

  it('shows what was just read, an end date 180 days away, a reminder and Disconnect', async () => {
    const page = await browser().signIn();

    expect(page.status).toBe(200);
    expect(words(page.body)).toContain('Now playing Marbelune Drizzle · The Quillopods');
    expect(words(page.body)).toContain('Lately Umbrella Weather · Fennick Mollusco, Oddny Brackwater');
    expect(page.body).toContain('href="https://open.spotify.com/track/made-up"');
    expect(page.body).toContain('href="https://open.spotify.com/album/made-up"');
    expect(words(page.body)).toContain('ends on 14 July 2030');
    expect(words(page.body)).toContain('Add a reminder for 14 June 2030');
    expect(page.body).toContain('href="/connect/reminder.ics"');
    expect(page.body).toContain(disconnectForm);
  });

  it('asks Spotify with the right secrets and questions', async () => {
    await browser().signIn();

    const [token, ...rest] = spotify.asked;
    expect(token!.method).toBe('POST');
    expect(token!.headers.get('authorization')).toBe(`Basic ${btoa('made-up-client-id:made-up-client-secret')}`);
    expect(Object.fromEntries(new URLSearchParams(token!.body))).toEqual({
      grant_type: 'authorization_code',
      code: 'made-up-code',
      redirect_uri: 'https://vtvc.nl/connect/callback',
    });
    for (const request of rest) expect(request.headers.get('authorization')).toBe('Bearer made-up-access-token');
    expect(rest.map((request) => new URL(request.url).search)).toContain('?time_range=short_term&limit=1');
  });

  it('keeps the login token from the browser and the log', async () => {
    const vic = browser();

    await vic.signIn();
    await vic.send('/connect/reminder.ics');
    await vic.open('/');
    await vic.open('/signals');

    expect(await keptLogin()).toMatchObject({ refreshToken: 'made-up-refresh-token' });
    for (const text of [...vic.seen, ...logged.map(String)]) {
      expect(text).not.toContain('made-up-refresh-token');
      expect(text).not.toContain('made-up-access-token');
      expect(text).not.toContain('made-up-client-secret');
    }
  });

  it.each<[string, () => Response, string]>([
    ['nothing plays', () => new Response(null, { status: 204 }), 'Now playing Nothing'],
    ['the music is paused', () => Response.json({ is_playing: false, currently_playing_type: 'track', item: {} }), 'Now playing Nothing'],
    ['a podcast plays', () => Response.json({ is_playing: true, currently_playing_type: 'episode', item: null }), 'Now playing Nothing'],
    ['a local file plays', () => {
      const item = { ...madeUpSpotify().track, is_local: true };
      return Response.json({ is_playing: true, currently_playing_type: 'track', item });
    }, 'Now playing Nothing'],
    ['Spotify fails to say', () => new Response('Oops', { status: 502 }), "Now playing Spotify didn't answer"],
  ])('says so when %s', async (_, answer, expected) => {
    spotify.playing = answer;

    const page = await browser().signIn();

    expect(words(page.body)).toContain(expected);
    expect(words(page.body)).toContain('ends on 14 July 2030');
  });

  it('says so when the top list is empty', async () => {
    spotify.top = () => Response.json({ items: [] });

    expect(words((await browser().signIn()).body)).toContain('Lately Nothing');
  });

  it('again replaces the login and starts a new 180 days', async () => {
    const vic = browser();
    await vic.signIn();
    now('2030-05-01T12:00+02:00');
    spotify.token = () => Response.json({ access_token: 'made-up-second-access', refresh_token: 'made-up-second-refresh' });

    const page = await vic.signIn();

    expect(words(page.body)).toContain('ends on 28 October 2030');
    expect(await keptLogin()).toEqual({ refreshToken: 'made-up-second-refresh', signedInAt: Date.now() });
  });

  it('gives a session that ends', async () => {
    const vic = browser();
    await vic.signIn();

    now('2030-01-15T12:14+01:00');
    expect((await vic.open()).body).toContain(disconnectForm);

    now('2030-01-15T12:16+01:00');
    expectRefused(await vic.open());
    expect((await vic.send('/connect/reminder.ics')).status).toBe(403);
    // What was read goes with it. The login stays.
    expect(Object.keys(await kept())).toEqual(['spotify:login']);
  });

  it('can only be done with the allowed account, also when Vic is connected', async () => {
    const vic = browser();
    const before = (await vic.signIn()).body;
    const login = await keptLogin();
    spotify.me = () => Response.json({ account_id: 'someone-else', id: allowed });
    spotify.token = () => Response.json({ access_token: 'their-access', refresh_token: 'their-refresh' });

    const page = await browser().signIn();

    expectRefused(page);
    expect(words(page.body)).toContain("That Spotify account isn't the one for this site. Nothing changed.");
    expect(spotify.asked.filter((request) => request.url.includes('/me/'))).toHaveLength(2);
    expect(await keptLogin()).toEqual(login);
    expect((await vic.open()).body).toBe(before);
  });

  it.each<[string, () => void]>([
    ['Spotify refuses the code', () => (spotify.token = () => Response.json({ error: 'invalid_grant' }, { status: 400 }))],
    ['Spotify gives no login token', () => (spotify.token = () => Response.json({ access_token: 'made-up-access-token' }))],
    ["Spotify doesn't say whose it is", () => (spotify.me = () => new Response('Oops', { status: 500 }))],
    ['Spotify leaves the account out', () => (spotify.me = () => Response.json({ id: allowed }))],
  ])('changes nothing when %s', async (_, breakIt) => {
    breakIt();

    const page = await browser().signIn();

    expectRefused(page);
    expect(await kept()).toEqual({});
  });
});

describe('a return link', () => {
  async function expectNothing(page: { status: number; to: string | null }, visitor = browser()) {
    expect(page.status).toBe(303);
    expectRefused(await visitor.open(page.to!));
    expect(spotify.asked).toEqual([]);
    expect(await keptLogin()).toBeUndefined();
  }

  it('is worth nothing in a browser that did not start the sign-in', async () => {
    const attacker = browser();
    const state = await attacker.start();

    await expectNothing(await browser().comeBack(state));
  });

  it('with a made-up state is worth nothing, even with a cookie to match', async () => {
    const vic = browser();
    await vic.start();
    const [name] = vic.cookies.keys();
    vic.cookies.set(name!, 'forged');

    await expectNothing(await vic.comeBack('forged'), vic);
  });

  it('with another state than the browser started with is worth nothing', async () => {
    const vic = browser();
    const other = await browser().start();
    await vic.start();

    await expectNothing(await vic.comeBack(other), vic);
  });

  it('works only once', async () => {
    const vic = browser();
    const state = await vic.start();
    const [cookie] = vic.cookies;
    await vic.comeBack(state);
    spotify.asked.length = 0;
    const login = await keptLogin();

    // Even a browser that held on to the cookie.
    vic.cookies.set(...cookie!);
    const again = await vic.comeBack(state);

    expect(again.to).toBe('/connect?result=failed');
    expect(spotify.asked).toEqual([]);
    expect(await keptLogin()).toEqual(login);
  });

  it('goes stale', async () => {
    const vic = browser();
    const state = await vic.start();
    now('2030-01-15T12:11+01:00');

    await expectNothing(await vic.comeBack(state), vic);
  });

  it('from a sign-in called off at Spotify changes nothing', async () => {
    const vic = browser();
    const state = await vic.start();

    await expectNothing(await vic.send(`/connect/callback?error=access_denied&state=${state}`), vic);
  });
});

describe('the calendar reminder', () => {
  it('falls 30 days before the end date and links back to the page', async () => {
    const vic = browser();
    await vic.signIn();

    const { status, headers, body } = await vic.send('/connect/reminder.ics');

    expect(status).toBe(200);
    expect(headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    // Unfolded, as a calendar reads it.
    const calendar = body.replaceAll('\r\n ', '');
    expect(calendar).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n.*END:VEVENT\r\nEND:VCALENDAR\r\n$/s);
    expect(calendar).toContain('\r\nDTSTART;VALUE=DATE:20300614\r\n');
    expect(calendar).toContain('\r\nDTEND;VALUE=DATE:20300615\r\n');
    expect(calendar).toContain('\r\nURL:https://vtvc.nl/connect\r\n');
    expect(calendar).toContain('BEGIN:VALARM\r\n');
    for (const line of body.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
  });

  it('is only for whoever just signed in', async () => {
    await browser().signIn();

    expect((await browser().send('/connect/reminder.ics')).status).toBe(403);
  });
});

describe('Disconnect', () => {
  it('deletes the login and all Spotify data at once', async () => {
    const vic = browser();
    await vic.signIn();
    await browser().start();
    // Whatever else is kept of Spotify goes too, and nothing else does.
    await runInDurableObject(exports.SignalStore.getByName('signals'), (_, state) => {
      state.storage.kv.put('spotify:lately', { title: 'Umbrella Weather' });
      state.storage.kv.put('birds', { species: { count: 0, day: '2030-01-15' } });
    });

    const { status, to } = await vic.form('/connect/disconnect');

    expect(status).toBe(303);
    expect(await kept()).toEqual({});
    const page = await vic.open(to!);
    expectRefused(page);
    expect(words(page.body)).toContain('Disconnected.');
    expect(vic.cookies.size).toBe(0);
    await runInDurableObject(exports.SignalStore.getByName('signals'), (_, state) => {
      expect(state.storage.kv.get('birds')).toBeDefined();
    });
  });

  it.each<[string, (vic: ReturnType<typeof browser>) => Promise<{ status: number }>]>([
    ['without a session', () => browser().form('/connect/disconnect')],
    ['with a made-up session', (vic) => {
      for (const name of vic.cookies.keys()) vic.cookies.set(name, 'made-up-session');
      return vic.form('/connect/disconnect');
    }],
    ['with an expired session', (vic) => {
      now('2030-01-15T12:16+01:00');
      return vic.form('/connect/disconnect');
    }],
    ['from another website', (vic) => vic.form('/connect/disconnect', { Origin: 'https://evil.example' })],
    ['from a neighbouring address', (vic) => vic.form('/connect/disconnect', { Origin: 'https://birb.vtvc.nl' })],
    ['from nowhere in particular', (vic) => vic.form('/connect/disconnect', {})],
    ['from another website, as data', (vic) =>
      vic.send('/connect/disconnect', {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: '{}',
      })],
  ])('is refused %s', async (_, attempt) => {
    const vic = browser();
    await vic.signIn();
    const login = await keptLogin();

    expect((await attempt(vic)).status).toBe(403);
    expect(await keptLogin()).toEqual(login);
  });

  it('is not done by following a link', async () => {
    const vic = browser();
    await vic.signIn();

    const { status } = await vic.send('/connect/disconnect');

    expect(status).toBe(404);
    expect(await keptLogin()).toBeDefined();
  });
});

it('forgets what was read once the session has ended, also when nobody comes back', async () => {
  await browser().signIn();
  now('2030-01-15T13:00+01:00');
  spotify.playing = () => new Response(null, { status: 204 });
  vi.mocked(globalThis.fetch).mockImplementation(async () => new Response('Away', { status: 503 }));

  await runInDurableObject(exports.SignalStore.getByName('signals'), (store) => store.alarm!());

  expect(Object.keys(await kept())).toEqual(['spotify:login']);
});
