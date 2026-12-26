/**
 * The two cookies of the Connect page. `__Host-` keeps a neighbouring address from setting them,
 * and `lax` still sends them when Spotify brings the browser back.
 */
import type { AstroCookies } from 'astro';
import { sessionTime, signInTime } from '../spotify/login.ts';

const options = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const;

const cookie = (name: string, time: number) => ({
  get: (cookies: AstroCookies) => cookies.get(name)?.value,
  set: (cookies: AstroCookies, value: string) => cookies.set(name, value, { ...options, maxAge: time / 1000 }),
  delete: (cookies: AstroCookies) => cookies.delete(name, options),
});

export const stateCookie = cookie('__Host-connect-state', signInTime);
export const sessionCookie = cookie('__Host-connect-session', sessionTime);
