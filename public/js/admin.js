// Staff dashboard: waiting list, check-in, rooms and patient charts.
const REFRESH_MS = 5000;
const $ = (selector) => document.querySelector(selector);

let token = sessionStorage.getItem('token');
let options = { priorities: [], staff: [] };
let board = { waiting: [], inTreatment: [], rooms: [] };
let timer = null;
let startVisitId = null;
let chartVisitId = null;

// All staff requests go through here so an expired session returns to the sign-in screen.
async function staffApi(path, opts = {}) {
  try {
    return await api(`/api/admin${path}`, { ...opts, token });
  } catch (err) {
    if (err.status === 401) signedOut();
    throw err;
  }
}

function showMessage(text) {
  $('#message').textContent = text;
  $('#message').hidden = !text;
}

// ---------- sign in / out ----------

async function startDashboard() {
  options = await staffApi('/options');
  fillSelects();
  $('#login').hidden = true;
  $('#dashboard').hidden = false;
  $('#logout').hidden = false;
  await refresh();
  clearInterval(timer);
  timer = setInterval(refresh, REFRESH_MS);
}

function signedOut() {
  clearInterval(timer);
  token = null;
  sessionStorage.removeItem('token');
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  $('#dashboard').hidden = true;
  $('#logout').hidden = true;
  $('#login').hidden = false;
}

onSubmit($('#login-form'), async (values) => {
  ({ token } = await api('/api/admin/login', { method: 'POST', body: values }));
  sessionStorage.setItem('token', token);
  $('#login-form').reset();
  await startDashboard();
});

$('#logout').addEventListener('click', async () => {
  await staffApi('/logout', { method: 'POST' }).catch(() => {});
  signedOut();
});

// ---------- drop-down lists and vital sign inputs ----------

const option = (value, label) => el('option', { value, textContent: label });

function fillSelect(select, items) {
  select.replaceChildren(option('', 'Choose…'), ...items.map(([value, label]) => option(value, label)));
}

const staffWithRole = (role) => options.staff.filter((s) => !role || s.role === role)
  .map((s) => [s.staff_id, `${s.first_name} ${s.last_name}`]);

function fillSelects() {
  fillSelect($('#checkin-form [name="priority_id"]'),
    options.priorities.map((p) => [p.priority_id, `${p.level} - ${p.label}: ${p.description}`]));
  fillSelect($('#checkin-form [name="triage_nurse_id"]'), staffWithRole('nurse'));
  fillSelect($('#start-form [name="physician_id"]'), staffWithRole('physician'));
  fillSelect($('#treatment-form [name="staff_id"]'), staffWithRole());
}

const VITALS = [
  ['temperature_c', 'Temp (°C)', 25, 45, '0.1'],
  ['heart_rate', 'Heart rate', 0, 300, '1'],
  ['systolic_bp', 'Systolic BP', 0, 300, '1'],
  ['diastolic_bp', 'Diastolic BP', 0, 200, '1'],
  ['respiratory_rate', 'Resp. rate', 0, 100, '1'],
  ['oxygen_saturation', 'SpO₂ (%)', 0, 100, '1'],
];

document.querySelectorAll('fieldset.vitals').forEach((fieldset) => {
  for (const [name, label, min, max, step] of VITALS) {
    fieldset.append(el('label', {}, label, el('input', { type: 'number', name, min, max, step })));
  }
});

// ---------- the board ----------

async function refresh() {
  try {
    board = await staffApi('/board');
    showMessage('');
    // Don't redraw while someone is using a drop-down in the table.
    if (!document.activeElement?.matches('td select')) render();
  } catch (err) {
    showMessage(err.message);
  }
}

// Runs a one-click action, then reloads the list.
async function act(path, opts) {
  let problem = '';
  try {
    await staffApi(path, opts);
  } catch (err) {
    problem = err.message;
  }
  document.activeElement?.blur();
  await refresh();
  if (problem) showMessage(problem);
}

const cell = (...children) => el('td', {}, ...children);
const fullName = (v) => `${v.last_name}, ${v.first_name}`;

function button(label, onClick, { secondary = false, disabled = false } = {}) {
  const node = el('button', { type: 'button', textContent: label, disabled, className: secondary ? 'secondary' : '' });
  node.addEventListener('click', onClick);
  return node;
}

function prioritySelect(visit) {
  const select = el('select', { className: `level-${visit.level}`, ariaLabel: `Triage level for ${fullName(visit)}` },
    ...options.priorities.map((p) => option(p.priority_id, `${p.level} - ${p.label}`)));
  select.value = options.priorities.find((p) => p.level === visit.level).priority_id;
  select.addEventListener('change', () =>
    act(`/visits/${visit.visit_id}/priority`, { method: 'PATCH', body: { priority_id: select.value } }));
  return select;
}

const emptyRow = (columns, text) => el('tr', {}, el('td', { colSpan: columns, className: 'empty', textContent: text }));

