import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { openCommentsStore } from './comments-store.js';
import { countYesVotes, openGroundRulesStore, recordRuleVote } from './ground-rules-store.js';
import { openPersistentDatabase } from './storage-database.js';

const host = process.env.HOST || (process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT || '3000');
const { diskAllocated } = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
if (typeof diskAllocated !== 'boolean') {
  throw new Error('Set diskAllocated to true or false in config.json.');
}
const database = diskAllocated ? await openPersistentDatabase() : null;
const comments = await openCommentsStore(diskAllocated, database);
const ruleSuggestions = await openGroundRulesStore(diskAllocated, database);
const defaultGroundRules = (await readFile(new URL('./static_data/GroundRules.txt', import.meta.url), 'utf8'))
  .split(/\r?\n/)
  .map((line) => line.trim().replace(/^\d+\.\s+/, ''))
  .filter(Boolean);
const students = await loadStudents();
const admins = new Set([...students]
  .filter(([, student]) => student.role === 'admin')
  .map(([studentNumber]) => studentNumber));
const sessions = new Map();
const sessionCookieName = 'student_session';
const sessionLifetimeSeconds = 8 * 60 * 60;
const commentSubscribers = new Set();
const maxCommentLength = 2000;
const maxRuleLength = 2000;
const maxJsonRequestBytes = 16 * 1024;
const assets = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/message-board', { file: 'message-board.html', type: 'text/html; charset=utf-8' }],
  ['/ground-rules', { file: 'ground-rules.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/calculator.js', { file: 'calculator.js', type: 'text/javascript; charset=utf-8' }],
  ['/ground-rules.js', { file: 'ground-rules.js', type: 'text/javascript; charset=utf-8' }],
  ['/message-board.js', { file: 'message-board.js', type: 'text/javascript; charset=utf-8' }],
  ['/session.js', { file: 'session.js', type: 'text/javascript; charset=utf-8' }],
]);

