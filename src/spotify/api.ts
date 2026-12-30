/**
 * What the site asks Spotify, as its documentation describes it. Each answer is turned into our own
 * terms and everything else is dropped. Only the Durable Object calls this, so that no token leaves
 * it. An error says what was asked and how it ended, and never holds any of the answer.
 */
import { heedSlowDown } from '../signals/timetable.ts';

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
  /** The album a playing track is on. Left out with Lately, whose title says it, and when unknown. */
  album?: string | undefined;
  /** The first artist's Spotify ID, to look their picture up with. Left out when unknown. */
  artistId?: string | undefined;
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

/** Spotify said no. */
export class Refused extends Error {
  readonly status: number;
  /** The login token is no good any more: it ran out, or was withdrawn. Only signing in helps. */
  readonly loginEnded: boolean;

  constructor(status: number, what: string, loginEnded: boolean) {
    super(`Spotify answered ${status} when asked ${what}`);
    this.status = status;
    this.loginEnded = loginEnded;
  }
}

/** Turns the code that someone brought back into the tokens of their account. */
export async function redeemCode(app: App, code: string, redirectUri: string) {
  const { accessToken, refreshToken } = await askForTokens(app, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  });
  if (!accessToken || !refreshToken) throw new Error('Spotify gave no tokens');
  return { accessToken, refreshToken };
}

/**
 * A new access token for the login token. Spotify may send a new login token along, which then has
 * to take the old one's place.
 */
export const refreshTokens = (app: App, refreshToken: string) =>
  askForTokens(app, { grant_type: 'refresh_token', refresh_token: refreshToken });

/** What the token endpoint hands out. Whatever it leaves out is left out here too. */
async function askForTokens(app: App, grant: Record<string, string>) {
  const response = await ask('https://accounts.spotify.com/api/token', 'for a token', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${app.clientId}:${app.clientSecret}`)}` },
    body: new URLSearchParams(grant),
  });
  const answer = await read<{ access_token?: unknown; refresh_token?: unknown; expires_in?: unknown }>(
    response,
    'for a token',
  );
  const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
  return {
    accessToken: text(answer.access_token),
    refreshToken: text(answer.refresh_token),
    /** How long the access token works, in seconds. */
    expiresIn: typeof answer.expires_in === 'number' ? answer.expires_in : 0,
  };
}

/** Whose token it is, by `account_id`. Spotify advises against recognising an account by `id`. */
export async function accountId(accessToken: string) {
  const { account_id: account } = (await get<{ account_id?: unknown }>(accessToken, 'me')) ?? {};
  if (typeof account !== 'string' || !account) throw new Error('Spotify left the account out');
  return account;
}

/**
 * The track that is playing, with its Spotify track ID. Music only: a podcast, an audiobook or a local
 * file is nothing. With it comes the narrowest cover there is, to work the colour out of.
 */
export async function nowPlaying(
  accessToken: string,
): Promise<{ id: string | undefined; music: Music; thumbnail: string } | undefined> {
  const answer = await get<{ is_playing?: unknown; currently_playing_type?: string; item?: Track | null }>(
    accessToken,
    'me/player/currently-playing',
  );
  if (!answer) return undefined;
  const { is_playing, currently_playing_type, item } = answer;
  // Half an answer says nothing, not even that the music stopped.
  if (typeof is_playing !== 'boolean') throw new Error('Spotify left out whether it is playing');
  if (is_playing && typeof currently_playing_type !== 'string') throw new Error('Spotify left out what is playing');
  if (!is_playing || currently_playing_type !== 'track') return undefined;
  if (!item) throw new Error('Spotify left the track out');
  if (item.is_local) return undefined;
  if (!item.name) throw new Error('Spotify left the title out');
  const images = item.album?.images;
  const shown = music(item.name, item.artists, item.external_urls?.spotify, images);
  const album = item.album?.name;
  return shown && { id: item.id, music: { ...shown, ...(album && { album }) }, thumbnail: narrowest(images) ?? shown.cover };
}

/**
 * The album of the track at the top of Spotify's own list over about four weeks, with the narrowest
 * cover there is, to work the colour out of.
 */
export async function lately(accessToken: string): Promise<{ music: Music; thumbnail: string } | undefined> {
  const { items } = (await get<{ items?: Track[] }>(accessToken, 'me/top/tracks?time_range=short_term&limit=1')) ?? {};
  if (!Array.isArray(items)) throw new Error('Spotify sent no top list');
  if (!items.length) return undefined;
  const album = items[0]?.album;
  if (!album) throw new Error('Spotify left the album out');
  if (!album.name) throw new Error('Spotify left the title out');
  const shown = music(album.name, album.artists, album.external_urls?.spotify, album.images);
  return shown && { music: shown, thumbnail: narrowest(album.images) ?? shown.cover };
}

/**
 * The picture of an artist, as it is shown, with the narrowest there is, to work the colour out of.
 * Nothing for an artist without one.
 */
export async function artistPicture(
  accessToken: string,
  id: string,
): Promise<{ image: string; thumbnail: string } | undefined> {
  const { images } = (await get<{ images?: Image[] }>(accessToken, `artists/${encodeURIComponent(id)}`)) ?? {};
  const image = (images?.findLast((one) => (one.width ?? 0) >= 300 && one.url) ?? images?.find((one) => one.url))?.url;
  return image ? { image, thumbnail: narrowest(images) ?? image } : undefined;
}

interface Artist {
  id?: string;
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
  id?: string;
  name?: string;
  artists?: Artist[];
  album?: Album;
  is_local?: boolean;
  external_urls?: { spotify?: string };
}

/** Spotify lists the widest first, so the narrowest is the last one with an address. */
const narrowest = (images: Image[] | undefined) => images?.findLast((image) => image.url)?.url;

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
  const artistId = artists[0]?.id;
  return {
    title,
    artist: artists.flatMap((artist) => artist.name ?? []).join(', '),
    link,
    cover,
    ...(artistId && { artistId }),
  };
}

/** Reads from the Web API. Nothing for an answer without content, such as when nothing plays. */
async function get<Answer extends object>(accessToken: string, path: string): Promise<Partial<Answer> | undefined> {
  const what = `for ${path.split('?')[0]}`;
  const response = await ask(`https://api.spotify.com/v1/${path}`, what, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return response.status === 204 ? undefined : read<Answer>(response, what);
}

async function ask(address: string, what: string, init: RequestInit) {
  const response = await fetch(address, { ...init, signal: AbortSignal.timeout(10_000) });
  heedSlowDown(response);
  if (!response.ok) {
    const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
    throw new Refused(response.status, what, answer?.error === 'invalid_grant');
  }
  return response;
}

async function read<Answer extends object>(response: Response, what: string): Promise<Answer> {
  // The parser's own error would quote the answer, which may hold a token.
  const answer: unknown = await response.json().catch(() => null);
  if (typeof answer !== 'object' || !answer) throw new Error(`Spotify's answer ${what} can't be read`);
  return answer as Answer;
}
