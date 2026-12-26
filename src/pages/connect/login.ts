/** "Connect Spotify". A POST, so that Astro refuses it from another website. */
import type { APIRoute } from 'astro';
import { connect } from 'virtual:connect';
import { stateCookie } from '../../connect/cookies.ts';

export const POST: APIRoute = async ({ url, cookies, redirect }) => {
  const { to, state } = await connect.start(url);
  if (state) stateCookie.set(cookies, state);
  return redirect(to, 303);
};
