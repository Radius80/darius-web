import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || '3000');
const assets = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8' }],
]);

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, {
      Allow: 'GET, HEAD',
      'Content-Type': 'text/plain; charset=utf-8',
    });
    response.end('Method not allowed');
    return;
  }

  const [path] = request.url.split('?');

  if (path === '/api/health') {
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(JSON.stringify({ status: 'ok', node: process.version }));
    return;
  }

  const asset = assets.get(path);
  if (!asset) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Page not found');
    return;
  }

  try {
    const content = await readFile(new URL(`./public/${asset.file}`, import.meta.url));
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': content.length,
    });
    response.end(content);
  } catch (error) {
    console.error(error);
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Unable to load the page');
  }
});

server.listen(port, host, () => {
  const { address, family, port: actualPort } = server.address();
  const urlHost = family === 'IPv6' ? `[${address}]` : address;
  console.log(`Web app listening at http://${urlHost}:${actualPort}`);
});
