/**
 * What the picture of an artist looks like, kept next to the track or album it belongs to: where it
 * is loaded from, and its colour, worked out as for a cover. The page flips the cover to show it.
 */
import type { ArtistFace } from '../signals/types.ts';
import { coverColour } from '../signals/cover-colour.ts';
import { SlowDown } from '../signals/timetable.ts';
import { artistPicture } from './api.ts';

export interface ArtistLook {
  /** The artist's Spotify ID, which tells whose picture this is. */
  id: string;
  image: string;
  /** The picture's hue, or null when it has no clear colour. Left out when it couldn't be read. */
  hue?: number | null | undefined;
  strength?: number | undefined;
}

/** What a kept track or album holds of its first artist. */
export interface ArtistKept {
  /** The first artist's picture and its colour, once looked up. */
  artist?: ArtistLook | undefined;
  /** The artist whose picture was asked for, so that one that fails isn't asked for again and again. */
  artistTried?: string | undefined;
}

/** What the page is given of it. */
export function artistShown(look: ArtistLook | undefined): ArtistFace {
  if (!look) return {};
  const { image, hue, strength } = look;
  return { artistImage: image, ...(hue !== undefined && { artistHue: hue }), ...(strength && { artistStrength: strength }) };
}

/**
 * Looks the artist up. Nothing when Spotify has no picture or doesn't answer: the cover then simply
 * doesn't flip. Only a request to slow down goes on, because it holds for all of Spotify.
 */
export async function findArtist(
  id: string,
  ask: <Answer>(read: (token: string) => Promise<Answer>) => Promise<Answer>,
): Promise<ArtistLook | undefined> {
  try {
    const found = await ask((token) => artistPicture(token, id));
    if (!found) return undefined;
    return { id, image: found.image, ...(await coverColour(found.thumbnail)) };
  } catch (error) {
    if (error instanceof SlowDown) throw error;
    console.warn("The artist's picture could not be looked up.", error);
    return undefined;
  }
}
