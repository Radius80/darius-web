import { randomUUID } from 'node:crypto';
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
const students = await loadStudents();
const sessions = new Map();
const sessionCookieName = 'student_session';
const sessionLifetimeSeconds = 8 * 60 * 60;
const maxCommentLength = 2000;
const maxJsonRequestBytes = 16 * 1024;
const assets = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8' }],
]);

async function loadStudents() {
  const rosterFile = 'static_data/LoginDetails.txt';
  const path = process.env.LOGIN_DETAILS_PATH || new URL(rosterFile, import.meta.url);
  let file;
  try {
    file = await readFile(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.warn(`Student roster file is missing at ${path}. Check LOGIN_DETAILS_PATH or add ${rosterFile}.`);
    return new Map();
  }

  const [header, ...lines] = file.trim().split(/\r?\n/);
  if (header.trim() !== 'Name|||StudentNumber') {
    throw new Error('The student roster must start with Name|||StudentNumber.');
  }

  const roster = new Map();
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const fields = line.split('|||').map((field) => field.trim());
    const [name, studentNumber] = fields;
    if (fields.length !== 2 || !name || !/^\d+$/.test(studentNumber) || roster.has(studentNumber)) {
      throw new Error(`Invalid student roster entry on line ${index + 2}.`);
    }
    roster.set(studentNumber, name);
  }
  return roster;
}

function sendJson(response, status, data, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(JSON.stringify(data));
}

async function readJson(request, response, description) {
  const contentType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    sendJson(response, 415, { error: `Send ${description} as JSON.` });
    return;
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxJsonRequestBytes) {
      sendJson(response, 413, { error: `The ${description} request is too large.` }, { Connection: 'close' });
      return;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
  } catch {
    sendJson(response, 400, { error: `The ${description} request contains invalid JSON.` });
  }
}

function getSessionToken(request) {
  const prefix = `${sessionCookieName}=`;
  return request.headers.cookie?.split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))?.slice(prefix.length);
}

function getStudentName(request) {
  const token = getSessionToken(request);
  const session = sessions.get(token);
  if (!session) return;
  if (Date.now() >= session.expiresAt) {
    sessions.delete(token);
    return;
  }
  return session.name;
}

function sessionCookie(token, maxAge) {
  const secure = process.env.RENDER === 'true' ? '; Secure' : '';
  return `${sessionCookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

async function handleSession(request, response) {
  if (request.method === 'GET') {
    const name = getStudentName(request);
    if (name) {
      sendJson(response, 200, { name });
    } else {
      sendJson(response, 401, { error: 'Sign in to continue.' });
    }
    return;
  }

  if (request.method === 'DELETE') {
    sessions.delete(getSessionToken(request));
    sendJson(response, 200, {}, { 'Set-Cookie': sessionCookie('', 0) });
    return;
  }

  if (request.method !== 'POST') {
    sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST, DELETE' });
    return;
  }

  if (!students.size) {
    sendJson(response, 503, { error: 'Student sign-in is unavailable. Contact the site administrator.' });
    return;
  }

  const body = await readJson(request, response, 'sign-in');
  if (response.writableEnded) return;

  const enteredName = typeof body?.name === 'string' ? body.name.trim() : '';
  const studentNumber = typeof body?.studentNumber === 'string' ? body.studentNumber.trim() : '';
  const name = students.get(studentNumber);
  if (!name || name.toLowerCase() !== enteredName.toLowerCase()) {
    sendJson(response, 401, { error: 'The name and student number did not match.' });
    return;
  }

  const now = Date.now();
  for (const [token, session] of sessions) {
    if (now >= session.expiresAt) sessions.delete(token);
  }
  sessions.delete(getSessionToken(request));
  const token = randomUUID();
  sessions.set(token, { name, expiresAt: now + sessionLifetimeSeconds * 1000 });
  sendJson(response, 200, { name }, { 'Set-Cookie': sessionCookie(token, sessionLifetimeSeconds) });
}

async function handleComments(request, response) {
  if (!['GET', 'HEAD', 'POST'].includes(request.method)) {
    sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD, POST' });
    return;
  }

  const author = getStudentName(request);
  if (!author) {
    sendJson(response, 401, { error: 'Sign in to view or post comments.' });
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

    const body = await readJson(request, response, 'comment');
    if (response.writableEnded) return;

    const text = typeof body?.text === 'string' ? body.text : '';
    if (!text.trim() || text.length > maxCommentLength || text.includes('\0')) {
      sendJson(response, 400, { error: 'Enter a comment between 1 and 2,000 characters.' });
      return;
    }

    const comment = { text, createdAt: new Date().toISOString(), author };
    await comments.add(comment);
    sendJson(response, 201, comment, headers);
  } catch (error) {
    console.error(error);
    sendJson(response, 500, { error: 'The comment database is unavailable. Try again in a moment.' });
  }
}

const server = createServer(async (request, response) => {
  const [path] = request.url.split('?');
  if (path === '/api/session') {
    try {
      await handleSession(request, response);
    } catch (error) {
      console.error(error);
      sendJson(response, 500, { error: 'Student sign-in is unavailable. Try again in a moment.' });
    }
    return;
  }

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
