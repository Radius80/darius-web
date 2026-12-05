const status = document.querySelector('#status');
const checkButton = document.querySelector('#check');

async function checkServer() {
  checkButton.disabled = true;
  status.dataset.state = 'checking';
  status.textContent = 'Checking the server…';

  try {
    const response = await fetch('/api/health');
    if (!response.ok) {
      throw new Error(`Health check returned HTTP ${response.status}`);
    }

    const health = await response.json();
    status.dataset.state = 'online';
    status.textContent = `Online · Node.js ${health.node}`;
  } catch {
    status.dataset.state = 'offline';
    status.textContent = 'The server did not respond. Try again.';
  } finally {
    checkButton.disabled = false;
  }
}

checkButton.addEventListener('click', checkServer);
void checkServer();
