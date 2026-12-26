/** The real thing: every doing of the Connect page goes to the Durable Object, which holds the login. */
import { sharedStore } from '../signals/live.ts';
import type { Connect } from './types.ts';

/** Registered with Spotify for vtvc.nl and the workers.dev address. */
const redirectUri = (url: URL) => new URL('/connect/callback', url).href;

export const connect: Connect = {
  view: async (_, session) => (session ? await sharedStore().connection(session) : undefined),
  start: async (url) => await sharedStore().startLogin(redirectUri(url)),
  async finish(url, state) {
    // A return link only counts in the browser that started the sign-in.
    if (!state || url.searchParams.get('state') !== state) return { result: 'failed' };
    return await sharedStore().finishLogin(state, url.searchParams.get('code'), redirectUri(url));
  },
  disconnect: async (session) => (session ? await sharedStore().disconnect(session) : false),
};
