/**
 * The track Vic is playing, kept by the Durable Object: the current one only, never what came before.
 * It goes away when the music has stopped, and when Spotify has been out of reach for too long. Of
 * its cover only the hue is kept.
 */
import { coverHue } from '../signals/cover-colour.ts';
import { nowPlaying, Refused, type Music } from './api.ts';
import type { SpotifyLogin } from './login.ts';

const minute = 60_000;
/** A pause this short, such as between two tracks, takes nothing away. */
const pauseAllowed = 2 * minute;
/** How long the last track stays after Spotify first fails to say what is playing. */
const outageAllowed = 10 * minute;

// Under `spotify:`, so that Disconnect deletes it.
const key = 'spotify:playing';

/** The track as it may be shown: with the cover's hue, when it has one. */
type Shown = Music & { hue?: number };

interface Playing {
  music: Shown;
  /** When Spotify last said that this was playing. */
  confirmedAt: number;
  /** When the first check failed, of those since the last that got an answer. */
  failingSince?: number;
}

export class NowPlaying {
  readonly #kv: SyncKvStorage;
  readonly #login: SpotifyLogin;
  /**
   * Set while the colour of a new cover is worked out, so that track, cover and colour appear
   * together. It holds what was shown before. It isn't stored: when the work is stopped halfway, it
   * is gone, and the new track shows in CV green.
   */
  #meanwhile: { shown: Shown | undefined } | undefined;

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
      await this.#keep(music, now);
      return;
    }
    const playing = this.#kv.get<Playing>(key);
    if (!playing) return;
    if (now - playing.confirmedAt > pauseAllowed) this.#kv.delete(key);
    else this.#kv.put<Playing>(key, { music: playing.music, confirmedAt: playing.confirmedAt });
  }

  /** What may be shown now. The limit on failing follows the clock, so it needs no further check. */
  shown(): Shown | undefined {
    const playing = this.#kv.get<Playing>(key);
    // Nothing stored means nothing to show, also when Disconnect came while a colour was worked out.
    if (!playing || givenUp(playing)) return undefined;
    return this.#meanwhile ? this.#meanwhile.shown : playing.music;
  }

  /** Throws away a track that is no longer shown. */
  tidy() {
    const playing = this.#kv.get<Playing>(key);
    if (playing && givenUp(playing)) this.#kv.delete(key);
  }

  /**
   * Keeps the track that is playing, and works out the colour of a cover that is new. The track is
   * saved without a colour first, which also notes the cover: however the work ends, the same cover
   * isn't tried again while it is the current one.
   */
  async #keep({ thumbnail, ...track }: Music & { thumbnail: string }, confirmedAt: number) {
    const before = this.#kv.get<Playing>(key);
    if (before?.music.cover === track.cover) {
      const { hue } = before.music;
      this.#kv.put<Playing>(key, { music: { ...track, ...(hue !== undefined && { hue }) }, confirmedAt });
      return;
    }

    const shown = this.shown();
    this.#kv.put<Playing>(key, { music: track, confirmedAt });
    this.#meanwhile = { shown };
    try {
      const hue = await coverHue(thumbnail);
      // Gone when Disconnect came while the cover was on its way.
      const playing = this.#kv.get<Playing>(key);
      if (hue !== undefined && playing) this.#kv.put<Playing>(key, { ...playing, music: { ...playing.music, hue } });
    } finally {
      this.#meanwhile = undefined;
    }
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
