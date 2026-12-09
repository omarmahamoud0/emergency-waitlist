// Patient page: sign in once, then the estimate refreshes automatically.
const REFRESH_MS = 10000;
const form = document.querySelector('#status-form');
const signInCard = document.querySelector('#sign-in');
const resultCard = document.querySelector('#result');
const set = (selector, value) => { document.querySelector(selector).textContent = value; };

let credentials = null;
let timer = null;

function show(data) {
  set('#greeting', `Hello, ${data.first_name}`);
  let headline = '';
  let big = '';
  let detail = '';

  if (data.status === 'waiting') {
    headline = 'Your approximate wait time';
    if (data.estimated_minutes === null) {
      big = 'Unavailable';
      detail = 'Please ask at the triage desk.';
    } else {
      big = data.estimated_minutes === 0 ? 'Any moment now' : `About ${roundedEstimate(data.estimated_minutes)}`;
      const ahead = data.people_ahead;
      detail = `${ahead} ${ahead === 1 ? 'person is' : 'people are'} ahead of you. `
        + `You have waited ${formatMinutes(data.waited_minutes)}.`;
    }
  } else if (data.status === 'in_treatment') {
    headline = 'It is your turn';
    big = data.room_number ? `Room ${data.room_number}` : 'In treatment';
  } else {
    headline = 'This visit has ended';
    big = 'Take care';
    detail = 'If you still need help, please speak to the triage desk.';
    clearInterval(timer);
  }

  set('#headline', headline);
  set('#big', big);
  set('#detail', detail);
  set('#updated', `Updated at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
  signInCard.hidden = true;
  resultCard.hidden = false;
}

const fetchStatus = () => api('/api/patient/status', { method: 'POST', body: credentials });

async function refresh() {
  try {
    const data = await fetchStatus();
    if (credentials) show(data); // ignore replies that arrive after signing out
  } catch (err) {
    set('#updated', `Could not update: ${err.message}`);
  }
}

async function signIn(values) {
  credentials = values;
  const data = await fetchStatus();
  // Remember for this tab only, so reloading the page keeps you signed in.
  sessionStorage.setItem('patient', JSON.stringify(values));
  clearInterval(timer);
  timer = setInterval(refresh, REFRESH_MS);
  show(data);
}

onSubmit(form, signIn);

document.querySelector('#done').addEventListener('click', () => {
  clearInterval(timer);
  credentials = null;
  sessionStorage.removeItem('patient');
  form.reset();
  resultCard.hidden = true;
  signInCard.hidden = false;
});

const saved = sessionStorage.getItem('patient');
if (saved) signIn(JSON.parse(saved)).catch(() => sessionStorage.removeItem('patient'));