async function loadStudents() {
  const adminRosterFile = 'static_data/AdminLoginDetails.txt';
  const rosterPath = process.env.ADMIN_LOGIN_DETAILS_PATH
    || process.env.LOGIN_DETAILS_PATH
    || new URL(adminRosterFile, import.meta.url);
  let file;
  try {
    file = await readFile(rosterPath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.warn(`Sign-in roster is missing at ${rosterPath}. Check ADMIN_LOGIN_DETAILS_PATH or add ${adminRosterFile}.`);
    return new Map();
  }

  const [header, ...lines] = file.trim().split(/\r?\n/);
  const hasRole = header.trim() === 'Name|||StudentNumber|||Role';
  if (!hasRole && header.trim() !== 'Name|||StudentNumber') {
    throw new Error('The student roster must start with Name|||StudentNumber or Name|||StudentNumber|||Role.');
  }

  const roster = new Map();
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const fields = line.split('|||').map((field) => field.trim());
    const [name, studentNumber, role = 'student'] = fields;
    if (fields.length !== (hasRole ? 3 : 2) || !name || !/^\d+$/.test(studentNumber) || roster.has(studentNumber)
        || !['student', 'admin'].includes(role)) {
      throw new Error(`Invalid student roster entry on line ${index + 2}.`);
    }
    roster.set(studentNumber, { name, role });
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

function getStudentSession(request) {
  const token = getSessionToken(request);
  const session = sessions.get(token);
  if (!session) return;
  if (Date.now() >= session.expiresAt) {
    sessions.delete(token);
    return;
  }
  return session;
}

function sessionCookie(token, maxAge) {
  const secure = process.env.RENDER === 'true' ? '; Secure' : '';
  return `${sessionCookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

async function handleSession(request, response) {
  if (request.method === 'GET') {
    const session = getStudentSession(request);
    if (session) {
      sendJson(response, 200, { name: session.name });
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
  const name = students.get(studentNumber)?.name;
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
  sessions.set(token, { name, studentNumber, expiresAt: now + sessionLifetimeSeconds * 1000 });
  sendJson(response, 200, { name }, { 'Set-Cookie': sessionCookie(token, sessionLifetimeSeconds) });
}

async function handleComments(request, response) {
  if (!['GET', 'HEAD', 'POST'].includes(request.method)) {
    sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD, POST' });
    return;
  }

  const author = getStudentSession(request)?.name;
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
    for (const notify of commentSubscribers) notify();
  } catch (error) {
    console.error(error);
    sendJson(response, 500, { error: 'The comment database is unavailable. Try again in a moment.' });
  }
}

function handleCommentEvents(request, response) {
  if (request.method !== 'GET') {
    sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
    return;
  }
  if (!getStudentSession(request)) {
    sendJson(response, 401, { error: 'Sign in to view comments.' });
    return;
  }
  if (!comments) {
    sendJson(response, 503, { error: 'Comment storage is not configured on this server.' });
    return;
  }

  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });

  function sendEvent(event) {
    if (response.destroyed || response.writableEnded) return;
    if (response.writableNeedDrain) {
      response.destroy();
    } else if (!getStudentSession(request)) {
      response.end('event: session-ended\ndata: {}\n\n');
    } else {
      response.write(event);
    }
  }

  const notify = () => sendEvent('event: comments-changed\ndata: {}\n\n');
  const heartbeat = setInterval(() => sendEvent(': keep-alive\n\n'), 20_000);
  commentSubscribers.add(notify);
  response.once('close', () => {
    clearInterval(heartbeat);
    commentSubscribers.delete(notify);
  });
  response.write(': connected\n\n');
}

async function groundRulesView(studentNumber) {
  const rules = [...defaultGroundRules];
  const suggestions = [];
  for (const suggestion of (await ruleSuggestions?.list()) ?? []) {
    if (suggestion.approved) {
      rules.push(suggestion.text);
      continue;
    }
    const votes = JSON.parse(suggestion.votes);
    suggestions.push({
      id: suggestion.id,
      text: suggestion.text,
      yesVotes: countYesVotes(votes, admins),
      yourVote: votes[studentNumber] ?? null,
    });
  }
  return {
    rules,
    suggestions,
    adminCount: admins.size,
    canVote: admins.has(studentNumber),
    storageAvailable: Boolean(ruleSuggestions),
    temporary: !diskAllocated,
  };
}

async function handleGroundRules(request, response, suggestionId) {
  const method = request.method;
  const allowed = suggestionId ? ['PUT'] : ['GET', 'HEAD', 'POST'];
  if (!allowed.includes(method)) {
    sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: allowed.join(', ') });
    return;
  }

  const session = getStudentSession(request);
  if (!session) {
    sendJson(response, 401, { error: 'Sign in to view the ground rules.' });
    return;
  }
  const { studentNumber } = session;
  if (method === 'GET' || method === 'HEAD') {
    sendJson(response, 200, await groundRulesView(studentNumber));
    return;
  }
  if (!ruleSuggestions) {
    sendJson(response, 503, { error: 'Rule suggestion storage is unavailable on this server.' });
    return;
  }
  if (suggestionId && !admins.has(studentNumber)) {
    sendJson(response, 403, { error: 'Only admins can vote on rules.' });
    return;
  }

  const body = await readJson(request, response, suggestionId ? 'vote' : 'rule suggestion');
  if (response.writableEnded) return;

  if (!suggestionId) {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > maxRuleLength || text.includes('\0')) {
      sendJson(response, 400, { error: 'Enter a rule between 1 and 2,000 characters.' });
      return;
    }
    await ruleSuggestions.add(text);
    sendJson(response, 201, { ...await groundRulesView(studentNumber), message: 'Rule suggested.' });
    return;
  }

  if (!['yes', 'no'].includes(body?.vote)) {
    sendJson(response, 400, { error: 'Choose Vote yes or Vote no.' });
    return;
  }
  const result = await recordRuleVote(ruleSuggestions, suggestionId, studentNumber, body.vote, admins);
  if (result === 'missing') {
    sendJson(response, 404, { ...await groundRulesView(studentNumber), error: 'This suggestion is no longer available.' });
    return;
  }
  const messages = {
    approved: 'Rule approved and added to the ground rules.',
    closed: 'This rule has already been approved.',
    recorded: 'Vote saved.',
  };
  sendJson(response, 200, { ...await groundRulesView(studentNumber), message: messages[result] });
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

  if (path === '/api/comments/events') {
    handleCommentEvents(request, response);
    return;
  }

  const ruleVote = /^\/api\/ground-rules\/([^/]+)\/vote$/.exec(path);
  if (path === '/api/ground-rules' || ruleVote) {
    try {
      await handleGroundRules(request, response, ruleVote?.[1]);
    } catch (error) {
      console.error(error);
      sendJson(response, 500, { error: 'The rules database is unavailable. Try again in a moment.' });
    }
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
