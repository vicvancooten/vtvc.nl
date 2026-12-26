/**
 * "Disconnect". Only from the Connect page itself, and only with the session of whoever just signed
 * in.
 */
import type { APIRoute } from 'astro';
import { connect } from 'virtual:connect';
import { sessionCookie } from '../../connect/cookies.ts';

const refuse = () => new Response('Not allowed. Sign in on the Connect page first.', { status: 403 });

export const POST: APIRoute = async ({ url, request, cookies, redirect }) => {
  // A browser names the page a POST comes from. A neighbouring address would get the cookie too.
  if (request.headers.get('Origin') !== url.origin) return refuse();
  if (!(await connect.disconnect(sessionCookie.get(cookies)))) return refuse();
  sessionCookie.delete(cookies);
  return redirect('/connect?result=disconnected', 303);
};
