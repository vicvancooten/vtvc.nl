import { defineMiddleware } from 'astro:middleware';

// Search engines may index the site at vtvc.nl only, not at its workers.dev or preview addresses.
// Files served without the Worker get the same rule from public/_headers.
export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  // The Connect page is unlisted, and what it shows depends on who asks.
  const connect = /^\/connect(\/|$)/.test(context.url.pathname);
  if (connect) response.headers.set('Cache-Control', 'no-store');
  if (connect || context.url.hostname !== context.site?.hostname) {
    response.headers.set('X-Robots-Tag', 'noindex');
  }
  return response;
});
