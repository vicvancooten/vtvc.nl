/**
 * The track Vic is playing, kept by the Durable Object: the current one only, never what came before.
 * It goes away when the music has stopped, and when Spotify has been out of reach for too long.
 */
import { nowPlaying, Refused, type Music } from './api.ts';
import type { SpotifyLogin } from './login.ts';

const minute = 60_000;
/** A pause this short, such as between two tracks, takes nothing away. */
const pauseAllowed = 2 * minute;
/** How long the last track stays after Spotify first fails to say what is playing. */
const outageAllowed = 10 * minute;

// Under `spotify:`, so that Disconnect deletes it.
const key = 'spotify:playing';

interface Playing {
  music: Music;
  /** When Spotify last said that this was playing. */
  confirmedAt: number;
  /** When the first check failed, of those since the last that got an answer. */
  failingSince?: number;
}

export class NowPlaying {
  readonly #kv: SyncKvStorage;
  readonly #login: SpotifyLogin;

  constructor(kv: SyncKvStorage, login: SpotifyLogin) {
    this.#kv = kv;
    this.#login = login;
  }

  /** Asks Spotify and keeps the answer. Without a login there is nothing to ask. */
  async check() {
    let access;
    let music;
    try {
      access = await this.#login.access();
      if (access) music = await nowPlaying(access.token);
    } catch (error) {
      if (error instanceof Refused && error.status === 401) this.#login.forgetAccess();
      this.#failed();
      throw error;
    }
    if (!access) {
      // Never connected, or the login has just ended.
      if (!this.#login.connected) this.#kv.delete(key);
      return;
    }
    if (!access.holds()) return;

    const now = Date.now();
    if (music) {
      this.#kv.put<Playing>(key, { music, confirmedAt: now });
      return;
    }
    const playing = this.#kv.get<Playing>(key);
    if (!playing) return;
    if (now - playing.confirmedAt > pauseAllowed) this.#kv.delete(key);
    else this.#kv.put<Playing>(key, { music: playing.music, confirmedAt: playing.confirmedAt });
  }

  /** What may be shown now. The limit on failing follows the clock, so it needs no further check. */
  shown(): Music | undefined {
    const playing = this.#kv.get<Playing>(key);
    return playing && !givenUp(playing) ? playing.music : undefined;
  }

  /** Throws away a track that is no longer shown. */
  tidy() {
    const playing = this.#kv.get<Playing>(key);
    if (playing && givenUp(playing)) this.#kv.delete(key);
  }

  #failed() {
    const playing = this.#kv.get<Playing>(key);
    if (playing && playing.failingSince === undefined) {
      this.#kv.put<Playing>(key, { ...playing, failingSince: Date.now() });
    }
  }
}

const givenUp = ({ failingSince }: Playing) =>
  failingSince !== undefined && Date.now() - failingSince >= outageAllowed;
