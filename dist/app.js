'use strict';
/* Mika Control Room. Talks only to its own server (tools/server.py). */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const icons = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  commands: '<path d="m5 7 5 5-5 5m8 0h6"/>',
  connections: '<path d="M2 12h4l3-7 5 14 3-7h5"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  logs: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h3"/>',
  host: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01m0 9h.01"/>',
  settings: '<path d="M4 7h10m4 0h2M4 17h4m4 0h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8a2.8 2.8 0 0 1-4-4l8-8-1.3-1.3a4 4 0 0 0-5-5l2.6 2.6-1.4 2.8-2.8 1.4L6.5 6.9"/>',
  moon: '<path d="M20.9 13.3A8.8 8.8 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.6M4 4v4h4m-4 5a8 8 0 0 0 14.5 4.6M20 20v-4h-4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
  temp: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z"/><path d="M12 9v7"/>',
  alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4m0 3h.01"/>',
  play: '<path d="M7 5v14l11-7z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10m12-8c0 4-6 4-11 8"/>',
  download: '<path d="M12 4v11m-4-4 4 4 4-4M5 19h14"/>',
  package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9m0-9L4 7.5"/>',
  send: '<path d="M21 3 3 10l7 3 3 7 8-17Z"/><path d="m10 13 4-4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
const ico = (n) => '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[n] + '</svg>';
const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.6 4.9 2.7 7.6 7.5 8.4.6.1.6 1 0 1.1-4.8.8-6.9 3.5-7.5 8.4-.1.6-1 .6-1.1 0-.6-4.9-2.7-7.6-7.5-8.4-.6-.1-.6-1 0-1.1 4.8-.8 6.9-3.5 7.5-8.4.1-.6 1-.6 1.1 0Z"/></svg>';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat();
const num = (v) => (v != null && Number.isFinite(Number(v)) ? nf.format(Number(v)) : '—');
const dtf = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const time = (t) => (t && Number.isFinite(Date.parse(t)) ? dtf.format(new Date(t)) : '—');
function ago(t) {
  const ms = Date.now() - Date.parse(t);
  if (!Number.isFinite(ms)) return '—';
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  return h < 48 ? h + ' h ago' : Math.round(h / 24) + ' days ago';
}
function span(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
}
const duration = (fromIso) => span(Date.now() - Date.parse(fromIso));
const mib = (b) => (Number.isFinite(b) ? (b / 1048576).toFixed(1) + ' MiB' : '—');
const gib = (b) => (Number.isFinite(b) ? (b / 1073741824).toFixed(b < 10737418240 ? 1 : 0) + ' GB' : '—');
const pct = (v) => (Number.isFinite(v) ? num(Math.round(v * 10) / 10) + '%' : '—');

const SERVICES = ['Mika process', 'Discord Gateway', 'MongoDB Main', 'MongoDB Cache', 'AniList', 'Kitsu'];
const SERVICE_ICONS = { 'Mika process': 'host', 'Discord Gateway': 'connections', 'MongoDB Main': 'database', 'MongoDB Cache': 'database', AniList: 'connections', Kitsu: 'connections' };
const SERVICE_DETAIL = { 'Mika process': 'systemd unit', 'Discord Gateway': 'No events since start', 'MongoDB Main': 'No events since start', 'MongoDB Cache': 'No events since start', AniList: 'No events since start', Kitsu: 'No events since start' };
const titles = { overview: 'Overview', logs: 'Logs & incidents', system: 'System', maintenance: 'Maintenance', settings: 'Settings' };
const POLL_MS = 5000, BUSY_POLL_MS = 1500;

/* ---------- State ---------- */
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};
let data = null;           // latest /api/status
let authState = null;      // { enabled, setupDone, signedIn, username }
let conn = 'connecting';   // connecting | ok | locked | offline
let connError = '';
let range = 24;
let current = 'overview';
let toastTimer, pollTimer;
const view = { logQ: '', logLevel: 'All levels', logSource: 'All sources' };
const detailMap = new Map();

/* ---------- Building blocks ---------- */
const button = (text, action, extra = '', attrs = '') => '<button type="button" class="btn ' + extra + '" data-act="' + esc(action) + '"' + attrs + '>' + esc(text) + '</button>';
function detail(text, value) {
  const k = String(detailMap.size);
  detailMap.set(k, { text, value });
  return '<button type="button" class="inline" data-detail="' + k + '">' + esc(text) + '</button>';
}
const badge = (text, t) => '<span class="chip ' + t + '">' + esc(text) + '</span>';
const tone = (s) => ({ Healthy: 'ok', Degraded: 'warn', Offline: 'error', ok: 'ok', warn: 'warn', error: 'error', info: 'info', running: 'info', failed: 'error' }[s] || 'unknown');
const levelName = (s) => ({ ok: 'Recovered', warn: 'Warning', error: 'Error', info: 'Info' }[s] || s);
const live = (id, html) => '<div data-live="' + id + '">' + html + '</div>';
const panel = (title, sub, body, actions = '') => '<section class="panel"><div class="panel-head"><div><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' + actions + '</div>' + body + '</section>';
const head = (t, s, actions = '') => '<div class="page-head"><div><h1>' + esc(t) + '</h1><p>' + esc(s) + '</p></div>' + actions + '</div>';
const note = (s, html = false, extra = '') => '<p class="note ' + extra + '">' + ico(extra === 'warn' ? 'alert' : 'info') + '<span>' + (html ? s : esc(s)) + '</span></p>';
const empty = (s) => '<p class="empty">' + esc(s) + '</p>';
const facts = (rows) => '<div class="facts">' + rows.map(([k, v]) => '<div class="fact"><small>' + esc(k) + '</small><strong title="' + esc(v) + '">' + esc(v) + '</strong></div>').join('') + '</div>';

