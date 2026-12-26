/**
 * Vic's login to Spotify, kept by the Durable Object: signing in, the short session that follows
 * and disconnecting. The login token stays here.
 *
 * Every key starts with `spotify:`, so that Disconnect finds all Spotify data. Keep it that way for
 * whatever is stored of Spotify.
 */
import type { Connection, Finished, Heard } from '../connect/types.ts';
import { accountId, authorizeAddress, lately, nowPlaying, redeemCode, type Music } from './api.ts';

const minute = 60_000;
const day = 24 * 60 * minute;

/** How long Spotify takes to say that someone agreed. */
export const signInTime = 10 * minute;
/** How long the browser that signed in sees more than a stranger. */
export const sessionTime = 15 * minute;
/** Spotify ends a login this long after someone agreed, and doesn't say when that is. */
const loginTime = 180 * day;

const loginKey = 'spotify:login';
const sessionKey = 'spotify:session';
const stateKey = (state: string) => `spotify:state:${state}`;

export interface Login {
  refreshToken: string;
  signedInAt: number;
}

interface Session {
  id: string;
  expiresAt: number;
  playing: Heard;
  lately: Heard;
}

/** Secrets of the Worker in Cloudflare. See .env.example. */
type Secrets = Pick<Cloudflare.Env, 'SPOTIFY_CLIENT_ID' | 'SPOTIFY_CLIENT_SECRET' | 'SPOTIFY_ACCOUNT_ID'>;

export class SpotifyLogin {
  readonly #kv: SyncKvStorage;
  readonly #secrets: Secrets;

  constructor(kv: SyncKvStorage, secrets: Secrets) {
    this.#kv = kv;
    this.#secrets = secrets;
  }

  /** Begins a sign-in. Its state is good for one return, within a short time. */
  start(redirectUri: string) {
    this.tidy();
    const state = random();
    this.#kv.put<number>(stateKey(state), Date.now() + signInTime);
    return { to: authorizeAddress(this.#secrets.SPOTIFY_CLIENT_ID ?? '', redirectUri, state), state };
  }

  /**
   * Finishes a sign-in. Nothing changes unless it is the allowed account. `code` is missing when
   * the person called it off at Spotify.
   */
  async finish(state: string, code: string | null, redirectUri: string): Promise<Finished> {
    // Spent before anything is waited for, so that the same link can't be used a second time.
    const expiresAt = this.#kv.get<number>(stateKey(state));
    this.#kv.delete(stateKey(state));
    if (!expiresAt || Date.now() >= expiresAt || !code) return { result: 'failed' };

    const app = { clientId: this.#secrets.SPOTIFY_CLIENT_ID ?? '', clientSecret: this.#secrets.SPOTIFY_CLIENT_SECRET ?? '' };
    try {
      const { accessToken, refreshToken } = await redeemCode(app, code, redirectUri);
      // No account id is empty, so without the secret everyone is refused.
      if ((await accountId(accessToken)) !== this.#secrets.SPOTIFY_ACCOUNT_ID) return { result: 'refused' };

      const [playing, album] = await Promise.all([heard(nowPlaying(accessToken)), heard(lately(accessToken))]);
      const now = Date.now();
      const id = random();
      // Nothing is waited for between these two, so they are stored together.
      this.#kv.put<Login>(loginKey, { refreshToken, signedInAt: now });
      this.#kv.put<Session>(sessionKey, { id, expiresAt: now + sessionTime, playing, lately: album });
      return { result: 'connected', session: id };
    } catch (error) {
      console.warn('Signing in to Spotify failed.', error);
      return { result: 'failed' };
    }
  }

  /** What the browser with this session sees. */
  view(id: string | undefined): Connection | undefined {
    this.tidy();
    const session = this.#kv.get<Session>(sessionKey);
    const login = this.#kv.get<Login>(loginKey);
    if (!id || !session || session.id !== id || !login) return undefined;
    return { endsAt: login.signedInAt + loginTime, playing: session.playing, lately: session.lately };
  }

  /** Deletes the login and all Spotify data, for the browser with this session only. */
  disconnect(id: string | undefined) {
    if (!this.view(id)) return false;
    for (const [key] of [...this.#kv.list({ prefix: 'spotify:' })]) this.#kv.delete(key);
    return true;
  }

  /** Throws away sessions and states whose time is up, with what was read for them. */
  tidy() {
    const now = Date.now();
    if (now >= (this.#kv.get<Session>(sessionKey)?.expiresAt ?? Infinity)) this.#kv.delete(sessionKey);
    for (const [key, expiresAt] of [...this.#kv.list<number>({ prefix: stateKey('') })]) {
      if (now >= expiresAt) this.#kv.delete(key);
    }
  }
}

const heard = (music: Promise<Music | undefined>): Promise<Heard> =>
  music.then(
    (found) => found ?? 'nothing',
    (error: unknown) => {
      console.warn('Spotify could not be read after signing in.', error);
      return 'unknown';
    },
  );

/** Too long to guess, and safe in an address and a cookie. */
const random = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
