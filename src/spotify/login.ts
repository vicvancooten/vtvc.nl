/**
 * Vic's login to Spotify, kept by the Durable Object: signing in, the short session that follows,
 * the access tokens for the checks and disconnecting. The login token stays here.
 *
 * Every key starts with `spotify:`, so that Disconnect finds all Spotify data. Keep it that way for
 * whatever is stored of Spotify.
 */
import type { Connection, Finished, Heard } from '../connect/types.ts';
import { SlowDown } from '../signals/timetable.ts';
import {
  accountId,
  authorizeAddress,
  lately,
  nowPlaying,
  redeemCode,
  refreshTokens,
  Refused,
  type Music,
} from './api.ts';
import { askForLately, keepLately } from './lately.ts';

const minute = 60_000;
const day = 24 * 60 * minute;

/** How long Spotify takes to say that someone agreed. */
export const signInTime = 10 * minute;
/** Anyone can begin a sign-in, so only so many are remembered: the oldest makes way. */
const mostPending = 100;
/** How long the browser that signed in sees more than a stranger. */
export const sessionTime = 15 * minute;
/** Spotify ends a login this long after someone agreed, and doesn't say when that is. */
const loginTime = 180 * day;

const loginKey = 'spotify:login';
const accessKey = 'spotify:access';
const sessionKey = 'spotify:session';
const stateKey = (state: string) => `spotify:state:${state}`;

export interface Login {
  refreshToken: string;
  signedInAt: number;
}

/** An access token, kept so that not every check asks for another. */
interface Access {
  token: string;
  /** A little before Spotify stops taking it. */
  expiresAt: number;
}

interface Session {
  id: string;
  expiresAt: number;
  playing: Heard;
  lately: Heard;
}

/** Secrets of the Worker in Cloudflare. See .env.example. */
type Secrets = Pick<Cloudflare.Env, 'SPOTIFY_CLIENT_ID' | 'SPOTIFY_CLIENT_SECRET' | 'SPOTIFY_ACCOUNT_ID'>;

/** Told when Spotify asks to slow down, so that the checks wait too. */
type SlowedDown = (asked: SlowDown) => Promise<void>;

export class SpotifyLogin {
  readonly #kv: SyncKvStorage;
  readonly #secrets: Secrets;
  /** Counts them, so that a sign-in under way can tell that one came in between. */
  #disconnects = 0;

  constructor(kv: SyncKvStorage, secrets: Secrets) {
    this.#kv = kv;
    this.#secrets = secrets;
  }