/** cols: [{ name, kind }] kind: 'meta' | 'primary' | 'num' (labelled on phones) | 'mono' | '' */
function table(cols, rows, em = 'No rows match these filters.', compact = false) {
  if (!rows.length) return empty(em);
  const cls = (c) => ({ primary: 'primary wrap', mono: 'mono' }[c.kind] || c.kind || '');
  const label = (c) => (c.kind === 'num' ? ' data-label="' + esc(c.name) + '"' : '');
  return '<div class="table-wrap" tabindex="0" role="region" aria-label="' + esc(cols.map((c) => c.name).join(', ')) + ' table"><table class="stack' + (compact ? ' compact' : '') + '"><thead><tr>'
    + cols.map((c) => '<th scope="col">' + esc(c.name) + '</th>').join('') + '</tr></thead><tbody>'
    + rows.map((row) => '<tr>' + row.map((x, i) => '<td class="' + cls(cols[i]) + '"' + label(cols[i]) + '>' + x + '</td>').join('') + '</tr>').join('')
    + '</tbody></table></div>';
}
const input = (id, label, value, type = 'search', extra = '') => '<input id="' + id + '" name="' + id + '" type="' + type + '" placeholder="' + esc(label) + '" aria-label="' + esc(label) + '" value="' + esc(value) + '" ' + (extra || 'autocomplete="off"') + '>';
const field = (id, label, type, autocomplete, value = '') => '<label class="field"><span>' + esc(label) + '</span><input id="' + id + '" name="' + id + '" type="' + type + '" autocomplete="' + autocomplete + '" value="' + esc(value) + '" required></label>';
const select = (id, label, values, value) => '<select id="' + id + '" aria-label="' + esc(label) + '">' + values.map((v) => {
  const [k, t] = Array.isArray(v) ? v : [v, v];
  return '<option value="' + esc(k) + '"' + (String(value) === String(k) ? ' selected' : '') + '>' + esc(t) + '</option>';
}).join('') + '</select>';
const rangeCtl = () => select('range', 'Time range', [[6, 'Last 6 hours'], [24, 'Last 24 hours'], [168, 'Last 7 days']], range);

const stamp = () => Date.parse(data?.capturedAt) || Date.now();
function recent(a) {
  const end = stamp(), start = end - range * 3600000;
  return (a || []).filter((x) => { const t = Date.parse(x.time); return t >= start && t <= end; });
}
function serviceRows(list) {
  return (list || []).map((s) => '<div class="service"><span class="svc-icon">' + ico(SERVICE_ICONS[s.name] || 'connections') + '</span><div>' + detail(s.name, s) + '<small>' + esc(s.detail || SERVICE_DETAIL[s.name] || '') + '</small></div>' + badge(s.status, tone(s.status)) + '</div>').join('') || empty('No service states yet.');
}
const card = (t, v, sub, icon, cls = '') => '<div class="card ' + cls + '"><div class="card-top"><span>' + esc(t) + '</span><span class="kpi-ico">' + ico(icon) + '</span></div><div class="big">' + esc(v) + '</div><small>' + esc(sub) + '</small></div>';

/** Events and errors over the selected range, from the journal. */
function chart(arr) {
  if (!arr.length) return empty('No events logged in this time range.');
  const buckets = range === 168 ? 14 : 12;
  const start = stamp() - range * 3600000, step = (range * 3600000) / buckets;
  const marks = Array.from({ length: buckets }, () => [0, 0]);
  for (const x of arr) {
    const i = Math.min(buckets - 1, Math.floor((Date.parse(x.time) - start) / step));
    if (i >= 0) { marks[i][0]++; if (x.level === 'error') marks[i][1]++; }
  }
  const max = Math.max(4, Math.ceil(Math.max(...marks.map((m) => m[0])) / 4) * 4);
  const lx = (i) => 44 + (i * 556) / (buckets - 1);
  const ly = (v) => 141 - (v / max) * 124;
  const points = (n) => marks.map((m, i) => lx(i).toFixed(1) + ',' + ly(m[n]).toFixed(1)).join(' ');
  const guides = [0, 1, 2, 3, 4].map((i) => '<line class="guide" x1="44" x2="600" y1="' + ly((max * i) / 4) + '" y2="' + ly((max * i) / 4) + '"/><text text-anchor="end" x="36" y="' + (ly((max * i) / 4) + 4) + '">' + num((max * i) / 4) + '</text>').join('');
  const xLabels = [0, 1, 2, 3].map((i) => '<text text-anchor="' + (i === 0 ? 'start' : i === 3 ? 'end' : 'middle') + '" x="' + (44 + (i * 556) / 3) + '" y="162">' + (i === 3 ? 'Now' : Math.round(range * (1 - i / 3)) + 'h ago') + '</text>').join('');
  const hits = marks.map((m, i) => '<circle tabindex="0" class="hit" cx="' + lx(i) + '" cy="' + ly(m[0]) + '" r="4.5"><title>' + esc(time(new Date(start + i * step).toISOString())) + ': ' + m[0] + ' events, ' + m[1] + ' errors</title></circle>').join('');
  return '<svg class="chart" viewBox="0 0 610 168" role="img" aria-label="Logged events and errors over ' + range + ' hours">'
    + '<defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>'
    + guides + '<polygon class="fill" points="44,141 ' + points(0) + ' 600,141"/><polyline class="plot" points="' + points(0) + '"/><polyline class="plot second" points="' + points(1) + '"/>' + hits + xLabels
    + '</svg><div class="legend"><span>Events</span><span>Errors</span></div>';
}

