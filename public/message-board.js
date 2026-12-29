import { showLogin } from './session.js';

const commentsPath = '/api/comments';
const sessionEndedMessage = 'Your session ended. Sign in to continue.';
const commentForm = document.querySelector('#comment-form');
const commentInput = document.querySelector('#txt_Comment');
const commentsPane = document.querySelector('#blb_Comments');
const commentButton = document.querySelector('#submit-comment');
const historyButton = document.querySelector('#show-history');
const commentPrompt = document.querySelector('#comment-prompt');
const commentStatus = document.querySelector('#comment-status');
const signOutButton = document.querySelector('#sign-out');
const formatCommentDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });
let lastCommentDate;
let activeBoard;

function closeBoard() {
  if (!activeBoard) return;
  activeBoard.events.close();
  activeBoard.controller.abort();
  activeBoard = undefined;
}

document.addEventListener('workspace:opened', () => {
  closeBoard();
  setWorkspaceBusy(false);
  const events = new EventSource(`${commentsPath}/events`);
  const board = { events, controller: new AbortController() };
  activeBoard = board;
  const refresh = () => refreshLiveHistory(board);
  events.addEventListener('open', refresh);
  events.addEventListener('comments-changed', refresh);
  events.addEventListener('error', refresh);
  events.addEventListener('session-ended', () => {
    if (activeBoard === board) showLogin(sessionEndedMessage);
  });
});

document.addEventListener('workspace:locked', () => {
  closeBoard();
  commentForm.reset();
  commentStatus.textContent = '';
  commentPrompt.hidden = false;
  commentPrompt.textContent = 'Loading comments…';
  commentsPane.replaceChildren(commentPrompt);
  lastCommentDate = undefined;
});

window.addEventListener('pagehide', closeBoard);

function setWorkspaceBusy(busy) {
  commentButton.disabled = busy;
  historyButton.disabled = busy;
  signOutButton.disabled = busy;
}

function appendComment({ text, createdAt, author }) {
  const timestamp = new Date(createdAt);
  const date = timestamp.toDateString();
  if (date !== lastCommentDate) {
    const heading = document.createElement('time');
    heading.className = 'comment-date';
    heading.dateTime = createdAt;
    heading.textContent = formatCommentDate.format(timestamp);
    commentsPane.append(heading);
    lastCommentDate = date;
  }

  const entry = document.createElement('p');
  entry.className = 'comment-entry';
  const name = document.createElement('strong');
  name.textContent = author || 'Unknown author';
  entry.append(name, `: ${text}`);
  commentsPane.append(entry);
}

function renderHistory(history) {
  const scrollTop = commentsPane.scrollTop;
  const nearBottom = commentsPane.scrollHeight - commentsPane.clientHeight - scrollTop <= 16;
  commentPrompt.hidden = history.length > 0;
  commentPrompt.textContent = 'No saved comments yet.';
  commentsPane.replaceChildren(commentPrompt);
  lastCommentDate = undefined;
  history.forEach(appendComment);
  commentsPane.scrollTop = nearBottom ? commentsPane.scrollHeight : scrollTop;
}

async function requestComments(signal, options) {
  const response = await fetch(commentsPath, { ...options, signal });
  if (signal.aborted) return;
  if (response.status === 401) {
    showLogin(sessionEndedMessage);
    return;
  }
  const data = await response.json();
  if (signal.aborted) return;
  return {
    data,
    ok: response.ok,
    temporary: response.headers.get('X-Comment-Storage') === 'temporary',
  };
}

function refreshHistory(board) {
  const { signal } = board.controller;
  if (signal.aborted) return;
  board.refreshQueued = true;
  board.historyRequest ??= loadQueuedHistory();
  return board.historyRequest;

  async function loadQueuedHistory() {
    try {
      let result;
      // A post can arrive while a snapshot is in flight. Load again after it completes.
      while (board.refreshQueued && !signal.aborted) {
        board.refreshQueued = false;
        result = await requestComments(signal);
        if (result?.ok) renderHistory(result.data);
      }
      return result;
    } finally {
      board.historyRequest = undefined;
    }
  }
}

async function refreshLiveHistory(board) {
  let result;
  try {
    result = await refreshHistory(board);
  } catch {
    // The stream or a manual refresh can retry after a network error.
  }
  if (!result?.ok && !board.controller.signal.aborted && !commentPrompt.hidden) {
    commentPrompt.textContent = result?.data.error || 'Could not load comments. Select Refresh history to try again.';
  }
}

async function updateComments(options, onSave) {
  const board = activeBoard;
  if (!board || commentButton.disabled) return;
  const { signal } = board.controller;
  const saving = options?.method === 'POST';
  const failureMessage = saving ? 'Could not save the comment.' : 'Could not load comment history.';
  setWorkspaceBusy(true);
  commentStatus.textContent = saving ? 'Saving comment…' : 'Loading history…';

  try {
    const response = saving ? await requestComments(signal, options) : await refreshHistory(board);
    if (!response || signal.aborted) return;
    if (!response.ok) {
      commentStatus.textContent = response.data.error || failureMessage;
      return;
    }

    commentsPane.scrollTop = commentsPane.scrollHeight;
    if (saving) {
      onSave();
      refreshLiveHistory(board);
    }
    const result = saving ? 'Comment saved.' : 'History loaded.';
    commentStatus.textContent = response.temporary ? `${result} Temporary history clears when the server stops.` : result;
  } catch {
    if (!signal.aborted) commentStatus.textContent = failureMessage;
  } finally {
    if (!signal.aborted) setWorkspaceBusy(false);
  }
}

commentForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = commentInput.value;
  if (!text.trim()) {
    commentStatus.textContent = 'Enter a comment first.';
    commentInput.focus();
    return;
  }

  updateComments({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  }, () => {
    if (commentInput.value === text) {
      commentInput.value = '';
    }
  });
});

historyButton.addEventListener('click', () => updateComments());
