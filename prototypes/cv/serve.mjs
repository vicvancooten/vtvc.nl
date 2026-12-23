// PROTOTYPE, throwaway. Serves the viewer on this machine only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const types = { html: 'text/html', js: 'text/javascript', pdf: 'application/pdf' };
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html';
  if (!/^(index\.html|out\/[\w-]+\.(pdf|js))$/.test(path)) return res.writeHead(404).end();
  try {
    const body = await readFile(new URL(path, import.meta.url));
    res.writeHead(200, { 'content-type': types[path.split('.').pop()], 'cache-control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(4325, '127.0.0.1', () => console.log('http://localhost:4325/'));
