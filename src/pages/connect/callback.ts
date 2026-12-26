/** Where Spotify sends the browser back to. It goes on at once, so that the code doesn't stay in its address. */
import type { APIRoute } from 'astro';
import { connect } from 'virtual:connect';
import { sessionCookie, stateCookie } from '../../connect/cookies.ts';

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const { result, session } = await connect.finish(url, stateCookie.get(cookies));
  stateCookie.delete(cookies);
  if (session) sessionCookie.set(cookies, session);
  return redirect(result === 'connected' ? '/connect' : `/connect?result=${result}`, 303);
};
