// Minimal production static server for the built `dist/` output.
// Regenerated during recovery (original predated the saved transcripts).
// `npm run build` bundles this to dist/server.cjs; `npm start` runs it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('dist');
const PORT = Number(process.env.PORT) || 5173;

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

http
  .createServer(async (req, res) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent((req.url || '/').split('?')[0]);
      if (pathname.includes('\0')) throw new Error('Invalid path');
    } catch {
      res.writeHead(400).end('Bad request');
      return;
    }

    const inside = (file: string) => file === ROOT || file.startsWith(ROOT + path.sep);
    const requested = path.resolve(ROOT, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!pathname.startsWith('/') || !inside(requested)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      let file: string;
      try {
        file = await fs.promises.realpath(requested);
      } catch {
        file = await fs.promises.realpath(path.join(ROOT, 'index.html'));
      }
      if (!inside(file)) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      if ((await fs.promises.stat(file)).isDirectory()) {
        file = await fs.promises.realpath(path.join(ROOT, 'index.html'));
        if (!inside(file)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
      }
      const data = await fs.promises.readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404).end('not found');
    }
  })
  .listen(PORT, () => console.log(`serving dist/ on http://localhost:${PORT}`));
