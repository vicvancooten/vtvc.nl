/**
 * A made-up Connect page for local development and previews: it never contacts Spotify and never
 * touches the real login. The web address chooses what it shows: `?connect=signed-in` as after
 * signing in, and without it as a stranger sees it, with `?result=refused`, `failed` or
 * `disconnected` for what is said then. Nothing here exists, and the live build never contains
 * this file.
 */
import type { Connect, Connection } from './types.ts';

const signedIn = '/connect?connect=signed-in';

const connection = (): Connection => ({
  endsAt: Date.now() + 180 * 24 * 60 * 60_000,
  playing: {
    title: 'Marbelune Drizzle',
    artist: 'The Quillopods',
    link: 'https://open.spotify.com/track/made-up',
    cover: '',
  },
  lately: {
    title: 'Teatime on Orvathe',
    artist: 'Fennick Mollusco',
    link: 'https://open.spotify.com/album/made-up',
    cover: '',
  },
});

export const connect: Connect = {
  view: async (url) => (url.searchParams.get('connect') === 'signed-in' ? connection() : undefined),
  // "Connect Spotify" goes straight to what Vic would see after signing in.
  start: async () => ({ to: signedIn }),
  finish: async () => ({ result: 'failed' }),
  disconnect: async () => true,
};
