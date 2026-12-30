/** What the page shows of the Signals, in our own terms. A Signal without a value is left out. */
export interface Signals {
  bird?: BirdSignal;
  record?: RecordSignal;
}

export interface BirdSignal {
  /** The last bird heard, by its British English name. */
  name: string;
  /** Species today. Zero is not shown. */
  speciesToday: number;
}

/** The first artist's picture, which the cover flips to show. All left out when there is none. */
export type ArtistFace = {
  artistImage?: string;
  /** The picture's hue, as `hue` is the cover's. The page takes it on when the cover is flipped. */
  artistHue?: number | null;
  /** How much of that colour the picture has. */
  artistStrength?: number;
};

export type RecordSignal = {
  /** The track while playing, the album with Lately. */
  title: string;
  artist: string;
  /** The track or album on Spotify. */
  link: string;
  /** Where the cover is loaded from. */
  cover: string;
  /**
   * The cover's hue in degrees of OKLCH, or null when the cover has no clear colour. Left out when the
   * cover couldn't be read.
   */
  hue?: number | null;
  /** How much of that colour the cover has, from 0.25 to 1. Left out counts as 1. */
  strength?: number;
} & ArtistFace & (
  | {
      state: 'now-playing';
      /** The album the track is on. Left out when unknown. */
      album?: string | undefined;
      /** Beats per minute, from 70 to 140. Left out when unknown. */
      tempo?: number;
    }
  | { state: 'lately' }
);

/** Where the page gets its Signals: `virtual:signals`, which src/signals-switch.ts fills in. */
export type SignalsFor = (url: URL, options?: { upToDate: boolean }) => Signals | Promise<Signals>;
