const form = document.querySelector('#calculator');
const firstNumber = document.querySelector('#first-number');
const operation = document.querySelector('#operation');
const secondNumber = document.querySelector('#second-number');
const output = document.querySelector('#result');
const formatNumber = new Intl.NumberFormat('en', { maximumSignificantDigits: 16 });

const operations = {
  add: (left, right) => left + right,
  subtract: (left, right) => left - right,
  multiply: (left, right) => left * right,
  divide: (left, right) => left / right,
};

form.addEventListener('input', () => {
  output.textContent = '—';
  output.classList.remove('error');
});

form.addEventListener('submit', (event) => {
  event.preventDefault();

  const right = secondNumber.valueAsNumber;
  const result = operations[operation.value](firstNumber.valueAsNumber, right);
  let error = '';

  if (operation.value === 'divide' && right === 0) {
    error = 'Cannot divide by zero.';
  } else if (!Number.isFinite(result)) {
    error = 'This result is outside the supported range.';
  }

  output.classList.toggle('error', Boolean(error));
  output.textContent = error || formatNumber.format(result || 0);
});

const commentForm = document.querySelector('#comment-form');
const commentInput = document.querySelector('#txt_Comment');
const commentsPane = document.querySelector('#blb_Comments');
const commentButton = document.querySelector('#submit-comment');
const historyButton = document.querySelector('#show-history');
const commentPrompt = document.querySelector('#comment-prompt');
const commentStatus = document.querySelector('#comment-status');
const formatCommentDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });
let lastCommentDate;

const loginPanel = document.querySelector('#login-panel');
const loginForm = document.querySelector('#login-form');
const nameInput = document.querySelector('#student-name');
const studentNumberInput = document.querySelector('#student-number');
const signInButton = document.querySelector('#sign-in');
const loginStatus = document.querySelector('#login-status');
const siteNav = document.querySelector('#site-nav');
const workspaceContent = document.querySelector('#workspace-content');
const workspaceTitle = document.querySelector('#workspace-title');
const signedInName = document.querySelector('#signed-in-name');
const signOutButton = document.querySelector('#sign-out');
const signOutStatus = document.querySelector('#sign-out-status');

function showWorkspace(name) {
  loginForm.reset();
  loginStatus.textContent = '';
  loginPanel.hidden = true;
  signedInName.textContent = `Signed in as ${name}`;
  siteNav.hidden = false;
  workspaceContent.hidden = false;
}

function showLogin(message = '') {
  workspaceContent.hidden = true;
  siteNav.hidden = true;
  signedInName.textContent = '';
  signOutStatus.textContent = '';
  commentForm.reset();
  commentStatus.textContent = '';
  commentPrompt.hidden = false;
  commentPrompt.textContent = 'Select Show history to load saved comments.';
  commentsPane.replaceChildren(commentPrompt);
  lastCommentDate = undefined;
  loginPanel.hidden = false;
  loginStatus.textContent = message;
  nameInput.focus();
}

function setWorkspaceBusy(busy) {
  commentButton.disabled = busy;
  historyButton.disabled = busy;
  signOutButton.disabled = busy;
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (signInButton.disabled) return;
  signInButton.disabled = true;
  loginStatus.textContent = 'Signing in…';

  try {
    const response = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: nameInput.value, studentNumber: studentNumberInput.value }),
    });
    const data = await response.json();
    if (!response.ok) {
      loginStatus.textContent = data.error || 'Could not sign in. Try again.';
      return;
    }

    showWorkspace(data.name);
    workspaceTitle.focus();
  } catch {
    loginStatus.textContent = 'Could not sign in. Try again.';
  } finally {
    signInButton.disabled = false;
  }
});

signOutButton.addEventListener('click', async () => {
  setWorkspaceBusy(true);
  signOutStatus.textContent = '';

  try {
    const response = await fetch('/api/session', { method: 'DELETE' });
    if (!response.ok) throw new Error('Sign-out request failed');
    showLogin();
  } catch {
    signOutStatus.textContent = 'Could not sign out. Try again.';
  } finally {
    setWorkspaceBusy(false);
  }
});

async function restoreSession() {
  try {
    const response = await fetch('/api/session');
    if (response.status === 401) return;
    if (!response.ok) throw new Error('Session request failed');
    const { name } = await response.json();
    showWorkspace(name);
  } catch {
    loginStatus.textContent = 'Could not check your sign-in. You can try signing in below.';
  } finally {
    signInButton.disabled = false;
  }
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

async function updateComments(options, render) {
  const saving = options?.method === 'POST';
  const failureMessage = saving ? 'Could not save the comment.' : 'Could not load comment history.';
  setWorkspaceBusy(true);
  commentStatus.textContent = saving ? 'Saving comment…' : 'Loading history…';

  try {
    const response = await fetch('/api/comments', options);
    if (response.status === 401) {
      showLogin('Your session ended. Sign in to continue.');
      return;
    }
    const data = await response.json();
    if (!response.ok) {
      commentStatus.textContent = data.error || failureMessage;
      return;
    }

    render(data);
    commentsPane.scrollTop = commentsPane.scrollHeight;
    const temporary = response.headers.get('X-Comment-Storage') === 'temporary';
    const result = saving ? 'Comment saved.' : 'History loaded.';
    commentStatus.textContent = temporary ? `${result} Temporary history clears when the server stops.` : result;
  } catch {
    commentStatus.textContent = failureMessage;
  } finally {
    setWorkspaceBusy(false);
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
  }, (comment) => {
    commentPrompt.hidden = true;
    appendComment(comment);
    if (commentInput.value === text) {
      commentInput.value = '';
    }
  });
});

historyButton.addEventListener('click', () => {
  updateComments(undefined, (history) => {
    commentPrompt.hidden = history.length > 0;
    commentPrompt.textContent = 'No saved comments yet.';
    commentsPane.replaceChildren(commentPrompt);
    lastCommentDate = undefined;
    history.forEach(appendComment);
  });
});

restoreSession();