  /** Begins a sign-in. Its state is good for one return, within a short time. */
  start(redirectUri: string) {
    this.tidy();
    const pending = [...this.#kv.list<number>({ prefix: stateKey('') })].sort(([, a], [, b]) => a - b);
    for (const [key] of pending.slice(0, Math.max(0, pending.length - mostPending + 1))) this.#kv.delete(key);
    const state = random();
    this.#kv.put<number>(stateKey(state), Date.now() + signInTime);
    return { to: authorizeAddress(this.#secrets.SPOTIFY_CLIENT_ID ?? '', redirectUri, state), state };
  }

  /**
   * Finishes a sign-in. Nothing changes unless it is the allowed account. `code` is missing when
   * the person called it off at Spotify. While Spotify has `asked` to be left alone, nothing is.
   */
  async finish(
    state: string,
    code: string | null,
    redirectUri: string,
    { asked, slowedDown }: { asked: boolean; slowedDown: SlowedDown },
  ): Promise<Finished> {
    // Spent before anything is waited for, so that the same link can't be used a second time.
    const expiresAt = this.#kv.get<number>(stateKey(state));
    this.#kv.delete(stateKey(state));
    if (!expiresAt || Date.now() >= expiresAt || !code || asked) return { result: 'failed' };

    const disconnects = this.#disconnects;
    try {
      const { accessToken, refreshToken } = await redeemCode(this.#app(), code, redirectUri);
      // No account id is empty, so without the secret everyone is refused.
      if ((await accountId(accessToken)) !== this.#secrets.SPOTIFY_ACCOUNT_ID) return { result: 'refused' };

      let top: Awaited<ReturnType<typeof lately>>;
      const [playing, album] = await Promise.all([
        heard(nowPlaying(accessToken).then((track) => track?.music), slowedDown),
        heard(
          lately(accessToken).then((found) => (top = found)?.music),
          slowedDown,
        ),
      ]);
      // Disconnect also ends a sign-in that was still under way.
      if (disconnects !== this.#disconnects) return { result: 'failed' };
      const now = Date.now();
      const id = random();
      // Nothing is waited for between these, so they are stored together.
      this.#kv.delete(accessKey);
      this.#kv.put<Login>(loginKey, { refreshToken, signedInAt: now });
      this.#kv.put<Session>(sessionKey, { id, expiresAt: now + sessionTime, playing, lately: album });
      // Right after signing in, Lately is what was just read. If that failed, the next check asks.
      if (album === 'unknown') askForLately(this.#kv);
      else await keepLately(this.#kv, top, () => disconnects === this.#disconnects);
      return { result: 'connected', session: id };
    } catch (error) {
      console.warn('Signing in to Spotify failed.', error);
      if (error instanceof SlowDown) await slowedDown(error);
      return { result: 'failed' };
    }
  }

  get connected() {
    return this.#kv.get<Login>(loginKey) !== undefined;
  }

  /**
   * An access token to read with, or nothing while Vic isn't connected. Vic can disconnect or sign
   * in again while Spotify takes its time, so whoever reads with it asks `holds` before keeping
   * anything.
   */
  async access() {
    const login = this.#kv.get<Login>(loginKey);
    if (!login) return undefined;
    const holds = () => this.#kv.get<Login>(loginKey)?.signedInAt === login.signedInAt;

    const kept = this.#kv.get<Access>(accessKey);
    if (kept && Date.now() < kept.expiresAt) return { token: kept.token, holds };

    let tokens;
    try {
      tokens = await refreshTokens(this.#app(), login.refreshToken);
    } catch (error) {
      if (!(error instanceof Refused && error.loginEnded)) throw error;
      // No use trying again: forgotten, until Vic signs in.
      console.warn('The login to Spotify has ended.', error);
      if (holds()) for (const key of [loginKey, accessKey]) this.#kv.delete(key);
      return undefined;
    }
    if (!holds()) return undefined;
    const { accessToken, refreshToken, expiresIn } = tokens;
    // Before anything that can fail: the old one may have stopped working.
    if (refreshToken) this.#kv.put<Login>(loginKey, { ...login, refreshToken });
    if (!accessToken) throw new Error('Spotify gave no access token');
    this.#kv.put<Access>(accessKey, { token: accessToken, expiresAt: Date.now() + expiresIn * 1000 - minute });
    return { token: accessToken, holds };
  }

  /** Reads with an access token. One that Spotify turns down before its time is forgotten. */
  async readWith<Answer>(token: string, read: (token: string) => Promise<Answer>) {
    try {
      return await read(token);
    } catch (error) {
      if (error instanceof Refused && error.status === 401) this.#kv.delete(accessKey);
      throw error;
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
    this.#disconnects++;
    for (const [key] of [...this.#kv.list({ prefix: 'spotify:' })]) this.#kv.delete(key);
    return true;
  }

  #app() {
    return {
      clientId: this.#secrets.SPOTIFY_CLIENT_ID ?? '',
      clientSecret: this.#secrets.SPOTIFY_CLIENT_SECRET ?? '',
    };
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

const heard = (music: Promise<Music | undefined>, slowedDown: SlowedDown): Promise<Heard> =>
  music.then(
    (found) => found ?? 'nothing',
    async (error: unknown): Promise<Heard> => {
      console.warn('Spotify could not be read after signing in.', error);
      if (error instanceof SlowDown) await slowedDown(error);
      return 'unknown';
    },
  );

/** Too long to guess, and safe in an address and a cookie. */
const random = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
