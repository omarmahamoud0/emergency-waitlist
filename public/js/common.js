// Helpers shared by the patient and staff pages.

// Calls the server and returns JSON, or throws an Error with a readable message.
async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(path, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new Error('Cannot reach the server. Please try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.error || 'Something went wrong.');
    error.status = response.status;
    throw error;
  }
  return data;
}

// Builds an element. Text is always inserted as text, never as HTML (prevents XSS).
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const formData = (form) => Object.fromEntries(new FormData(form));

function formatMinutes(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}

// Patients see estimates rounded up to 5 minutes, so they don't look falsely precise.
const roundedEstimate = (minutes) => formatMinutes(Math.ceil(minutes / 5) * 5);

// Handles a form submit: stops page reload, blocks double clicks, shows errors.
function onSubmit(form, handler) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const error = form.querySelector('.error');
    error.textContent = '';
    button.disabled = true;
    try {
      await handler(formData(form));
    } catch (err) {
      error.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  });
}
