/**
 * Lately, kept by the Durable Object: the current album only. It is asked for once a day, and goes
 * away when Spotify hasn't answered for too long.
 */
import { lately, Refused, type Music } from './api.ts';
import type { SpotifyLogin } from './login.ts';

const day = 24 * 60 * 60_000;
/** How long the album stays after the last check that got an answer. */
const keptFor = 7 * day;

// Under `spotify:`, so that Disconnect deletes them.
const key = 'spotify:lately';
const askedKey = 'spotify:lately-asked';

interface Kept {
  music: Music;
  /** When Spotify last said that this was Lately. */
  checkedAt: number;
}

/** Keeps what Spotify has just answered. An empty list means that there is no Lately. */
export function keepLately(kv: SyncKvStorage, music: Music | undefined) {
  const now = Date.now();
  kv.put<number>(askedKey, now);
  if (music) kv.put<Kept>(key, { music, checkedAt: now });
  else kv.delete(key);
}

/** The next check asks, however recent the last one was. */
export function askForLately(kv: SyncKvStorage) {
  kv.delete(askedKey);
}

export class Lately {
  readonly #kv: SyncKvStorage;
  readonly #login: SpotifyLogin;

  constructor(kv: SyncKvStorage, login: SpotifyLogin) {
    this.#kv = kv;
    this.#login = login;
  }

  /** Asks Spotify when a day has passed, and keeps the answer. */
  async check() {
    const asked = this.#kv.get<number>(askedKey);
    if (asked !== undefined && Date.now() - asked < day) return;
    const access = await this.#login.access();
    if (!access) return;

    // Before asking, so that a failure also waits a day.
    this.#kv.put<number>(askedKey, Date.now());
    let music;
    try {
      music = await lately(access.token);
    } catch (error) {
      if (error instanceof Refused && error.status === 401) this.#login.forgetAccess();
      throw error;
    }
    if (access.holds()) keepLately(this.#kv, music);
  }

  /** What may be shown now. The limit follows the clock, so it needs no check. */
  shown(): Music | undefined {
    const kept = this.#kv.get<Kept>(key);
    return kept && !tooOld(kept) ? kept.music : undefined;
  }

  /** Throws away an album that is no longer shown. */
  tidy() {
    const kept = this.#kv.get<Kept>(key);
    if (kept && tooOld(kept)) this.#kv.delete(key);
  }
}

const tooOld = ({ checkedAt }: Kept) => Date.now() - checkedAt >= keptFor;
