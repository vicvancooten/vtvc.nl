/** The calendar reminder, for whoever just signed in. */
import type { APIRoute } from 'astro';
import { connect } from 'virtual:connect';
import { sessionCookie } from '../../connect/cookies.ts';
import { reminder } from '../../connect/reminder.ts';

export const GET: APIRoute = async ({ url, cookies }) => {
  const connection = await connect.view(url, sessionCookie.get(cookies));
  if (!connection) return new Response('Sign in on the Connect page first.', { status: 403 });
  return new Response(reminder(connection.endsAt, new URL('/connect', url).href), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="spotify-login.ics"',
    },
  });
};
