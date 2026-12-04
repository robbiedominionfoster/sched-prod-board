import { ack, fetchIncidents } from './api.js';

const REFRESH_MS = 2000;

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const errorBox = document.querySelector('.error');

const rows = new Map();
const acked = new Set();

// The viewer's locale decides the order (dd/mm in EU locales, mm/dd in en-US); the zone is theirs too.
const timeFormat = new Intl.DateTimeFormat(undefined, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function localTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : timeFormat.format(d);
}

function span(cls, text) {
  const el = document.createElement('span');
  el.className = cls;
  el.textContent = text;
  return el;
}

function markAcked(li) {
  li.classList.add('is-acked');
  const slot = li.querySelector('.act');
  slot.replaceChildren(span('acked', '✓ acked'));
  slot.firstChild.dataset.testid = 'acked';
}

async function onAck(event) {
  const button = event.currentTarget;
  const li = button.closest('[data-testid="incident-row"]');
  const { id } = li.dataset;
  button.disabled = true;
  try {
    await ack(id);
    acked.add(id);
    markAcked(li);
  } catch (err) {
    button.disabled = false;
    showError(`Ack failed for ${id}: ${err.message}`);
  }
}

function createRow(i) {
  const li = document.createElement('li');
  li.dataset.testid = 'incident-row';
  li.dataset.id = i.id;
  li.className = `row ${i.severity}`;

  const time = document.createElement('time');
  time.dateTime = i.openedAt;
  time.title = i.openedAt;
  time.textContent = localTime(i.openedAt);

  const act = document.createElement('span');
  act.className = 'act';
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.testid = 'ack';
  button.textContent = 'Ack';
  button.addEventListener('click', onAck);
  act.append(button);

  li.append(
    span('id', i.id),
    span('sev', i.severity),
    span('what', `${i.service} · ${i.region} · ${i.summary}`),
    time,
    act,
  );
  if (acked.has(i.id)) markAcked(li);
  return li;
}

// Keyed render: existing rows (and their acked state) stay; new ones go in at the top.
function render(incidents) {
  const sorted = [...incidents].sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
  const seen = new Set();
  let prev = null;
  for (const i of sorted) {
    seen.add(i.id);
    let li = rows.get(i.id);
    if (!li) {
      li = createRow(i);
      rows.set(i.id, li);
    }
    const expected = prev ? prev.nextElementSibling : list.firstElementChild;
    if (li !== expected) list.insertBefore(li, expected);
    prev = li;
  }
  for (const [id, li] of rows) {
    if (!seen.has(id)) {
      li.remove();
      rows.delete(id);
    }
  }
  loader.remove();
  list.hidden = incidents.length === 0;
  empty.hidden = incidents.length !== 0;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

async function refresh() {
  try {
    const page = await fetchIncidents();
    render(page.incidents);
    errorBox.hidden = true;
  } catch (err) {
    showError(`Could not load incidents: ${err.message}`);
  } finally {
    setTimeout(refresh, REFRESH_MS);
  }
}

refresh();
