/** A made-up Spotify, and a browser to sign in to it with. Not a test by itself. */
import { exports } from 'cloudflare:workers';
import { expect, vi } from 'vitest';
import { answerTo } from './clock.ts';

export const site = 'https://vtvc.nl';
// The secrets that vitest.config.ts gives the Worker, all made up.
export const allowed = 'made-up-account';

/** What the made-up Spotify says. A test changes what it needs to. */
export function madeUpSpotify() {
  const cover = [640, 300, 64].map((size) => ({ url: `https://i.scdn.co/image/made-up-${size}`, width: size, height: size }));
  const track = {
    id: 'made-up',
    name: 'Marbelune Drizzle',
    artists: [{ id: 'made-up-quillopods', name: 'The Quillopods' }],
    is_local: false,
    external_urls: { spotify: 'https://open.spotify.com/track/made-up' },
    album: { name: 'Teatime on Orvathe', images: cover },
  };
  const topTrack = {
    ...track,
    name: 'Kitestring Vellamy',
    album: {
      name: 'Umbrella Weather',
      artists: [{ id: 'made-up-fennick', name: 'Fennick Mollusco' }, { name: 'Oddny Brackwater' }],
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
    // `id` differs from the allowed value on purpose: only `account_id` may decide.
    me: (): Response => Response.json({ account_id: allowed, id: 'made-up-user' }),
    playing: (): Response => Response.json({ is_playing: true, currently_playing_type: 'track', item: track }),
    top: (): Response => Response.json({ items: [topTrack] }),
    /** An artist, in Spotify's format, widest picture first. The default is one without a picture. */
    artist: (id: string): Response => Response.json({ id, name: 'Made-up artist', images: [] }),
    /** What Spotify's picture server answers. A test that is about colour puts a picture here. */
    cover: (): Response => new Response('No such cover', { status: 404 }),
    track,
    /** Every request that reached it. */
    asked: [] as { url: string; method: string; headers: Headers; body: string }[],
  };
}

/**
 * Puts the made-up Spotify in place of the real one. Any other request goes to `otherwise`, and
 * fails without it.
 */
export function spotifyAnswers(spotify: ReturnType<typeof madeUpSpotify>, otherwise?: (url: string) => Response) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { url, method, headers } = request;
    const { host, pathname } = new URL(url);
    const [, artistId] = (host + pathname).match(/^api\.spotify\.com\/v1\/artists\/([^/]+)$/) ?? [];
    const answer = host === 'i.scdn.co' ? () => spotify.cover() : artistId ? () => spotify.artist(artistId) : {
      'accounts.spotify.com/api/token': spotify.token,
      'api.spotify.com/v1/me': spotify.me,
      'api.spotify.com/v1/me/player/currently-playing': spotify.playing,
      'api.spotify.com/v1/me/top/tracks': spotify.top,
    }[host + pathname];
    if (!answer) {
      if (otherwise) return otherwise(url);
      throw new Error(`No made-up answer for ${url}`);
    }
    // Read here: only the Durable Object that asks can.
    spotify.asked.push({ url, method, headers, body: await request.text() });
    return answer();
  });
}

/** The music Signal, as a visitor reads it in the first response. */
export async function shown(path = '/') {
  const html = await answerTo(path);
  const [, signal] = html.match(/data-testid="words"[^>]*>(.*?)<svg/s) ?? [];
  if (!signal) {
    for (const gone of ['Now playing', 'Lately', 'i.scdn.co', 'Spotify']) expect(html).not.toContain(gone);
    return undefined;
  }
  return [...signal.matchAll(/<(?:small|b|span)[^>]*>([^<]+)</g)].map(([, text]) => text).join(' · ');
}

/** One browser: it keeps its cookies, and sends the site's own address with a form. */
export function browser() {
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
