/**
 * What a browser needs to install the site as an app, from its own menu: the page asks for nothing.
 * There is no service worker, so it works no differently once installed.
 */
import type { APIRoute } from 'astro';
import profile from '../../content/profile.yaml';

export const prerender = true;

/** CV green, as in the favicon. An open page sets its own colour over it. */
const green = '#2c5a48';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      id: '/',
      start_url: '/',
      name: profile.name,
      short_name: 'vtvc.nl',
      description: profile.page.description,
      display: 'standalone',
      theme_color: green,
      background_color: green,
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    }),
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
