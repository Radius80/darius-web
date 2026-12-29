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
  document.dispatchEvent(new Event('workspace:opened'));
}

export function showLogin(message = '') {
  workspaceContent.hidden = true;
  siteNav.hidden = true;
  signedInName.textContent = '';
  signOutStatus.textContent = '';
  document.dispatchEvent(new Event('workspace:locked'));
  loginPanel.hidden = false;
  loginStatus.textContent = message;
  nameInput.focus();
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
  workspaceContent.inert = true;
  signOutStatus.textContent = '';

  try {
    const response = await fetch('/api/session', { method: 'DELETE' });
    if (!response.ok) throw new Error('Sign-out request failed');
    showLogin();
  } catch {
    signOutStatus.textContent = 'Could not sign out. Try again.';
  } finally {
    workspaceContent.inert = false;
  }
});

async function restoreSession() {
  try {
    const response = await fetch('/api/session');
    if (response.status === 401) {
      if (loginPanel.hidden) showLogin('Your session ended. Sign in to continue.');
      return;
    }
    if (!response.ok) throw new Error('Session request failed');
    const { name } = await response.json();
    showWorkspace(name);
  } catch {
    showLogin('Could not check your sign-in. You can try signing in below.');
  } finally {
    signInButton.disabled = false;
  }
}

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    workspaceContent.hidden = true;
    siteNav.hidden = true;
    signInButton.disabled = true;
    restoreSession();
  }
});

restoreSession();