const LOG_COLS = [{ name: 'Time', kind: 'meta' }, { name: 'Source', kind: 'meta' }, { name: 'Event', kind: 'primary' }, { name: 'Level', kind: '' }];
const logRows = (logs) => logs.map((x) => [esc(time(x.time)), esc(x.source), detail(x.message, x), badge(levelName(x.level), tone(x.level))]);
const logTable = (logs) => table(LOG_COLS, logRows(logs), 'No events match this time range or filter.', true);

/** Group errors by their first sentence ("Guess queue failed.") so repeat problems stand out. */
function topErrors(logs) {
  const agg = new Map();
  for (const x of logs) {
    if (x.level !== 'error') continue;
    const key = (x.message.match(/^[^.:\n]{3,80}[.:]/) || [x.message.slice(0, 80)])[0].replace(/:$/, '');
    const a = agg.get(key) || { count: 0, last: x.time, source: x.source, sample: x };
    a.count++;
    if (x.time > a.last) a.last = x.time;
    agg.set(key, a);
  }
  return [...agg].sort((a, b) => b[1].count - a[1].count).slice(0, 10);
}
const ERROR_COLS = [{ name: 'Error', kind: 'primary' }, { name: 'Source', kind: 'meta' }, { name: 'Count', kind: 'num' }, { name: 'Last seen', kind: 'meta' }];
const errorTable = (logs) => table(ERROR_COLS, topErrors(logs).map(([k, a]) => [detail(k, a.sample), esc(a.source), num(a.count), esc(ago(a.last))]), 'No errors in this time range.', true);

/* ---------- Bot control ---------- */
const PROCESS = {
  active: ['Running', 'ok'], activating: ['Starting', 'info'], deactivating: ['Stopping', 'warn'], reloading: ['Reloading', 'info'],
  inactive: ['Stopped', 'unknown'], failed: ['Failed', 'error'],
};
function processState() {
  const p = data?.process || {};
  if (!p.loaded) return ['Unit not found', 'unknown'];
  return PROCESS[p.state] || [p.state || 'Unknown', 'unknown'];
}
const busy = () => Boolean(data?.actions?.current);
const can = (action) => (data?.server?.available || []).includes(action);
const label = (action) => data?.server?.actions?.[action]?.label || action;

function controlButton(action, text, icon, extra = '') {
  if (!can(action)) return '';
  const running = data?.actions?.current?.action === action;
  return '<button type="button" class="btn control ' + extra + (running ? ' is-running' : '') + '" data-control="' + action + '"' + (busy() ? ' disabled' : '') + '>' + ico(icon) + '<span>' + esc(running ? text + '…' : text) + '</span></button>';
}
function gitLine() {
  const g = data?.git;
  if (!g) return '<span class="hint">Mika’s folder wasn’t found, so Git details are off. Start the server with --repo /path/to/Mika.</span>';
  if (g.error) return '<span class="hint">' + esc(g.error) + '</span>';
  return '<span class="git-ref">' + ico('branch') + '<strong>' + esc(g.branch || 'detached') + '</strong><code>' + esc(g.commit) + '</code></span><span class="git-subject">' + esc(g.subject) + '</span>'
    + (g.behind ? badge(g.behind + ' behind', 'warn') : g.behind === 0 ? badge('Up to date', 'ok') : '') + (g.dirty ? badge(g.dirty + ' local change' + (g.dirty > 1 ? 's' : ''), 'warn') : '');
}
function controlPanel() {
  const p = data?.process || {}, [text, t] = processState();
  const running = p.state === 'active';
  return '<section class="panel control-panel">'
    + '<div class="control-head"><div class="control-title"><span class="state-dot ' + t + '"></span><div><h2>Mika bot</h2><p>' + esc(data?.unit || 'mika.service') + (data?.bot?.version ? ' · v' + esc(data.bot.version) : '') + '</p></div></div>' + badge(text, t) + '</div>'
    + facts([['Uptime', p.startedAt ? duration(p.startedAt) : '—'], ['Memory', mib(p.memoryBytes)], ['CPU', pct(p.cpu)], ['Restarts', p.restarts ?? '—']])
    + '<div class="git-line">' + gitLine() + '</div>'
    + '<div class="control-groups"><div class="control-group"><small>Process</small><div class="controls">'
    + (running ? controlButton('restart', 'Restart', 'restart', 'primary') : controlButton('start', 'Start', 'play', 'primary'))
    + (running ? controlButton('stop', 'Stop', 'stop') : controlButton('restart', 'Restart', 'restart'))
    + controlButton('kill', 'Force stop', 'bolt', 'danger')
    + '</div></div>' + (can('pull') ? '<div class="control-group"><small>Update</small><div class="controls">'
    + controlButton('fetch', 'Check for updates', 'refresh') + controlButton('pull-restart', 'Pull & restart', 'download')
    + '<a class="btn control" href="#maintenance">' + ico('wrench') + '<span>More</span></a></div></div>' : '') + '</div>'
    + actionOutput(true) + '</section>';
}
function actionOutput(latestOnly) {
  const a = data?.actions;
  const list = [a?.current, ...(a?.history || [])].filter(Boolean);
  if (!list.length) return latestOnly ? '' : empty('No actions run since the dashboard started.');
  const one = (r) => '<div class="action-run"><div class="action-head">' + badge(r.state === 'running' ? 'Running' : r.state === 'ok' ? 'Done' : 'Failed', r.state === 'ok' ? 'ok' : tone(r.state)) + '<strong>' + esc(r.label) + '</strong><small>' + esc(r.state === 'running' ? 'started ' + ago(r.startedAt) : ago(r.finishedAt)) + '</small></div>' + (r.output ? '<pre>' + esc(r.output.trim()) + '</pre>' : '') + '</div>';
  return latestOnly ? one(list[0]) : list.map(one).join('');
}
const noPasswordNote = () => (authState && !authState.enabled
  ? note('No password is set, so anyone on your network can use these controls. <a class="inline" href="#settings">Set one in Settings</a>.', true, 'warn') : '');

