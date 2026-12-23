import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { openCommentsStore } from './comments-store.js';

const host = process.env.HOST || (process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT || '3000');
const { diskAllocated } = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
if (typeof diskAllocated !== 'boolean') {
  throw new Error('Set diskAllocated to true or false in config.json.');
}
const comments = await openCommentsStore(diskAllocated);
const maxCommentLength = 2000;
const maxCommentRequestBytes = 16 * 1024;
const assets = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8' }],
]);

function sendJson(response, status, data, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(JSON.stringify(data));
}

async function handleComments(request, response) {
  if (!['GET', 'HEAD', 'POST'].includes(request.method)) {
    sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD, POST' });
    return;
  }

  if (!comments) {
    sendJson(response, 503, { error: 'Comment storage is not configured on this server.' });
    return;
  }

  try {
    const headers = { 'X-Comment-Storage': diskAllocated ? 'persistent' : 'temporary' };
    if (request.method !== 'POST') {
      sendJson(response, 200, await comments.list(), headers);
      return;
    }

    const contentType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      sendJson(response, 415, { error: 'Send comments as JSON.' });
      return;
    }

    const chunks = [];
    let bytes = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > maxCommentRequestBytes) {
        sendJson(response, 413, { error: 'The comment request is too large.' }, { Connection: 'close' });
        return;
      }
      chunks.push(chunk);
    }

    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
    } catch {
      sendJson(response, 400, { error: 'The comment request contains invalid JSON.' });
      return;
    }

    const text = typeof body?.text === 'string' ? body.text : '';
    if (!text.trim() || text.length > maxCommentLength || text.includes('\0')) {
      sendJson(response, 400, { error: 'Enter a comment between 1 and 2,000 characters.' });
      return;
    }

    const comment = { text, createdAt: new Date().toISOString() };
    await comments.add(comment);
    sendJson(response, 201, comment, headers);
  } catch (error) {
    console.error(error);
    sendJson(response, 500, { error: 'The comment database is unavailable. Try again in a moment.' });
  }
}

const server = createServer(async (request, response) => {
  const [path] = request.url.split('?');
  if (path === '/api/comments') {
    await handleComments(request, response);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, {
      Allow: 'GET, HEAD',
      'Content-Type': 'text/plain; charset=utf-8',
    });
    response.end('Method not allowed');
    return;
  }

  if (path === '/api/health') {
    sendJson(response, 200, { status: 'ok', node: process.version });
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
