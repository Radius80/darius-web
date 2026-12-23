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

function appendComment({ text, createdAt }) {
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
  entry.textContent = `user-${text}`;
  commentsPane.append(entry);
}

async function updateComments(options, render) {
  const saving = options?.method === 'POST';
  const failureMessage = saving ? 'Could not save the comment.' : 'Could not load comment history.';
  commentButton.disabled = true;
  historyButton.disabled = true;
  commentStatus.textContent = saving ? 'Saving comment…' : 'Loading history…';

  try {
    const response = await fetch('/api/comments', options);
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
    commentButton.disabled = false;
    historyButton.disabled = false;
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
