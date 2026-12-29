import { showLogin } from './session.js';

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

document.addEventListener('workspace:locked', () => {
  commentForm.reset();
  commentStatus.textContent = '';
  commentPrompt.hidden = false;
  commentPrompt.textContent = 'Select Show history to load saved comments.';
  commentsPane.replaceChildren(commentPrompt);
  lastCommentDate = undefined;
});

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
