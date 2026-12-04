import { ack, fetchIncidents } from './api.js';

const REFRESH_MS = 2000;

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const errorBox = document.querySelector('.error');
const panel = document.querySelector('[data-testid="incident-panel"]');

const rows = new Map();
const incidents = new Map();
const acked = new Set();
let openId = null;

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

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function ackedMark() {
  const mark = el('span', 'acked', '✓ acked');
  mark.dataset.testid = 'acked';
  return mark;
}

function timeEl(iso) {
  const time = el('time', '', localTime(iso));
  time.dateTime = iso;
  time.title = iso;
  return time;
}

function markRowAcked(id) {
  const li = rows.get(id);
  if (!li) return;
  li.classList.add('is-acked');
  li.querySelector('.state').replaceChildren(ackedMark());
}

// The panel is bound to one incident id, so a list that moves under the pointer cannot change what Ack takes.
function openPanel(id) {
  const i = incidents.get(id);
  if (!i) return;
  openId = id;
  for (const [rid, li] of rows) li.classList.toggle('is-open', rid === id);

  const heading = el('h2', 'panel-id', i.id);
  const facts = el('dl', 'facts');
  for (const [k, v] of [
    ['severity', i.severity],
    ['service', i.service],
    ['region', i.region],
    ['summary', i.summary],
  ]) {
    facts.append(el('dt', '', k), el('dd', '', v));
  }
  facts.append(el('dt', '', 'opened'));
  const dd = el('dd');
  dd.append(timeEl(i.openedAt));
  facts.append(dd);

  const actions = el('div', 'panel-actions');
  if (acked.has(id)) {
    actions.append(ackedMark());
  } else {
    const button = el('button', 'primary', `Ack ${i.id}`);
    button.type = 'button';
    button.dataset.testid = 'panel-ack';
    button.addEventListener('click', () => onPanelAck(id, button));
    actions.append(button);
  }
  const close = el('button', 'close', 'Close');
  close.type = 'button';
  close.addEventListener('click', closePanel);
  actions.append(close);

  panel.replaceChildren(heading, facts, actions);
  panel.setAttribute('aria-label', `Incident ${i.id}`);
  panel.hidden = false;
}

function closePanel() {
  openId = null;
  panel.hidden = true;
  panel.replaceChildren();
  for (const li of rows.values()) li.classList.remove('is-open');
}

async function onPanelAck(id, button) {
  button.disabled = true;
  try {
    await ack(id);
    acked.add(id);
    markRowAcked(id);
    if (openId === id) openPanel(id);
  } catch (err) {
    button.disabled = false;
    showError(`Ack failed for ${id}: ${err.message}`);
  }
}

function createRow(i) {
  const li = el('li', `row ${i.severity}`);
  li.dataset.testid = 'incident-row';
  li.dataset.id = i.id;
  li.tabIndex = 0;
  li.setAttribute('role', 'button');
  li.setAttribute('aria-label', `Open ${i.id}`);
  li.append(
    el('span', 'id', i.id),
    el('span', 'sev', i.severity),
    el('span', 'what', `${i.service} · ${i.region} · ${i.summary}`),
    timeEl(i.openedAt),
    el('span', 'state'),
  );
  li.addEventListener('click', () => openPanel(i.id));
  li.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPanel(i.id);
    }
  });
  if (acked.has(i.id)) {
    li.classList.add('is-acked');
    li.querySelector('.state').replaceChildren(ackedMark());
  }
  return li;
}

// Keyed render: rows already on the board stay (with their state); new incidents go in at the top.
function render(page) {
  const sorted = [...page].sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
  for (const i of sorted) incidents.set(i.id, i);
  let prev = null;
  for (const i of sorted) {
    let li = rows.get(i.id);
    if (!li) {
      li = createRow(i);
      rows.set(i.id, li);
    }
    const expected = prev ? prev.nextElementSibling : list.firstElementChild;
    if (li !== expected) list.insertBefore(li, expected);
    prev = li;
  }
  loader.remove();
  list.hidden = rows.size === 0;
  empty.hidden = rows.size !== 0;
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

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openId) closePanel();
});

refresh();
