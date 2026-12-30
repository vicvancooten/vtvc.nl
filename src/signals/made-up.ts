/**
 * Made-up Signals for local development and previews. The web address chooses the situation, such
 * as `?signals=no-birds`, and `?hue=30` tries a cover of another colour, with `&strength=0.4` for one
 * that has only a little of it. `?signals=changing` moves
 * on by itself, and `&step=2` holds it at one moment. Nothing here exists, and the live build never
 * contains this file.
 */
import artistPicture from './covers/artist.svg?raw';
import colourlessCover from './covers/colourless.svg?raw';
import latelyCover from './covers/lately.svg?raw';
import playingCover from './covers/playing.svg?raw';
import secondCover from './covers/second.svg?raw';
import type { BirdSignal, RecordSignal, Signals, SignalsFor } from './types.ts';

const picture = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

const bird: BirdSignal = { name: 'Robin', speciesToday: 14 };

const playing: RecordSignal = {
  state: 'now-playing',
  title: 'Marbelune Drizzle',
  artist: 'The Quillopods',
  album: 'Teapot Weather',
  link: 'https://open.spotify.com/track/made-up',
  cover: picture(playingCover),
  hue: 355,
  artistImage: picture(artistPicture),
  artistHue: 150,
  tempo: 120,
};

const lately: RecordSignal = {
  state: 'lately',
  title: 'Teatime on Orvathe',
  artist: 'Fennick Mollusco',
  link: 'https://open.spotify.com/album/made-up',
  cover: picture(latelyCover),
  hue: 230,
  artistImage: picture(artistPicture),
  artistHue: 150,
};

const colourless: RecordSignal = {
  state: 'now-playing',
  title: 'Gritwhistle Static',
  artist: 'The Grebulon Sisters',
  link: 'https://open.spotify.com/track/made-up',
  cover: picture(colourlessCover),
  hue: null,
};

// The next song on the same album, so with the same cover, and one whose artist has no picture.
const sameAlbum: RecordSignal = {
  ...playing,
  title: 'Teapot Reprise',
  link: 'https://open.spotify.com/track/made-up-same-album',
};

const noPicture: RecordSignal = {
  state: 'now-playing',
  title: 'Saucer Interlude',
  artist: 'Fennick Mollusco',
  link: 'https://open.spotify.com/track/made-up-no-picture',
  cover: picture(playingCover),
  hue: 355,
  tempo: 120,
};

/** An artist whose picture can't be loaded. */
const lostPicture: RecordSignal = { ...playing, artistImage: '/no-such-picture.jpg' };

const long: Signals = {
  bird: { name: 'Greater White-fronted Goose', speciesToday: 128 },
  record: {
    ...playing,
    album: 'Marbling Every Teaspoon in the Orrery',
    title:
      "The Quillopods' Exceedingly Long Made-up Ballad About Marbling Every Last Teaspoon in the Orrery Before Breakfast, and Then Doing It All Again Twice",
    artist:
      'The Extraordinarily Overlong Marmalade Brass Ensemble of Nether Quorvexingtonshirepuddlefordhamptonwick and Their Borrowed Umbrella Choir',
  },
};

const next: RecordSignal = {
  state: 'now-playing',
  title: 'Kitestring Vellamy',
  artist: 'Oddny Brackwater',
  link: 'https://open.spotify.com/track/made-up-next',
  cover: picture(secondCover),
  hue: 250,
  tempo: 90,
};

// What an open page sees happen: a new song, a new song with the same cover, the music stopping and
// a new bird. Then it starts again.
const changes: Signals[] = [
  { bird, record: playing },
  { bird, record: next },
  { bird, record: { ...next, title: 'Sprocket Lullaby', link: 'https://open.spotify.com/track/made-up-after' } },
  { bird, record: lately },
  { bird: { name: 'Blackbird', speciesToday: 15 }, record: lately },
];

// Longer than the page waits between two requests, so that it sees every change.
const changeEvery = 20_000;

function changing(step: string | null) {
  const moment = Number.parseInt(step ?? '', 10);
  return changes[(Number.isInteger(moment) ? moment : Math.floor(Date.now() / changeEvery)) % changes.length] ?? changes[0]!;
}

const situations = new Map<string, Signals>([
  ['playing', { bird, record: playing }],
  ['lately', { bird, record: lately }],
  ['no-birds', { record: playing }],
  ['no-record', { bird }],
  ['no-species-today', { bird: { ...bird, speciesToday: 0 }, record: playing }],
  ['colourless', { bird, record: colourless }],
  ['same-album', { bird, record: sameAlbum }],
  ['no-picture', { bird, record: noPicture }],
  ['lost-picture', { bird, record: lostPicture }],
  ['long', long],
  ['empty', {}],
]);

export const signalsFor: SignalsFor = (url) => {
  const situation = url.searchParams.get('signals') ?? '';
  if (situation === 'changing') return changing(url.searchParams.get('step'));
  const signals = situations.get(situation) ?? situations.get('playing')!;
  const hue = Number.parseFloat(url.searchParams.get('hue') ?? '');
  if (signals.record?.state !== 'now-playing' || !Number.isFinite(hue)) return signals;
  const strength = Number.parseFloat(url.searchParams.get('strength') ?? '');
  return { ...signals, record: { ...signals.record, hue, ...(Number.isFinite(strength) && { strength }) } };
};
