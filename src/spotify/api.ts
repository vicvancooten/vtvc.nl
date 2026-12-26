/**
 * What the site asks Spotify, as its documentation describes it. Each answer is turned into our own
 * terms and everything else is dropped. Only the Durable Object calls this, so that no token leaves
 * it. An error says what was asked and how it ended, and never holds any of the answer.
 */

/** What is playing now and the top list, and nothing else. */
export const scopes = 'user-read-currently-playing user-top-read';

/** The app as it is registered with Spotify. */
export interface App {
  clientId: string;
  clientSecret: string;
}

/** A track or album, with what is needed to show it. */
export interface Music {
  /** The track, or with Lately the album. */
  title: string;
  artist: string;
  /** The track or album on Spotify. */
  link: string;
  /** Where the cover is loaded from: Spotify's own servers. */
  cover: string;
}

/** Where someone agrees, at Spotify, that the site may read. */
export function authorizeAddress(clientId: string, redirectUri: string, state: string) {
  const query = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: scopes,
    state,
    // Also when agreed before: signing in again is a choice, and may be with another account.
    show_dialog: 'true',
  });
  return `https://accounts.spotify.com/authorize?${query}`;
}

/** Turns the code that someone brought back into the tokens of their account. */
export async function redeemCode(app: App, code: string, redirectUri: string) {
  const response = await ask('https://accounts.spotify.com/api/token', 'for a token', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${app.clientId}:${app.clientSecret}`)}` },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
  });
  const answer = await read<{ access_token?: unknown; refresh_token?: unknown }>(response, 'for a token');
  const { access_token: accessToken, refresh_token: refreshToken } = answer;
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') {
    throw new Error('Spotify gave no tokens');
  }
  return { accessToken, refreshToken };
}

/** Whose token it is, by `account_id`. Spotify advises against recognising an account by `id`. */
export async function accountId(accessToken: string) {
  const { account_id: account } = await get<{ account_id?: unknown }>(accessToken, 'me');
  if (typeof account !== 'string' || !account) throw new Error('Spotify left the account out');
  return account;
}

/** The track that is playing. Music only: a podcast, an audiobook or a local file is nothing. */
export async function nowPlaying(accessToken: string): Promise<Music | undefined> {
  const answer = await get<{ is_playing?: boolean; currently_playing_type?: string; item?: Track | null }>(
    accessToken,
    'me/player/currently-playing',
  );
  const { is_playing, currently_playing_type, item } = answer;
  if (!is_playing || currently_playing_type !== 'track' || !item || item.is_local) return undefined;
  return music(item.name, item.artists, item.external_urls?.spotify, item.album?.images);
}

/** The album of the track at the top of Spotify's own list over about four weeks. */
export async function lately(accessToken: string): Promise<Music | undefined> {
  const { items } = await get<{ items?: Track[] }>(accessToken, 'me/top/tracks?time_range=short_term&limit=1');
  if (!Array.isArray(items)) throw new Error('Spotify sent no top list');
  const album = items[0]?.album;
  return album && music(album.name, album.artists, album.external_urls?.spotify, album.images);
}

interface Artist {
  name?: string;
}

interface Image {
  url?: string;
  width?: number | null;
}

interface Album {
  name?: string;
  artists?: Artist[];
  images?: Image[];
  external_urls?: { spotify?: string };
}

interface Track {
  name?: string;
  artists?: Artist[];
  album?: Album;
  is_local?: boolean;
  external_urls?: { spotify?: string };
}

/** Nothing without a cover and a link to Spotify: its rules ask to show both. */
function music(
  title: string | undefined,
  artists: Artist[] = [],
  link: string | undefined,
  images: Image[] = [],
): Music | undefined {
  // Widest first. The narrowest that still looks sharp as a cover, or else the widest.
  const cover = (images.findLast((image) => (image.width ?? 0) >= 300) ?? images[0])?.url;
  if (!title || !link || !cover) return undefined;
  return { title, artist: artists.flatMap((artist) => artist.name ?? []).join(', '), link, cover };
}

/** Reads from the Web API. An answer without content, such as when nothing plays, comes back empty. */
async function get<Answer extends object>(accessToken: string, path: string): Promise<Partial<Answer>> {
  const what = `for ${path.split('?')[0]}`;
  const response = await ask(`https://api.spotify.com/v1/${path}`, what, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return response.status === 204 ? {} : read<Answer>(response, what);
}

async function ask(address: string, what: string, init: RequestInit) {
  const response = await fetch(address, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Spotify answered ${response.status} when asked ${what}`);
  return response;
}

async function read<Answer extends object>(response: Response, what: string): Promise<Answer> {
  // The parser's own error would quote the answer, which may hold a token.
  const answer: unknown = await response.json().catch(() => null);
  if (typeof answer !== 'object' || !answer) throw new Error(`Spotify's answer ${what} can't be read`);
  return answer as Answer;
}