/* ---------- Pages ---------- */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
const tempTone = (c) => (!Number.isFinite(c) ? '' : c >= 80 ? 'error' : c >= 70 ? 'warn' : '');
function overview() {
  const events = recent(data.logs), h = data.host || {}, p = data.process || {};
  const errors = events.filter((x) => x.level === 'error').length;
  const known = (data.services || []).filter((x) => x.status !== 'Unknown');
  const good = known.filter((x) => x.status === 'Healthy').length;
  const bad = known.filter((x) => x.status === 'Offline').length;
  const statusTone = !known.length ? '' : bad ? 'error' : good < known.length ? 'warn' : 'ok';
  const statusText = !known.length ? 'No current service states'
    : bad ? bad + ' service' + (bad > 1 ? 's' : '') + ' offline'
      : good < known.length ? (known.length - good) + ' service' + (known.length - good > 1 ? 's need' : ' needs') + ' attention'
        : 'All known services healthy';
  const throttled = (h.throttling || []).filter((x) => x.endsWith('now'));
  const cards = card('Bot uptime', p.startedAt ? duration(p.startedAt) : '—', p.startedAt ? 'Since ' + time(p.startedAt) : 'Not running', 'clock')
    + card('Host CPU', pct(h.cpu), Array.isArray(h.load) ? 'Load ' + h.load.join(' · ') : 'Across all cores', 'chip')
    + card('Temperature', Number.isFinite(h.temperature) ? h.temperature.toFixed(1) + ' °C' : '—', throttled.length ? throttled.join(', ') : Number.isFinite(h.temperature) ? 'CPU' : 'Not available here', 'temp', tempTone(h.temperature))
    + card('Errors', num(errors), 'Logged in the selected range', 'alert', errors ? 'warn' : '');
  return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>' + greeting() + '.</h1>'
    + live('status', '<div class="status-line ' + statusTone + '"><span class="dot"></span>' + esc(statusText) + '</div>') + '</section>'
    + live('nopw', noPasswordNote())
    + live('control', controlPanel())
    + '<div class="section-head"><h2>At a glance</h2>' + rangeCtl() + '</div>' + live('cards', '<div class="cards">' + cards + '</div>')
    + '<div class="grid">' + panel('Log activity', 'Events and errors across the selected range', live('chart', chart(events)))
    + panel('Service health', 'Read from Mika’s logs since it started', live('services', serviceRows(data.services))) + '</div>'
    + panel('Recent events', 'Latest activity from the journal', live('events', logTable(events.slice(0, 6))), '<a class="inline" href="#logs">Open logs</a>');
}

function getLogs() {
  const q = view.logQ.trim().toLowerCase();
  return recent(data.logs).filter((x) => (view.logLevel === 'All levels' || x.level === view.logLevel)
    && (view.logSource === 'All sources' || x.source === view.logSource)
    && (x.message + ' ' + x.source).toLowerCase().includes(q));
}
function logsView() {
  const events = recent(data.logs);
  const incidents = events.filter((x) => ['warn', 'error', 'ok'].includes(x.level));
  const journalNote = data.journal === false ? note('The dashboard can’t read Mika’s journal. Run sudo ./install.sh again, or add the dashboard’s user to the systemd-journal group.') : '';
  return head('Logs & incidents', 'Live from Mika’s systemd journal. Updates every few seconds.', rangeCtl()) + journalNote
    + '<div class="grid equal">' + panel('Incident timeline', 'Warnings, errors, and recoveries', live('incidents', logTable(incidents.slice(0, 10))))
    + panel('Top errors', 'Grouped by message, most frequent first', live('toperrors', errorTable(events))) + '</div>'
    + panel('Event explorer', 'Search the event message or source. Showing up to 100 matches.',
      '<div class="filterbar">' + input('logQ', 'Search event messages', view.logQ)
      + select('logLevel', 'Event level', ['All levels', ['info', 'Info'], ['warn', 'Warning'], ['error', 'Error'], ['ok', 'Recovered']], view.logLevel)
      + select('logSource', 'Event source', ['All sources', ...SERVICES], view.logSource)
      + button('Export CSV', 'log-export') + '</div>' + live('logresults', logTable(getLogs().slice(0, 100))));
}

