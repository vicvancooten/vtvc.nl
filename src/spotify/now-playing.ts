/**
 * The track Vic is playing, with its tempo, kept by the Durable Object: the current one only, never
 * what came before. It goes away when the music has stopped, and when Spotify has been out of reach for too long.
 */
import { tempoOf } from '../reccobeats/tempo.ts';
import { SlowDown } from '../signals/timetable.ts';
import { nowPlaying, Refused } from './api.ts';
import type { Music } from './api.ts';
import type { SpotifyLogin } from './login.ts';

const minute = 60_000;
/** A pause this short, such as between two tracks, takes nothing away. */
const pauseAllowed = 2 * minute;
/** How long the last track stays after Spotify first fails to say what is playing. */
const outageAllowed = 10 * minute;

// Under `spotify:`, so that Disconnect deletes it.
const key = 'spotify:playing';
/** Until when ReccoBeats has asked to be left alone. */
const quietKey = 'reccobeats:quietUntil';
/** How long that is when it doesn't say. */
const quietUnsaid = 60 * minute;

interface Playing {
  music: Music;
  /** The Spotify track ID, which tells one song from the next. */
  trackId?: string | undefined;
  /** Beats per minute, once ReccoBeats has said. */
  tempo?: number | undefined;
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
    let track;
    try {
      access = await this.#login.access();
      if (access) track = await nowPlaying(access.token);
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
    const playing = this.#kv.get<Playing>(key);
    if (track) {
      const { id: trackId, music } = track;
      const same = playing !== undefined && playing.trackId === trackId;
      this.#kv.put<Playing>(key, { music, trackId, tempo: same ? playing.tempo : undefined, confirmedAt: now });
      // Once per track, and not waited for: the track is shown without it.
      if (!same && trackId) void this.#findTempo(trackId);
      return;
    }
    if (!playing) return;
    if (now - playing.confirmedAt > pauseAllowed) this.#kv.delete(key);
    else {
      // It has answered, so no failure counts any more.
      delete playing.failingSince;
      this.#kv.put<Playing>(key, playing);
    }
  }

  /** What may be shown now. The limit on failing follows the clock, so it needs no further check. */
  shown(): (Music & { tempo?: number }) | undefined {
    const playing = this.#kv.get<Playing>(key);
    if (!playing || givenUp(playing)) return undefined;
    const { music, tempo } = playing;
    return { ...music, ...(tempo && { tempo }) };
  }

  /** Throws away a track that is no longer shown. */
  tidy() {
    const playing = this.#kv.get<Playing>(key);
    if (playing && givenUp(playing)) this.#kv.delete(key);
  }

  /** Adds the tempo to the track, if that is still the one. Without it the record bumps all the same. */
  async #findTempo(trackId: string) {
    if (Date.now() < (this.#kv.get<number>(quietKey) ?? 0)) return;
    try {
      const tempo = await tempoOf(trackId);
      const playing = this.#kv.get<Playing>(key);
      // Another song may have started meanwhile, or Vic may have disconnected.
      if (tempo && playing?.trackId === trackId) this.#kv.put<Playing>(key, { ...playing, tempo });
    } catch (error) {
      if (error instanceof SlowDown) this.#kv.put<number>(quietKey, Date.now() + (error.wait ?? quietUnsaid));
      console.warn('The tempo lookup failed.', error);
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
