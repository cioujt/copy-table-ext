'use strict';
// Copy Table — Tableau dashboard extension (network-enabled, self-hosted).
// Shows the marks selected on any worksheet of the dashboard as an HTML table,
// so values can be copied with Ctrl+C or the 複製全部 button (TSV).
// Deliberately no totals row: the API returns already-aggregated rows, so a client-side
// total would be wrong for COUNTD / AVG / ratios. Keep totals on the native worksheet.

const $ = (id) => document.getElementById(id);
const S = { sheet: '', table: null, seq: 0 };

// ---------- data ----------

// getSelectedMarksAsync can return several DataTables (e.g. one per pane); merge those that share columns.
function mergeTables(tables) {
  const nonEmpty = tables.filter((t) => t && t.data && t.data.length);
  if (!nonEmpty.length) return null;
  const sig = (t) => t.columns.map((c) => c.fieldName).join('\u0001');
  const first = nonEmpty[0];
  const data = nonEmpty.filter((t) => sig(t) === sig(first)).flatMap((t) => t.data);
  return { columns: first.columns, data };
}

function isNumCol(col, data) {
  if (col.dataType === 'int' || col.dataType === 'float') return true;
  const v = data.length ? data[0][col.index].nativeValue : null;
  return typeof v === 'number';
}

function cellText(c) {
  const raw = $('raw').checked;
  const v = raw ? c.value : c.formattedValue;
  return v === null || v === undefined ? '' : String(v);
}

// ---------- render ----------

function render() {
  const t = S.table;
  const tbl = $('tbl');
  $('src').textContent = S.sheet;
  $('msg').textContent = '';
  if (!t) {
    tbl.hidden = true;
    $('hint').hidden = false;
    $('count').textContent = '';
    $('btn-copy').disabled = true;
    return;
  }
  const cols = [...t.columns].sort((a, b) => a.index - b.index);
  const num = cols.map((c) => isNumCol(c, t.data));

  const thead = tbl.tHead;
  const tbody = tbl.tBodies[0];
  thead.textContent = '';
  tbody.textContent = '';

  const hr = thead.insertRow();
  cols.forEach((c, i) => {
    const th = document.createElement('th');
    th.textContent = c.fieldName;
    if (num[i]) th.className = 'num';
    hr.appendChild(th);
  });

  const frag = document.createDocumentFragment();
  for (const row of t.data) {
    const tr = document.createElement('tr');
    cols.forEach((c, i) => {
      const td = document.createElement('td');
      td.textContent = cellText(row[c.index]);
      if (num[i]) td.className = 'num';
      tr.appendChild(td);
    });
    frag.appendChild(tr);
  }
  tbody.appendChild(frag);

  $('count').textContent = `${t.data.length} 列`;
  $('hint').hidden = true;
  tbl.hidden = false;
  $('btn-copy').disabled = false;
}

// ---------- copy ----------

function toTsv() {
  const t = S.table;
  const cols = [...t.columns].sort((a, b) => a.index - b.index);
  const clean = (s) => s.replace(/[\t\r\n]+/g, ' ');
  const lines = [cols.map((c) => clean(c.fieldName)).join('\t')];
  for (const row of t.data) lines.push(cols.map((c) => clean(cellText(row[c.index]))).join('\t'));
  return lines.join('\r\n');
}

function copyFallback(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

async function copyAll() {
  if (!S.table) return;
  const text = toTsv();
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch (e) { /* blocked inside the iframe: fall back */ }
  if (!ok) ok = copyFallback(text);
  const msg = $('msg');
  msg.className = ok ? 'ok' : 'err';
  msg.textContent = ok ? `已複製 ${S.table.data.length} 列` : '複製失敗，請框選後按 Ctrl+C';
}

// ---------- Tableau ----------

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

async function loadSelection(ws) {
  const seq = ++S.seq;
  try {
    const marks = await ws.getSelectedMarksAsync();
    if (seq !== S.seq) return; // a newer selection arrived meanwhile
    S.sheet = ws.name;
    S.table = mergeTables(marks.data || []);
  } catch (e) {
    if (seq !== S.seq) return;
    S.sheet = ws.name;
    S.table = null;
    $('hint').textContent = `讀取選取失敗：${e && e.message ? e.message : e}`;
  }
  render();
}

function watchSheet(ws) {
  const reload = debounce(() => loadSelection(ws), 150);
  try { ws.addEventListener(tableau.TableauEventType.MarkSelectionChanged, reload); } catch (e) { /* not supported */ }
}

// ---------- mock (open index.html?mock=1 in a browser, no Tableau needed) ----------

function mockTable() {
  const names = ['game_order_id', 'order_TWtimes', 'product_id', 'amount', 'user_cnt'];
  const types = ['string', 'datetime', 'string', 'float', 'int'];
  const columns = names.map((n, i) => ({ fieldName: n, index: i, dataType: types[i] }));
  const cell = (v, f) => ({ value: v, nativeValue: v, formattedValue: f !== undefined ? f : String(v) });
  const data = Array.from({ length: 12 }, (_, i) => {
    const amt = Math.round(1000 + Math.random() * 99000) / 10;
    return [
      cell(`GO${String(20261200 + i)}`),
      cell(`2026-12-${String(10 + i).padStart(2, '0')} 1${i % 10}:00:00`),
      cell(`prod_${(i % 4) + 1}`),
      cell(amt, amt.toLocaleString('en-US', { minimumFractionDigits: 1 })),
      cell(1000 + i * 137, (1000 + i * 137).toLocaleString('en-US')),
    ];
  });
  return { columns, data };
}

// ---------- init ----------

async function init() {
  $('btn-copy').onclick = copyAll;
  $('raw').onchange = render;

  if (/[?&]mock/.test(location.search)) {
    S.sheet = '(mock)';
    S.table = mockTable();
    render();
    return;
  }
  if (typeof tableau === 'undefined' || !tableau.extensions) {
    $('hint').textContent = 'Tableau Extensions API 載入失敗（lib/tableau.extensions.1.latest.js）';
    return;
  }
  await tableau.extensions.initializeAsync();
  tableau.extensions.dashboardContent.dashboard.worksheets.forEach(watchSheet);
  render();
}

init().catch((e) => { $('hint').textContent = `初始化失敗：${e && e.message ? e.message : e}`; });