function render() {
  const freeRooms = board.rooms.filter((r) => r.is_available);
  $('#count-waiting').textContent = board.waiting.length;
  $('#count-treating').textContent = board.inTreatment.length;
  $('#count-rooms').textContent = `${freeRooms.length}/${board.rooms.length}`;
  $('#count-overdue').textContent = board.waiting.filter((v) => v.overdue).length;

  const waitingRows = board.waiting.map((v) => el('tr', { className: v.overdue ? 'overdue' : '' },
    cell(String(v.position)),
    cell(fullName(v)),
    cell(v.access_code),
    cell(prioritySelect(v)),
    cell(v.chief_complaint),
    el('td', { className: 'waited', textContent: formatMinutes(v.waited_minutes) + (v.overdue ? ' ⚠' : '') }),
    cell(v.estimated_minutes === null ? '—' : formatMinutes(v.estimated_minutes)),
    cell(
      button('Treat', () => openStart(v), { disabled: freeRooms.length === 0 }),
      button('Chart', () => openChart(v.visit_id), { secondary: true }),
      button('Left', () => {
        if (confirm(`Remove ${fullName(v)} from the list (left without being seen)?`)) {
          act(`/visits/${v.visit_id}/left`, { method: 'POST' });
        }
      }, { secondary: true }),
    )));
  $('#waiting').replaceChildren(...(waitingRows.length ? waitingRows : [emptyRow(8, 'No one is waiting.')]));

  const treatingRows = board.inTreatment.map((v) => el('tr', {},
    cell(v.room_number),
    cell(fullName(v)),
    cell(v.access_code),
    cell(el('span', { className: `badge level-${v.level}`, textContent: `${v.level} - ${v.label}` })),
    cell(v.chief_complaint),
    cell(`Dr. ${v.physician_name}`),
    cell(
      button('Discharge', () => {
        if (confirm(`Discharge ${fullName(v)}?`)) act(`/visits/${v.visit_id}/discharge`, { method: 'POST' });
      }),
      button('Chart', () => openChart(v.visit_id), { secondary: true }),
    )));
  $('#treating').replaceChildren(...(treatingRows.length ? treatingRows : [emptyRow(7, 'No patients in treatment.')]));
}

// ---------- dialogs ----------

document.querySelectorAll('[data-close]').forEach((node) =>
  node.addEventListener('click', () => node.closest('dialog').close()));

function openForm(dialog, form) {
  form.reset();
  form.querySelector('.error').textContent = '';
  dialog.showModal();
}

$('#new-patient').addEventListener('click', () => {
  $('#checkin-form [name="date_of_birth"]').max = new Date().toLocaleDateString('en-CA');
  openForm($('#checkin-dialog'), $('#checkin-form'));
});

onSubmit($('#checkin-form'), async (values) => {
  const result = await staffApi('/visits', { method: 'POST', body: values });
  $('#checkin-dialog').close();
  $('#new-code').textContent = result.access_code;
  $('#new-code-help').textContent = `They sign in with last name "${result.last_name}" and this code.`;
  $('#code-dialog').showModal();
  await refresh();
});

function openStart(visit) {
  startVisitId = visit.visit_id;
  openForm($('#start-dialog'), $('#start-form'));
  $('#start-name').textContent = `${fullName(visit)}: ${visit.chief_complaint}`;
  fillSelect($('#start-form [name="room_id"]'),
    board.rooms.filter((r) => r.is_available).map((r) => [r.room_id, `${r.room_number} (${r.room_type})`]));
}

onSubmit($('#start-form'), async (values) => {
  await staffApi(`/visits/${startVisitId}/start`, { method: 'POST', body: values });
  $('#start-dialog').close();
  await refresh();
});

// ---------- patient chart ----------

const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function loadChart() {
  const chart = await staffApi(`/visits/${chartVisitId}`);
  $('#chart-name').textContent = `${chart.first_name} ${chart.last_name} (${chart.access_code})`;

  const info = [
    ['Complaint', chart.chief_complaint], ['Arrived', when(chart.arrival_time)],
    ['Born', chart.date_of_birth], ['Sex', chart.sex], ['Health card', chart.health_card_number],
    ['Phone', chart.phone], ['Emergency contact', chart.emergency_contact], ['Allergies', chart.allergies],
  ];
  $('#chart-info').replaceChildren(...info.flatMap(([label, value]) =>
    [el('dt', { textContent: label }), el('dd', { textContent: value || '—' })]));

  const vitalText = (v) => VITALS.filter(([name]) => v[name] !== null)
    .map(([name, label]) => `${label}: ${v[name]}`).join(', ');
  const list = (items, toText) => (items.length ? items.map(toText) : ['None recorded.'])
    .map((text) => el('li', { textContent: text }));

  $('#chart-vitals').replaceChildren(...list(chart.vitals, (v) => `${when(v.recorded_at)}: ${vitalText(v)}`));
  $('#chart-treatments').replaceChildren(...list(chart.treatments,
    (t) => `${when(t.performed_at)}: ${t.treatment_type.replace('_', ' ')}, ${t.description} (${t.staff_name})`));
}

async function openChart(visitId) {
  chartVisitId = visitId;
  try {
    await loadChart();
  } catch (err) {
    showMessage(err.message);
    return;
  }
  $('#vitals-form').reset();
  $('#treatment-form').reset();
  document.querySelectorAll('#chart-dialog .error').forEach((e) => { e.textContent = ''; });
  $('#chart-dialog').showModal();
}

for (const [formId, path] of [['#vitals-form', 'vitals'], ['#treatment-form', 'treatments']]) {
  onSubmit($(formId), async (values) => {
    await staffApi(`/visits/${chartVisitId}/${path}`, { method: 'POST', body: values });
    $(formId).reset();
    await loadChart();
  });
}

if (token) startDashboard().catch((err) => showMessage(err.message));
