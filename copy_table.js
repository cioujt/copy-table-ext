'use strict';
// Copy Table — Tableau dashboard extension (network-enabled, self-hosted).
// Tracks the marks selected on any worksheet of the dashboard; the 複製全部 button copies
// them (with a header row) as TSV, ready to paste into Excel. No data is displayed.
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

function cellText(c) {
  const v = c.formattedValue;
  return v === null || v === undefined ? '' : String(v);
}

// ---------- status ----------

function setStatus(text, cls) {
  const el = $('status');
  el.textContent = text;
  el.className = cls || '';
  el.title = text;
}

function render() {
  const t = S.table;
  $('btn-copy').disabled = !t;
  if (t) setStatus(`已選 ${t.data.length} 列（${S.sheet}）`, 'sel');
  else setStatus('在表上選取');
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
  if (ok) setStatus(`已複製 ${S.table.data.length} 列`, 'ok');
  else setStatus('複製失敗', 'err');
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
    setStatus(`讀取選取失敗：${e && e.message ? e.message : e}`, 'err');
    $('btn-copy').disabled = true;
    return;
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

  if (/[?&]mock/.test(location.search)) {
    S.sheet = '(mock)';
    S.table = mockTable();
    render();
    return;
  }
  if (typeof tableau === 'undefined' || !tableau.extensions) {
    setStatus('Tableau Extensions API 載入失敗', 'err');
    return;
  }
  await tableau.extensions.initializeAsync();
  tableau.extensions.dashboardContent.dashboard.worksheets.forEach(watchSheet);
  render();
}

init().catch((e) => setStatus(`初始化失敗：${e && e.message ? e.message : e}`, 'err'));
