import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { shownCv } from '../content-plugin.ts';
import { parseCv } from '../cv/content.ts';
import { printPage } from '../cv/files.ts';
import { parseProfile } from '../profile.ts';

const address = '/side-by-side/';
const changes = `${address}changes`;

/**
 * The dev server's view of the page and the CV next to each other, for writing. It is served beside
 * the site, not by it, so it stays up and can say what is wrong while a content file has a mistake.
 */
export function sideBySide(): Plugin {
  return {
    name: 'vtvc:side-by-side',
    apply: 'serve',
    configureServer(server) {
      const { root } = server.config;
      const open = new Set<ServerResponse>();

      /** What is being shown, and what is wrong with it, if anything. */
      async function state() {
        const cv = shownCv(root, 'serve');
        try {
          parseProfile(await readFile(join(root, 'content/profile.yaml'), 'utf8'), 'content/profile.yaml');
          parseCv(await readFile(resolve(root, cv), 'utf8'), cv);
          return { cv };
        } catch (error) {
          return { cv, error: (error as Error).message };
        }
      }

      const tell = async (to: Iterable<ServerResponse>) => {
        const message = `data: ${JSON.stringify(await state())}\n\n`;
        for (const response of to) response.write(message);
      };

      // Editors save in steps, so wait until a file is quiet.
      let timer: NodeJS.Timeout | undefined;
      server.watcher.on('all', (_event, path) => {
        if (!path.startsWith(join(root, 'content/'))) return;
        clearTimeout(timer);
        timer = setTimeout(() => void tell(open), 200);
      });

      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0];
        if (path === changes) {
          response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
          open.add(response);
          response.on('close', () => open.delete(response));
          void tell([response]);
          return;
        }
        if (path !== address) return next();
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        response.end(view);
      });
    },
  };
}

const view = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Page and CV</title>
<style>
  html, body { height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; background: #777; font: 14px/1.4 system-ui, sans-serif; color: #fff; }
  p { margin: 0; padding: 6px 12px; background: #333; }
  [role=alert] { background: #9b1c1c; white-space: pre-wrap; }
  [hidden] { display: none; }
  main { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 210mm; gap: 12px; padding: 12px; }
  iframe { width: 100%; height: 100%; border: 0; background: #fff; }
  .page { overflow: hidden; }
  /* The page at the width of a laptop, scaled to fit its half. */
  .page iframe { width: 1440px; transform-origin: 0 0; }
</style>
</head>
<body>
<p id="shown">Loading…</p>
<p role="alert" hidden></p>
<main>
  <div class="page"><iframe title="Page" src="/"></iframe></div>
  <iframe title="CV" src="/${printPage}/"></iframe>
</main>
<script>
  const box = document.querySelector('.page');
  const page = box.querySelector('iframe');
  new ResizeObserver(() => {
    const scale = box.clientWidth / 1440;
    page.style.transform = 'scale(' + scale + ')';
    page.style.height = box.clientHeight / scale + 'px';
  }).observe(box);

  const shown = document.querySelector('#shown');
  const alert = document.querySelector('[role=alert]');
  let first = true;
  new EventSource('${changes}').onmessage = (event) => {
    const { cv, error } = JSON.parse(event.data);
    shown.textContent = 'CV from ' + cv;
    alert.textContent = error ?? '';
    alert.hidden = !error;
    if (!error && !first) for (const frame of document.querySelectorAll('iframe')) frame.contentWindow.location.reload();
    first = false;
  };
</script>
</body>
</html>
`;
