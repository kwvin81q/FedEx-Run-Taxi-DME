'use strict';
const $ = (id) => document.getElementById(id);
const key = 'h10-run-taxi-roster-v1';
const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit'
});
const displayDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'
});
const groups = [
  { label: 'Past due', color: 'red' },
  { label: 'Due within 30 days', color: 'yellow' },
  { label: 'More than 30 days', color: 'green' }
];
const defaultAircraft = ['300', '757', '767', '777', '1011', 'MD11'];
const identity = (row) => JSON.stringify([row.employee, row.aircraft.toUpperCase()]);
const dayNumber = (date) => Date.parse(date + 'T00:00:00Z') / 86400000;
const dateLabel = (date) => displayDate.format(new Date(dayNumber(date) * 86400000));
const bucket = (days) => days < 0 ? 0 : days <= 30 ? 1 : 2;
const daysLabel = (days) => days < 0 ? Math.abs(days) + 'd overdue' : days === 0 ? 'Due today' : days + 'd left';

function today(now = new Date()) {
  const parts = Object.fromEntries(calendar.formatToParts(now).map(({ type, value }) => [type, value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

function validate(data) {
  if (!Array.isArray(data)) throw Error('The roster must be a JSON array.');
  const seen = new Set();
  return data.map((entry, i) => {
    const row = {};
    for (const field of ['employee', 'name', 'aircraft', 'taxi', 'expires']) {
      if (typeof entry?.[field] !== 'string') throw Error('Invalid ' + field + ' at record ' + (i + 1) + '.');
      row[field] = entry[field].trim();
    }
    const parsed = new Date(dayNumber(row.expires) * 86400000);
    if (!row.employee || !row.name || !row.aircraft || !['', 'Y', 'N'].includes(row.taxi) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.expires) || row.expires < '1900-01-01' ||
        !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== row.expires) {
      throw Error('Invalid roster values at record ' + (i + 1) + '.');
    }
    const id = identity(row);
    if (seen.has(id)) throw Error('Duplicate employee and aircraft at record ' + (i + 1) + '.');
    seen.add(id);
    return row;
  });
}

let rows = [];
let shownDay;
let editKey;
const form = $('form');
const fields = form.elements;

function notice(message, error = false) {
  $('notice').textContent = message;
  $('notice').classList.toggle('error', error);
}

function commit(next) {
  const clean = validate(next);
  try { localStorage.setItem(key, JSON.stringify(clean)); }
  catch { throw Error('Browser storage is unavailable. Changes were not saved.'); }
  rows = clean;
  render();
}

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function render() {
  shownDay = today();
  const current = dayNumber(shownDay);
  $('asof').textContent = dateLabel(shownDay) + ' · Memphis time';
  const fleets = [...new Set([...defaultAircraft, ...rows.map((row) => row.aircraft)])].sort();
  const chosen = $('fleet').value;
  $('fleet').replaceChildren(new Option('All aircraft', ''), ...fleets.map((value) => new Option(value)));
  $('fleet').value = fleets.includes(chosen) ? chosen : '';
  $('aircraft-options').replaceChildren(...fleets.map((value) => new Option(value)));
  const query = $('search').value.trim().toLowerCase();
  const sorted = rows.map((row) => ({ row, days: dayNumber(row.expires) - current }))
    .sort((a, b) => a.days - b.days || a.row.name.localeCompare(b.row.name) ||
      a.row.employee.localeCompare(b.row.employee) || a.row.aircraft.localeCompare(b.row.aircraft));
  $('stats').replaceChildren();
  $('groups').replaceChildren();
  $('qualification').disabled = $('remove').disabled = rows.length === 0;
  if (!rows.length) $('groups').append(node('p', 'Import your roster or add an employee to get started.', 'empty'));
  groups.forEach(({label, color}, index) => {
    const members = sorted.filter(({ days }) => bucket(days) === index);
    const stat = node('div', '', 'stat ' + color);
    stat.append(node('strong', String(members.length)), node('span', label));
    $('stats').append(stat);
    if (!rows.length) return;
    const visible = members.filter(({row}) =>
      (!$('fleet').value || row.aircraft === $('fleet').value) &&
      (row.name.toLowerCase().includes(query) || row.employee.toLowerCase().includes(query)));
    const section = node('section', '', color);
    section.append(node('h2', label + ' (' + visible.length + ')', 'heading'));
    if (!visible.length) {
      section.append(node('p', 'No matching qualifications.', 'empty'));
    } else {
      const wrapper = node('div', '', 'table');
      const table = node('table');
      const header = table.createTHead().insertRow();
      for (const label of ['Employee', 'Aircraft', 'Taxi', 'Expiration', 'Action']) {
        const column = node('th', label);
        column.scope = 'col';
        header.append(column);
      }
      const body = table.createTBody();
      for (const {row, days} of visible) {
        const tr = body.insertRow();
        tr.insertCell().append(node('span', row.name), node('small', row.employee));
        tr.insertCell().textContent = row.aircraft;
        tr.insertCell().textContent = row.taxi || '—';
        tr.insertCell().append(node('span', dateLabel(row.expires)), node('small', daysLabel(days), 'due'));
        const edit = node('button', 'Edit');
        edit.setAttribute('aria-label', 'Edit ' + row.name + ', ' + row.aircraft);
        edit.addEventListener('click', () => openEditor('edit', row));
        tr.insertCell().append(edit);
      }
      wrapper.append(table);
      section.append(wrapper);
    }
    $('groups').append(section);
  });
}

function openEditor(mode, row) {
  form.reset();
  editKey = mode === 'edit' ? identity(row) : null;
  form.dataset.mode = mode;
  $('dialog-title').textContent = { edit: 'Edit qualification', add: 'Add employee', qualification: 'Add qualification' }[mode];
  $('form-error').textContent = '';
  for (const field of ['employee', 'name', 'aircraft', 'taxi', 'expires']) {
    fields.namedItem(field).value = row?.[field] || '';
  }
  fields.employee.readOnly = fields.name.readOnly = mode === 'edit';
  fields.name.required = mode !== 'qualification';
  if (mode === 'qualification') {
    fields.employee.setAttribute('list', 'employee-options');
    const employees = [...new Map(rows.map((item) => [item.employee, item.name]))]
      .sort((a, b) => a[1].localeCompare(b[1]));
    $('employee-options').replaceChildren(...employees.map(([id, name]) => new Option(name, id)));
  } else {
    fields.employee.removeAttribute('list');
  }
  $('editor').showModal();
}

$('add').onclick = () => openEditor('add');
$('qualification').onclick = () => openEditor('qualification');
$('cancel').onclick = () => $('editor').close();
fields.employee.addEventListener('change', () => {
  if (form.dataset.mode !== 'qualification') return;
  const employee = rows.find((row) => row.employee === fields.employee.value.trim());
  fields.name.value = employee?.name || '';
});
form.onsubmit = (event) => {
  event.preventDefault();
  const updated = Object.fromEntries([...new FormData(form)].map(([field, value]) => [field, value.trim()]));
  const existing = rows.find((row) => row.employee === updated.employee);
  try {
    if (form.dataset.mode === 'add' && existing) throw Error('This employee already exists. Use Add qualification.');
    if (form.dataset.mode === 'qualification') {
      if (!existing) throw Error('Employee number not found. Use Add employee first.');
      updated.name = existing.name;
    }
    if (rows.some((row) => identity(row) !== editKey && identity(row) === identity(updated))) {
      throw Error('This employee already has a record for that aircraft.');
    }
    commit(editKey ? rows.map((row) => identity(row) === editKey ? updated : row) : [...rows, updated]);
    $('editor').close();
    notice('Qualification saved.');
  } catch (error) { $('form-error').textContent = error.message; }
};

function updateRemoval() {
  const count = rows.filter((row) => row.employee === $('remove-choice').value).length;
  $('remove-detail').textContent = 'This removes all ' + count + (count === 1 ? ' qualification' : ' qualifications') + ' for this employee.';
}
$('remove').onclick = () => {
  const staff = [...new Map(rows.map((row) => [row.employee, row.name]))]
    .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  $('remove-choice').replaceChildren(...staff.map(([id, name]) => new Option(name + ' (' + id + ')', id)));
  updateRemoval();
  $('remover').showModal();
};
$('remove-choice').onchange = updateRemoval;
$('remove-cancel').onclick = () => $('remover').close();
$('remove-form').onsubmit = (event) => {
  event.preventDefault();
  try {
    commit(rows.filter((row) => row.employee !== $('remove-choice').value));
    $('remover').close();
    notice('Employee and associated qualifications removed.');
  } catch (error) { notice(error.message, true); $('remover').close(); }
};

$('import').onclick = () => $('file').click();
$('file').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const incoming = validate(JSON.parse(await file.text()));
    if (rows.length && !window.confirm('Replace the current roster with ' + incoming.length + ' qualifications?')) return;
    commit(incoming);
    notice('Imported ' + incoming.length + ' qualifications.');
  } catch (error) { notice('Import failed. ' + error.message, true); }
};
$('export').onclick = () => {
  const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = 'H10-Run-Taxi-Roster-' + today() + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};
$('search').oninput = $('fleet').onchange = render;
function reload() {
  try {
    rows = validate(JSON.parse(localStorage.getItem(key) ?? '[]'));
  } catch {
    notice('Could not read the saved roster. Import a backup to restore it.', true);
  }
  render();
}
window.addEventListener('storage', (event) => {
  if (event.key === key || event.key === null) reload();
});
function refreshDay() {
  if (shownDay !== today()) render();
}
window.addEventListener('focus', refreshDay);
window.addEventListener('pageshow', refreshDay);
document.addEventListener('visibilitychange', refreshDay);
setInterval(refreshDay, 15000);
reload();
