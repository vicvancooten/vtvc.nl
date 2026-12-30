/**
 * Lately, kept by the Durable Object: the current album only, with the hue of its cover. It is asked
 * for once a day, and goes away when Spotify hasn't answered for too long.
 */
import { coverColour, type CoverColour } from '../signals/cover-colour.ts';
import { lately, type Music } from './api.ts';
import { artistShown, findArtist, type ArtistLook } from './artist.ts';
import type { SpotifyLogin } from './login.ts';

const day = 24 * 60 * 60_000;
/** How long the album stays after the last check that got an answer. */
const keptFor = 7 * day;

// Under `spotify:`, so that Disconnect deletes them.
const key = 'spotify:lately';
const askedKey = 'spotify:lately-asked';

interface Kept {
  music: Music;
  /** The cover's hue, or null when it has no clear colour. Left out when it couldn't be read. */
  hue?: number | null | undefined;
  /** How much of that colour the cover has. */
  strength?: number | undefined;
  /** The first artist's picture and its colour, once looked up. */
  artist?: ArtistLook | undefined;
  /** The artist whose picture was asked for, so that one that fails isn't asked for again and again. */
  artistTried?: string | undefined;
  /** When Spotify last said that this was Lately. */
  checkedAt: number;
}

/**
 * Keeps what Spotify has just answered. An empty list means that there is no Lately. The colour of a
 * new cover is worked out first, so that album, cover and colour appear together; `holds` then says
 * whether the answer may still be kept.
 */
export async function keepLately(
  kv: SyncKvStorage,
  album: Awaited<ReturnType<typeof lately>>,
  holds: () => boolean,
) {
  kv.put<number>(askedKey, Date.now());
  if (!album) {
    kv.delete(key);
    return;
  }
  const { music, thumbnail } = album;
  const before = kv.get<Kept>(key);
  // A cover that couldn't be read is tried again the next day.
  const colour = (before?.music.cover === music.cover ? known(before) : undefined) ?? (await coverColour(thumbnail));
  // The artist's picture stays while it is the same artist.
  const sameArtist = music.artistId !== undefined && before?.music.artistId === music.artistId;
  if (holds()) {
    kv.put<Kept>(key, {
      music,
      ...colour,
      ...(sameArtist && { artist: before?.artist, artistTried: before?.artistTried }),
      checkedAt: Date.now(),
    });
  }
}

/** The colour that was read before. One without its strength is from before that was read. */
function known({ hue, strength }: Kept): CoverColour | undefined {
  if (hue === null) return { hue };
  return hue === undefined || strength === undefined ? undefined : { hue, strength };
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
    if (asked !== undefined && Date.now() - asked < day) return this.#findArtist();
    const access = await this.#login.access();
    if (!access) return;

    // Before asking, so that a failure also waits a day.
    this.#kv.put<number>(askedKey, Date.now());
    const album = await this.#login.readWith(access.token, lately);
    if (access.holds()) await keepLately(this.#kv, album, access.holds);
    await this.#findArtist();
  }

  /** Adds the artist's picture to the album that is kept, once per artist. */
  async #findArtist() {
    const kept = this.#kv.get<Kept>(key);
    const id = kept?.music.artistId;
    if (!kept || !id || kept.artist || kept.artistTried === id || tooOld(kept)) return;
    const access = await this.#login.access();
    if (!access) return;
    this.#kv.put<Kept>(key, { ...kept, artistTried: id });
    const artist = await findArtist(id, (read) => this.#login.readWith(access.token, read));
    const now = this.#kv.get<Kept>(key);
    // Another album may have come meanwhile, or Vic may have disconnected.
    if (artist && access.holds() && now?.music.artistId === id) this.#kv.put<Kept>(key, { ...now, artist });
  }

  /** What may be shown now. The limit follows the clock, so it needs no check. */
  shown():
    | (Music & {
        hue?: number | null;
        strength?: number;
        artistImage?: string;
        artistHue?: number | null;
        artistStrength?: number;
      })
    | undefined {
    const kept = this.#kv.get<Kept>(key);
    if (!kept || tooOld(kept)) return undefined;
    const { music, hue, strength, artist } = kept;
    return { ...music, ...(hue !== undefined && { hue }), ...(strength && { strength }), ...artistShown(artist) };
  }

  /** Throws away an album that is no longer shown. */
  tidy() {
    const kept = this.#kv.get<Kept>(key);
    if (kept && tooOld(kept)) this.#kv.delete(key);
  }
}

const tooOld = ({ checkedAt }: Kept) => Date.now() - checkedAt >= keptFor;
