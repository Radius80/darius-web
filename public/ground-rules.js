import { showLogin } from './session.js';

const apiPath = '/api/ground-rules';
const rules = document.querySelector('#current-rules');
const rulesTitle = document.querySelector('#current-rules-title');
const suggestions = document.querySelector('#rule-suggestions');
const suggestionTemplate = document.querySelector('#rule-suggestion-template');
const noSuggestions = document.querySelector('#no-suggestions');
const suggestButton = document.querySelector('#suggest-rule');
const cancelButton = document.querySelector('#cancel-rule');
const ruleForm = document.querySelector('#rule-form');
const ruleInput = document.querySelector('#rule-text');
const status = document.querySelector('#rules-status');
const info = document.querySelector('#rules-info');
const formatPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
let activeRequest;

function closeForm() {
  ruleForm.reset();
  ruleForm.hidden = true;
  suggestButton.setAttribute('aria-expanded', 'false');
}

function renderRules(data) {
  rules.replaceChildren(...data.rules.map((text) => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));

  suggestions.replaceChildren(...data.suggestions.map((suggestion) => {
    const item = suggestionTemplate.content.firstElementChild.cloneNode(true);
    item.dataset.suggestionId = suggestion.id;
    item.querySelector('.rule-text').textContent = suggestion.text;
    item.querySelector('.rule-votes').textContent = data.adminCount
      ? `${formatPercent.format(suggestion.yesVotes / data.adminCount)} yes (${suggestion.yesVotes} of ${data.adminCount} admins)`
      : 'No admins are configured to vote.';
    for (const button of item.querySelectorAll('[data-vote]')) {
      button.disabled = !data.canVote;
      button.setAttribute('aria-pressed', String(button.dataset.vote === suggestion.yourVote));
    }
    return item;
  }));

  noSuggestions.hidden = data.suggestions.length > 0;
  suggestButton.disabled = !data.storageAvailable;
  if (!data.storageAvailable) {
    info.textContent = 'Suggestion storage is unavailable.';
  } else {
    const voting = data.adminCount
      ? 'A rule is added when more than half of all admins vote yes.'
      : 'Voting opens once admins are configured.';
    info.textContent = data.temporary
      ? `${voting} Suggestions, votes, and approved additions clear when the server restarts.`
      : voting;
  }
}

async function requestRules(path = apiPath, method = 'GET', body) {
  if (activeRequest) return false;
  const controller = new AbortController();
  activeRequest = controller;
  const loading = {
    GET: 'Loading rules…',
    POST: 'Submitting suggestion…',
    PUT: 'Saving vote…',
  };
  status.textContent = loading[method];

  try {
    const response = await fetch(path, {
      method,
      signal: controller.signal,
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (controller.signal.aborted) return false;
    if (response.status === 401) {
      showLogin('Your session ended. Sign in to continue.');
      return false;
    }
    const data = await response.json();
    if (controller.signal.aborted) return false;
    if (data.rules) renderRules(data);
    status.textContent = data.error || data.message || '';
    return response.ok;
  } catch {
    if (!controller.signal.aborted) {
      status.textContent = 'Could not update the ground rules. Try again.';
    }
    return false;
  } finally {
    if (activeRequest === controller) activeRequest = undefined;
  }
}

document.addEventListener('workspace:opened', () => requestRules());
document.addEventListener('workspace:locked', () => {
  activeRequest?.abort();
  activeRequest = undefined;
  closeForm();
  suggestButton.disabled = true;
  noSuggestions.hidden = true;
  rules.replaceChildren();
  suggestions.replaceChildren();
  status.textContent = '';
  info.textContent = '';
});

suggestButton.addEventListener('click', () => {
  ruleForm.hidden = false;
  suggestButton.setAttribute('aria-expanded', 'true');
  ruleInput.focus();
});

cancelButton.addEventListener('click', () => {
  closeForm();
  suggestButton.focus();
});

ruleForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = ruleInput.value.trim();
  if (!text) {
    status.textContent = 'Enter a proposed rule.';
    ruleInput.focus();
    return;
  }

  if (await requestRules(apiPath, 'POST', { text })) {
    if (ruleInput.value.trim() === text) closeForm();
    if (ruleForm.hidden) suggestButton.focus();
  }
});

suggestions.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-vote]');
  if (!button || button.disabled) return;
  const { suggestionId } = button.closest('li').dataset;
  const { vote } = button.dataset;
  if (await requestRules(`${apiPath}/${encodeURIComponent(suggestionId)}/vote`, 'PUT', { vote })) {
    if (document.activeElement === document.body) {
      const nextButton = suggestions.querySelector(`[data-suggestion-id="${CSS.escape(suggestionId)}"] [data-vote="${vote}"]`);
      (nextButton ?? rulesTitle).focus();
    }
  }
});
