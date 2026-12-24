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

// ---------- crosstab (Measure Names / Measure Values) ----------

// fieldName of the Measure Names / Values columns — not yet confirmed on Cloud. If a sheet is not
// pivoted, check the "[copy_table] columns:" console log for the real names and add them here.
const MEASURE_NAMES = ['Measure Names', '度量名稱'];
const MEASURE_VALUES = ['Measure Values', '度量值'];

// Long rows (dims… | Measure Names | Measure Values) -> one row per dim combination,
// one column per measure. Returns null when the table has no Measure Names/Values pair.
function toCrosstab(t) {
  const cols = [...t.columns].sort((a, b) => a.index - b.index);
  const mn = cols.find((c) => MEASURE_NAMES.includes(c.fieldName));
  const mv = cols.find((c) => MEASURE_VALUES.includes(c.fieldName));
  if (!mn || !mv) return null;
  const keyCols = cols.filter((c) => c !== mn && c !== mv);
  const measures = [];
  const rows = new Map(); // key -> { keys: [...], vals: Map(measure -> text) }
  // Selected marks of a Measure Values sheet come back in reverse screen order (both the rows and
  // the measures; observed 2026-12-24), so walk them backwards. Non-crosstab sheets (e.g. R15)
  // came back in screen order and are not reversed.
  for (const r of [...t.data].reverse()) {
    const m = cellText(r[mn.index]);
    if (!measures.includes(m)) measures.push(m);
    const keys = keyCols.map((c) => cellText(r[c.index]));
    const k = keys.join('\u0001');
    if (!rows.has(k)) rows.set(k, { keys, vals: new Map() });
    rows.get(k).vals.set(m, cellText(r[mv.index]));
  }
  return {
    header: [...keyCols.map((c) => c.fieldName), ...measures],
    body: [...rows.values()].map((r) => [...r.keys, ...measures.map((m) => r.vals.get(m) ?? '')]),
  };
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

// Returns { text, rows, crosstab }.
function toTsv() {
  const t = S.table;
  const clean = (s) => String(s).replace(/[\t\r\n]+/g, ' ');
  const line = (arr) => arr.map(clean).join('\t');
  const x = toCrosstab(t);
  if (x) {
    return { text: [line(x.header), ...x.body.map(line)].join('\r\n'), rows: x.body.length, crosstab: true };
  }
  const cols = [...t.columns].sort((a, b) => a.index - b.index);
  const lines = [line(cols.map((c) => c.fieldName))];
  for (const row of t.data) lines.push(line(cols.map((c) => cellText(row[c.index]))));
  return { text: lines.join('\r\n'), rows: t.data.length, crosstab: false };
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
  const out = toTsv();
  const text = out.text;
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch (e) { /* blocked inside the iframe: fall back */ }
  if (!ok) ok = copyFallback(text);
  if (ok) setStatus(`已複製 ${out.rows} 列${out.crosstab ? '（crosstab）' : ''}`, 'ok');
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
    if (S.table) console.log('[copy_table] columns:', S.table.columns.map((c) => c.fieldName));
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

// ?mock=mv: Measure Names / Values long format (date × 3 measures) to test the crosstab pivot.
function mockMeasureValues() {
  const columns = ['Day of TWdate', 'Measure Names', 'Measure Values'].map((n, i) => ({ fieldName: n, index: i }));
  const cell = (v, f) => ({ value: v, nativeValue: v, formattedValue: f !== undefined ? f : String(v) });
  const data = [];
  for (let d = 16; d <= 20; d++) {
    const day = `2026年12月${d}日`;
    const rev = 10000 + d * 1234;
    const users = 100 + d * 7;
    data.push([cell(day), cell('SUM(revenue)'), cell(rev, rev.toLocaleString('en-US'))]);
    data.push([cell(day), cell('CNTD(user_id)'), cell(users)]);
    data.push([cell(day), cell('ARPU'), cell(rev / users, (rev / users).toFixed(1))]);
  }
  return { columns, data: data.reverse() }; // mimic the API's reverse order
}

// ---------- init ----------

async function init() {
  $('btn-copy').onclick = copyAll;

  if (/[?&]mock/.test(location.search)) {
    const mv = /[?&]mock=mv/.test(location.search);
    S.sheet = mv ? '(mock mv)' : '(mock)';
    S.table = mv ? mockMeasureValues() : mockTable();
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
