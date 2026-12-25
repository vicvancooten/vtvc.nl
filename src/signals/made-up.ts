/**
 * Made-up Signals for local development and previews. The web address chooses the situation, such
 * as `?signals=no-birds`, and `?hue=30` tries a cover of another colour. Nothing here exists, and
 * the live build never contains this file.
 */
import colourlessCover from './covers/colourless.svg?raw';
import latelyCover from './covers/lately.svg?raw';
import playingCover from './covers/playing.svg?raw';
import type { BirdSignal, RecordSignal, Signals, SignalsFor } from './types.ts';

const picture = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

const bird: BirdSignal = { name: 'Robin', speciesToday: 14 };

const playing: RecordSignal = {
  state: 'now-playing',
  title: 'Marbelune Drizzle',
  artist: 'The Quillopods',
  link: 'https://open.spotify.com/track/made-up',
  cover: picture(playingCover),
  hue: 355,
};

const lately: RecordSignal = {
  state: 'lately',
  title: 'Teatime on Orvathe',
  artist: 'Fennick Mollusco',
  link: 'https://open.spotify.com/album/made-up',
  cover: picture(latelyCover),
};

const colourless: RecordSignal = {
  state: 'now-playing',
  title: 'Gritwhistle Static',
  artist: 'The Grebulon Sisters',
  link: 'https://open.spotify.com/track/made-up',
  cover: picture(colourlessCover),
};

const long: Signals = {
  bird: { name: 'Greater White-fronted Goose', speciesToday: 128 },
  record: {
    ...playing,
    title:
      "The Quillopods' Exceedingly Long Made-up Ballad About Marbling Every Last Teaspoon in the Orrery Before Breakfast, and Then Doing It All Again Twice",
    artist:
      'The Extraordinarily Overlong Marmalade Brass Ensemble of Nether Quorvexingtonshirepuddlefordhamptonwick and Their Borrowed Umbrella Choir',
  },
};

const situations = new Map<string, Signals>([
  ['playing', { bird, record: playing }],
  ['lately', { bird, record: lately }],
  ['no-birds', { record: playing }],
  ['no-record', { bird }],
  ['no-species-today', { bird: { ...bird, speciesToday: 0 }, record: playing }],
  ['colourless', { bird, record: colourless }],
  ['long', long],
  ['empty', {}],
]);

export const signalsFor: SignalsFor = (url) => {
  const signals = situations.get(url.searchParams.get('signals') ?? '') ?? situations.get('playing')!;
  const hue = Number.parseFloat(url.searchParams.get('hue') ?? '');
  if (signals.record?.state !== 'now-playing' || !Number.isFinite(hue)) return signals;
  return { ...signals, record: { ...signals.record, hue } };
};