function gauge(name, value, icon, sub, shown) {
  const valid = Number.isFinite(value), v = valid ? Math.max(0, Math.min(100, value)) : 0;
  const t = v >= 90 ? ' error' : v >= 75 ? ' warn' : '';
  return '<div class="card"><div class="card-top"><span>' + esc(name) + '</span><span class="kpi-ico">' + ico(icon) + '</span></div><div class="big">' + esc(shown ?? (valid ? pct(v) : '—')) + '</div><div class="bar' + t + '" aria-hidden="true"><span style="width:' + v + '%"></span></div><small>' + esc(sub || '') + '</small></div>';
}
function systemView() {
  const h = data.host || {}, p = data.process || {}, b = data.bot || {}, srv = data.server || {};
  const temp = Number.isFinite(h.temperature) ? h.temperature : null;
  const flags = h.throttling;
  const power = flags == null ? '' : flags.length
    ? note('Raspberry Pi reports: ' + flags.join(', ') + '. Under-voltage usually means a weak power supply.', false, 'warn')
    : note('No under-voltage or throttling reported since boot.');
  return head('System', 'The machine Mika runs on, and the bot process itself.')
    + live('gauges', '<div class="cards">'
      + gauge('CPU', h.cpu, 'chip', Array.isArray(h.load) ? 'Load ' + h.load.join(' · ') : '')
      + gauge('Memory', h.memory, 'host', gib(h.memoryUsed) + ' of ' + gib(h.memoryTotal) + (Number.isFinite(h.swap) ? ' · swap ' + pct(h.swap) : ''))
      + gauge('Disk', h.disk, 'database', gib(h.diskUsed) + ' of ' + gib(h.diskTotal))
      + gauge('Temperature', temp == null ? null : Math.min(100, temp / 85 * 100), 'temp', temp == null ? 'No sensor found' : 'Pi throttles at 80–85 °C', temp == null ? '—' : temp.toFixed(1) + ' °C')
      + '</div>')
    + live('power', power)
    + '<div class="grid equal">'
    + panel('Host', 'Reported by this machine', live('hostfacts', '<div class="runtime"><span class="svc-icon">' + ico('host') + '</span><div><h3>' + esc(h.name || 'Unknown host') + '</h3><p class="hint">' + esc(h.model || h.arch || '') + '</p></div></div>'
      + '<dl class="kv">' + [['OS', h.os], ['Kernel', h.kernel], ['CPU cores', h.cores], ['Uptime', Number.isFinite(h.uptimeSeconds) ? span(h.uptimeSeconds * 1000) : '—']].map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v ?? '—') + '</dd>').join('') + '</dl>'))
    + panel('Bot process', 'The whole systemd service, all shards included', live('botfacts', facts([['State', processState()[0]], ['Uptime', p.startedAt ? duration(p.startedAt) : '—'], ['CPU', pct(p.cpu)], ['Memory', mib(p.memoryBytes)]])
      + '<dl class="kv">' + [['Unit', srv.unit], ['Main PID', p.pid], ['Tasks', p.tasks], ['Restarts', p.restarts], ['Version', b.version ? 'v' + b.version : null], ['Node.js', b.node], ['Folder', srv.repo]].map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v ?? '—') + '</dd>').join('') + '</dl>'))
    + '</div>';
}

const COMMIT_COLS = [{ name: 'Commit', kind: 'meta' }, { name: 'Message', kind: 'primary' }, { name: 'Author', kind: 'meta' }, { name: 'When', kind: 'meta' }];
function gitPanel() {
  const g = data.git;
  if (!g) return empty('Mika’s folder wasn’t found. Start the server with --repo /path/to/Mika.');
  if (g.error) return empty(g.error);
  return facts([['Branch', g.branch || 'detached'], ['Tracking', g.upstream || 'none'], ['Behind / ahead', (g.behind ?? '—') + ' / ' + (g.ahead ?? '—')], ['Last checked', g.fetchedAt ? ago(g.fetchedAt) : 'never']])
    + table(COMMIT_COLS, (g.history || []).map((c) => ['<code>' + esc(c.commit) + '</code>', esc(c.subject), esc(c.author), esc(ago(c.time))]), 'No commits found.', true);
}
const TASKS = [
  ['npm-install', 'package', 'Reinstall the bot’s dependencies with npm ci. Use after a pull that changed package.json, or if node_modules is broken.'],
  ['deploy-commands', 'send', 'Register Mika’s slash commands with Discord (npm run deploy:commands). Run after commands are added or changed.'],
  ['db-check', 'database', 'Look for database problems without changing anything (npm run db:check).'],
  ['db-migrate', 'database', 'Apply database migrations and build indexes (npm run db:migrate). Check first.'],
];
function npmPanel() {
  const srv = data.server || {};
  if (!srv.repo) return empty('Mika’s folder wasn’t found, so maintenance tasks are off.');
  if (!srv.npm) return empty('npm wasn’t found on this machine. Start the server with --npm /path/to/npm.');
  const rows = TASKS.filter(([a]) => can(a));
  if (!rows.length) return empty('Mika’s package.json has none of the scripts these tasks use.');
  return '<div class="tasks">' + rows.map(([a, icon, text]) => '<div class="task"><span class="svc-icon">' + ico(icon) + '</span><div><strong>' + esc(label(a)) + '</strong><p class="hint">' + esc(text) + '</p></div>' + controlButton(a, 'Run', 'play', a === 'db-migrate' ? 'danger' : '') + '</div>').join('') + '</div>';
}
function maintenanceView() {
  return head('Maintenance', 'Update Mika’s code and run its own maintenance scripts. One task runs at a time.')
    + live('nopw', noPasswordNote())
    + panel('Code', 'The Mika checkout the bot runs from', live('git', '<div class="git-line">' + gitLine() + '</div>' + gitPanel()),
      live('gitbtns', '<div class="controls">' + controlButton('fetch', 'Check for updates', 'refresh') + controlButton('pull', 'Git pull', 'download') + controlButton('pull-restart', 'Pull & restart', 'restart', 'primary') + '</div>'))
    + panel('Tasks', 'From Mika’s package.json. They run in Mika’s folder with its own .env.', live('npm', npmPanel()))
    + panel('Output', 'Actions run since the dashboard started', live('history', actionOutput(false)));
}

