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
