/**
 * The track Vic is playing, with its tempo and the hue of its cover, kept by the Durable Object: the
 * current one only, never what came before. It goes away when the music has stopped, and when Spotify
 * has been out of reach for too long.
 */
import { tempoOf } from '../reccobeats/tempo.ts';
import { coverColour } from '../signals/cover-colour.ts';
import { SlowDown } from '../signals/timetable.ts';
import { nowPlaying, type Music } from './api.ts';
import { artistShown, findArtist, type ArtistLook } from './artist.ts';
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

/** The track as it may be shown: with its tempo and the cover's hue, as far as they are known. */
type Shown = Music & {
  tempo?: number;
  hue?: number | null;
  strength?: number;
  artistImage?: string;
  artistHue?: number | null;
  artistStrength?: number;
};
/** Asks Spotify something with the access token of this check. */
type Ask = <Answer>(read: (token: string) => Promise<Answer>) => Promise<Answer>;
/** What Spotify says is playing. */
type PlayingTrack = NonNullable<Awaited<ReturnType<typeof nowPlaying>>>;

interface Playing {
  music: Music;
  /** The Spotify track ID, which tells one song from the next. */
  trackId?: string | undefined;
  /** Beats per minute, once ReccoBeats has said. */
  tempo?: number | undefined;
  /** The cover's hue, or null when it has no clear colour. Left out until that is known. */
  hue?: number | null | undefined;
  /** How much of that colour the cover has: src/signals/cover-colour.ts. */
  strength?: number | undefined;
  /** The first artist's picture and its colour, once looked up. */
  artist?: ArtistLook | undefined;
  /** The artist whose picture was asked for, so that one that fails isn't asked for again and again. */
  artistTried?: string | undefined;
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
    let track;
    try {
      access = await this.#login.access();
      if (access) track = await this.#login.readWith(access.token, nowPlaying);
    } catch (error) {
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
    if (track) {
      const { token } = access;
      await this.#keep(track, now, (read) => this.#login.readWith(token, read));
      return;
    }
    const playing = this.#kv.get<Playing>(key);
    if (!playing) return;
    if (now - playing.confirmedAt > pauseAllowed) this.#kv.delete(key);
    else {
      // It has answered, so no failure counts any more.
      delete playing.failingSince;
      this.#kv.put<Playing>(key, playing);
    }
  }

  /** What may be shown now. The limit on failing follows the clock, so it needs no further check. */
  shown(): Shown | undefined {
    const playing = this.#kv.get<Playing>(key);
    // Nothing stored means nothing to show, also when Disconnect came while a colour was worked out.
    if (!playing || givenUp(playing)) return undefined;
    if (this.#meanwhile) return this.#meanwhile.shown;
    const { music, tempo, hue, strength, artist } = playing;
    return {
      ...music,
      ...(tempo && { tempo }),
      ...(hue !== undefined && { hue }),
      ...(strength && { strength }),
      ...artistShown(artist),
    };
  }

  /** Throws away a track that is no longer shown. */
  tidy() {
    const playing = this.#kv.get<Playing>(key);
    if (playing && givenUp(playing)) this.#kv.delete(key);
  }

  /**
   * Keeps the track that is playing, and looks for what is new about it. The track is saved without a
   * colour first, which also notes the cover: however the work on it ends, the same cover isn't tried
   * again while it is the current one.
   */
  async #keep({ id: trackId, music, thumbnail }: PlayingTrack, confirmedAt: number, ask: Ask) {
    const before = this.#kv.get<Playing>(key);
    const shown = this.shown();
    const sameTrack = before !== undefined && before.trackId === trackId;
    const sameCover = before?.music.cover === music.cover;
    const sameArtist = music.artistId !== undefined && before?.music.artistId === music.artistId;
    this.#kv.put<Playing>(key, {
      music,
      trackId,
      artist: sameArtist ? before?.artist : undefined,
      artistTried: sameArtist ? before?.artistTried : undefined,
      tempo: sameTrack ? before.tempo : undefined,
      hue: sameCover ? before.hue : undefined,
      strength: sameCover ? before.strength : undefined,
      confirmedAt,
    });
    // Once per track, and not waited for: the track is shown without it.
    if (!sameTrack && trackId) void this.#findTempo(trackId);
    if (!sameCover) await this.#findHue(thumbnail, music.cover, shown);
    await this.#findArtist(music.artistId, ask);
  }

  /** Adds the artist's picture, once per artist and after the track is shown, which doesn't wait for it. */
  async #findArtist(id: string | undefined, ask: Ask) {
    const playing = this.#kv.get<Playing>(key);
    if (!id || !playing || playing.artist || playing.artistTried === id) return;
    this.#kv.put<Playing>(key, { ...playing, artistTried: id });
    const artist = await findArtist(id, ask);
    const now = this.#kv.get<Playing>(key);
    // Another artist may be playing by now, or Vic may have disconnected.
    if (artist && now?.music.artistId === id) this.#kv.put<Playing>(key, { ...now, artist });
  }

  /** Adds the hue of a new cover. Until then, what was `shown` before stays. */
  async #findHue(thumbnail: string, cover: string, shown: Shown | undefined) {
    this.#meanwhile = { shown };
    try {
      const colour = await coverColour(thumbnail);
      const playing = this.#kv.get<Playing>(key);
      // Vic may have disconnected while the cover was on its way.
      if (colour && playing?.music.cover === cover) this.#kv.put<Playing>(key, { ...playing, ...colour });
    } finally {
      this.#meanwhile = undefined;
    }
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