function settingsView() {
  const t = document.documentElement.dataset.theme || 'system';
  const seg = (k, text) => '<button type="button" data-act="theme-' + k + '" aria-pressed="' + (t === k) + '">' + text + '</button>';
  const srv = data?.server, a = authState || {};
  const login = !a.enabled
    ? panel('Password', 'Off. Anyone who can reach this page can use the controls.',
      '<form id="pw-form" class="token-form">' + field('username', 'Username', 'text', 'username', 'admin') + field('password', 'New password', 'password', 'new-password') + field('confirm-pw', 'Confirm password', 'password', 'new-password')
      + '<div class="controls"><button class="btn primary" type="submit">' + ico('lock') + ' Turn on password</button></div></form>')
    : panel('Password', 'On. Signed in as ' + (a.username || 'you') + '.',
      '<div class="controls" style="margin-bottom:18px">' + button('Sign out', 'logout') + '</div>'
      + '<details><summary>Change username or password</summary><form id="pw-form" class="token-form">' + field('current', 'Current password', 'password', 'current-password') + field('username', 'Username', 'text', 'username', a.username || '') + field('password', 'New password', 'password', 'new-password') + field('confirm-pw', 'Confirm password', 'password', 'new-password')
      + '<div class="controls"><button class="btn primary" type="submit">Save</button></div></form></details>'
      + '<details><summary>Turn off password</summary><form id="pw-remove" class="token-form">' + field('remove-current', 'Current password', 'password', 'current-password')
      + '<div class="controls"><button class="btn danger" type="submit">Turn off password</button></div></form></details>');
  return head('Settings', 'Sign-in, appearance, and what this dashboard is connected to.')
    + '<div class="settings">' + login
    + panel('Appearance', 'Saved on this browser only.', '<div class="segmented" role="group" aria-label="Color theme">' + seg('system', 'System') + seg('light', 'Light') + seg('dark', 'Dark') + '</div>')
    + panel('Connected to', 'Found from Mika’s systemd service.', live('server', srv
      ? '<dl class="kv">' + [['Unit', srv.unit], ['Folder', srv.repo || 'Not found'], ['npm', srv.npm ? 'Found' : 'Not found'], ['This page', location.host]].map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>'
      : empty('Not connected.')))
    + panel('Forgot the password?', 'Reset it from the Pi.', '<p>On the Pi, in the dashboard folder, run:</p><pre>python3 tools/server.py --reset-password</pre><p class="hint">Then reload this page and set a new one.</p>')
    + '</div>';
}

function signInView() {
  return '<section class="auth-card"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>Sign in</h1><p>This dashboard is password protected.</p>'
    + '<form id="login-form" class="token-form">' + field('username', 'Username', 'text', 'username') + field('password', 'Password', 'password', 'current-password')
    + '<label class="check"><input type="checkbox" id="remember" checked> Keep me signed in on this device</label>'
    + '<div class="controls"><button class="btn primary" type="submit">Sign in</button></div></form></section>';
}
function setupView() {
  return '<section class="auth-card"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>Welcome.</h1>'
    + '<p>Anyone on your network can open this dashboard. Set a username and password so only you can restart Mika or run updates. You can change this any time in Settings.</p>'
    + '<form id="pw-form" class="token-form">' + field('username', 'Username', 'text', 'username', 'admin') + field('password', 'Password (8+ characters)', 'password', 'new-password') + field('confirm-pw', 'Confirm password', 'password', 'new-password')
    + '<div class="controls"><button class="btn primary" type="submit">' + ico('lock') + ' Set password</button>' + button('Skip for now', 'skip-setup') + '</div></form></section>';
}
function offlineView() {
  if (conn === 'locked') return signInView();
  if (conn === 'connecting') return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>Connecting…</h1></section>';
  return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>Can’t reach the dashboard server.</h1><p>It runs on the Pi as the mika-dashboard service.</p></section>'
    + panel('Check the server', esc(connError || 'No response from /api/status.'), '<pre>sudo systemctl status mika-dashboard</pre><div class="controls">' + button('Try again', 'retry', 'primary') + '</div>');
}

const pages = { overview, logs: logsView, system: systemView, maintenance: maintenanceView, settings: settingsView };
function chrome() {
  current = location.hash.slice(1);
  if (!Object.hasOwn(titles, current)) current = 'overview';
  $('#crumb').textContent = titles[current];
  document.title = (current === 'overview' ? '' : titles[current] + ' · ') + 'Mika Control Room';
  $$('nav a').forEach((a) => { if (a.dataset.page === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const m = $('#mode'), [text, t] = data ? processState() : ['', 'unknown'];
  m.textContent = conn === 'ok' ? text : { connecting: 'Connecting', locked: 'Signed out', offline: 'Server offline' }[conn];
  m.title = m.textContent;
  m.className = 'mode ' + (conn === 'ok' ? t : conn === 'offline' ? 'error' : 'unknown') + (conn === 'ok' ? ' live' : '');
  $('#side-status').textContent = conn === 'ok' ? text + (data.git?.branch ? ' · ' + data.git.branch : '') : m.textContent;
  $('#source-footer').textContent = conn === 'ok' ? (data.source + ' · Updated ' + new Date(data.capturedAt).toLocaleTimeString()) : 'Not connected';
}
const needsSetup = () => conn === 'ok' && authState && !authState.setupDone;
function pageHtml() {
  detailMap.clear();
  if (needsSetup()) return setupView();
  return conn === 'ok' && data ? pages[current]() : offlineView();
}
function render() {
  chrome();
  $('#main').innerHTML = pageHtml();
}
// Swap only regions whose content changed, so inputs, focus, and scroll stay put.
function refreshLive() {
  chrome();
  const main = $('#main');
  const wantLive = conn === 'ok' && data && !needsSetup();
  if (!wantLive || !main.querySelector('[data-live]')) {
    // Never wipe a half-typed sign-in or setup form on a background poll.
    if (!main.querySelector('form') || !main.contains(document.activeElement)) render();
    return;
  }
  const tpl = document.createElement('template');
  tpl.innerHTML = pageHtml();
  const next = new Map(Array.from(tpl.content.querySelectorAll('[data-live]')).map((el) => [el.dataset.live, el]));
  const now = main.querySelectorAll('[data-live]');
  if (now.length !== next.size) { render(); return; }
  for (const el of now) {
    const n = next.get(el.dataset.live);
    if (!n) { render(); return; }
    if (n.innerHTML !== el.innerHTML) el.innerHTML = n.innerHTML;
  }
}

/* ---------- Server ---------- */
async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body: json };
}
async function poll(first = false) {
  clearTimeout(pollTimer);
  const was = conn;
  try {
    const res = await fetch('api/status', { cache: 'no-store' });
    if (res.status === 401) { const b = await res.json().catch(() => ({})); authState = b.auth || { enabled: true }; conn = 'locked'; data = null; }
    else if (!res.ok) throw new Error('Server answered ' + res.status + '.');
    else { data = await res.json(); authState = data.auth; conn = 'ok'; connError = ''; }
  } catch (err) {
    conn = 'offline';
    connError = err instanceof TypeError ? 'No response from the server.' : err.message;
  }
  const finishedAction = lastAction && data?.actions && !data.actions.current && data.actions.history?.[0]?.id === lastAction;
  if (finishedAction) {
    const r = data.actions.history[0];
    alertUser(r.label + (r.state === 'ok' ? ' finished.' : ' failed. See the output.'));
    lastAction = null;
  }
  if (first || was !== conn) render(); else refreshLive();
  if (document.visibilityState !== 'hidden') pollTimer = setTimeout(poll, busy() ? BUSY_POLL_MS : POLL_MS);
}
let lastAction = null;
const CONFIRM = {
  stop: ['Stop Mika?', 'The bot goes offline in every server until you start it again.', 'Stop'],
  restart: ['Restart Mika?', 'The bot disconnects for a few seconds and comes back.', 'Restart'],
  kill: ['Force stop Mika?', 'Kills every bot process immediately, without a clean shutdown. Use this only when Stop hangs.', 'Force stop'],
  pull: ['Pull the latest code?', 'Runs git pull --ff-only in the Mika folder, and npm ci if dependencies changed. The running bot keeps the old code until it restarts.', 'Pull'],
  'pull-restart': ['Pull and restart?', 'Pulls the latest code, installs changed dependencies, then restarts Mika.', 'Pull & restart'],
  'npm-install': ['Reinstall dependencies?', 'Runs npm ci, which deletes and rebuilds node_modules. Restart Mika afterwards to use them.', 'Install'],
  'deploy-commands': ['Deploy slash commands?', 'Registers Mika’s current slash commands with Discord.', 'Deploy'],
  'db-migrate': ['Migrate the database?', 'Changes Mika’s MongoDB data and indexes. Run Check database first and back up if you’re unsure.', 'Migrate'],
};
function confirmAction(action) {
  const c = CONFIRM[action];
  if (!c) return Promise.resolve(true);
  const dlg = $('#confirm');
  $('#confirm-title').textContent = c[0];
  $('#confirm-body').textContent = c[1];
  $('#confirm-ok').textContent = c[2];
  $('#confirm-ok').classList.toggle('danger', ['kill', 'stop', 'db-migrate'].includes(action));
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true }));
}
async function runAction(action) {
  if (!(await confirmAction(action))) return;
  try {
    const r = await post('api/action', { action });
    if (!r.ok) { alertUser(r.body.error || 'The server refused that action.'); if (r.status === 401) poll(true); return; }
    lastAction = r.body.action.id;
    alertUser(r.body.action.label + ' started.');
  } catch { alertUser('Couldn’t reach the server.'); }
  poll();
}

/* ---------- Theme, toast, nav ---------- */
function alertUser(s) {
  const t = $('#toast');
  t.textContent = s;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 4500);
}
const systemDark = () => window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
function effectiveTheme() { return document.documentElement.dataset.theme || (systemDark() ? 'dark' : 'light'); }
function theme(t) {
  if (t !== 'light' && t !== 'dark') { delete document.documentElement.dataset.theme; store.set('mika-theme', 'system'); }
  else { document.documentElement.dataset.theme = t; store.set('mika-theme', t); }
  $('#theme').innerHTML = ico(effectiveTheme() === 'light' ? 'moon' : 'sun');
}
function setNav(open) {
  $('#sidebar').classList.toggle('open', open);
  $('#menu').setAttribute('aria-expanded', String(open));
  const scrim = $('#scrim');
  if (open) { scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add('on')); $('#sidebar nav a[aria-current]')?.focus(); }
  else { scrim.classList.remove('on'); setTimeout(() => { if (!$('#sidebar').classList.contains('open')) scrim.hidden = true; }, 250); }
}
function download(name, body, type) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([body], { type }));
  a.href = u; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function csvCell(s) { s = String(s ?? ''); if (/^\s*[=+@-]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; }
function modal(text, value) {
  $('#dialog-body').innerHTML = '<h2 id="detail-title">' + esc(text) + '</h2><pre>' + esc(JSON.stringify(value, null, 2)) + '</pre>';
  $('#detail').showModal();
}

/* ---------- Events ---------- */
$('#main').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.detail != null) { const d = detailMap.get(b.dataset.detail); if (d) modal(d.text, d.value); return; }
  if (b.dataset.control) { runAction(b.dataset.control); return; }
  switch (b.dataset.act) {
    case 'log-export':
      download('mika-events.csv', 'time,source,level,message\n' + getLogs().map((x) => [x.time, x.source, x.level, x.message].map(csvCell).join(',')).join('\n'), 'text/csv');
      alertUser('Filtered events exported.');
      break;
    case 'theme-system': case 'theme-light': case 'theme-dark':
      theme(b.dataset.act.slice(6)); render(); break;
    case 'logout': await post('api/logout'); alertUser('Signed out.'); poll(true); break;
    case 'skip-setup': await post('api/setup/skip'); alertUser('No password for now. You can set one in Settings.'); poll(true); break;
    case 'retry': conn = 'connecting'; render(); poll(true); break;
    default: break;
  }
});
$('#main').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = (id) => f.querySelector('#' + id)?.value ?? '';
  const submit = f.querySelector('[type=submit]');
  let r;
  if (submit) submit.disabled = true;
  try {
    if (f.id === 'login-form') {
      r = await post('api/login', { username: v('username'), password: v('password'), remember: f.querySelector('#remember').checked });
      if (r.ok) { alertUser('Signed in.'); poll(true); return; }
    } else if (f.id === 'pw-form') {
      if (v('password') !== v('confirm-pw')) { alertUser('The passwords don’t match.'); return; }
      r = await post('api/password', { current: v('current'), username: v('username'), password: v('password') });
      if (r.ok) { alertUser('Password saved. You’re signed in on this device.'); poll(true); return; }
    } else if (f.id === 'pw-remove') {
      r = await post('api/password/remove', { current: v('remove-current') });
      if (r.ok) { alertUser('Password turned off.'); poll(true); return; }
    } else return;
    alertUser(r.body.error || 'That didn’t work.');
  } catch { alertUser('Couldn’t reach the server.'); } finally { if (submit) submit.disabled = false; }
});
$('#main').addEventListener('input', (e) => {
  const { id, value } = e.target;
  if (id === 'logQ') { view.logQ = value; refreshLive(); }
});
$('#main').addEventListener('change', (e) => {
  const { id, value } = e.target;
  if (id === 'range') { range = Number(value); refreshLive(); return; }
  if (['logLevel', 'logSource'].includes(id)) { view[id] = value; refreshLive(); }
});
$('#theme').addEventListener('click', () => { theme(effectiveTheme() === 'light' ? 'dark' : 'light'); if (current === 'settings') render(); });
$('#refresh').innerHTML = ico('refresh');
$('#refresh').addEventListener('click', () => { poll(); alertUser('Refreshed.'); });
$('#menu').innerHTML = ico('menu');
$('#close-nav').innerHTML = ico('close');
$('#menu').addEventListener('click', () => setNav(true));
$('#close-nav').addEventListener('click', () => { setNav(false); $('#menu').focus(); });
$('#scrim').addEventListener('click', () => setNav(false));
$$('nav a').forEach((a) => a.addEventListener('click', () => setNav(false)));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#sidebar').classList.contains('open')) { setNav(false); $('#menu').focus(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(); });
$$('i[data-icon]').forEach((el) => { el.innerHTML = ico(el.dataset.icon); });
addEventListener('scroll', () => $('.top').classList.toggle('scrolled', scrollY > 4), { passive: true });
addEventListener('hashchange', () => { render(); $('#main').focus({ preventScroll: true }); window.scrollTo(0, 0); });
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (!document.documentElement.dataset.theme) theme('system'); });

theme(store.get('mika-theme', 'system'));
render();
poll(true);
