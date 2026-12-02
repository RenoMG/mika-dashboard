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
  play: '<path d="M7 5v14l11-7z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10m12-8c0 4-6 4-11 8"/>',
  download: '<path d="M12 4v11m-4-4 4 4 4-4M5 19h14"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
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
function duration(fromIso) {
  const ms = Date.now() - Date.parse(fromIso);
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
}
const mib = (b) => (Number.isFinite(b) ? (b / 1048576).toFixed(1) + ' MiB' : '—');

const SERVICE_ICONS = { 'Mika process': 'host', 'Discord Gateway': 'connections', 'MongoDB Main': 'database', 'MongoDB Cache': 'database', AniList: 'connections', Kitsu: 'connections' };
const SERVICE_DETAIL = { 'Mika process': 'systemd unit', 'Discord Gateway': 'Discord', 'MongoDB Main': 'Primary data', 'MongoDB Cache': 'Anime cache', AniList: 'Anime provider', Kitsu: 'Anime provider' };
const titles = { overview: 'Overview', commands: 'Commands', logs: 'Logs & incidents', system: 'System & Git', settings: 'Settings' };
const POLL_MS = 5000, BUSY_POLL_MS = 1500;

/* ---------- State ---------- */
const store = {
  get(k, d) { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k) ?? d; } catch { return d; } },
  setPref(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  setToken(v, remember) {
    try {
      sessionStorage.removeItem('mika-token'); localStorage.removeItem('mika-token');
      if (v) (remember ? localStorage : sessionStorage).setItem('mika-token', v);
    } catch { /* storage unavailable */ }
  },
};
let token = store.get('mika-token', '');
let data = null;           // latest /api/status
let conn = 'connecting';   // connecting | ok | locked | offline
let connError = '';
let range = 24;
let current = 'overview';
let toastTimer, pollTimer;
let view = { logQ: '', logLevel: 'All levels', logSource: 'All sources', commandQ: '', commandStatus: 'All outcomes' };
const detailMap = new Map();

/* ---------- Building blocks ---------- */
const button = (text, action, extra = '', attrs = '') => '<button type="button" class="btn ' + extra + '" data-act="' + esc(action) + '"' + attrs + '>' + esc(text) + '</button>';
function detail(text, value) {
  const k = String(detailMap.size);
  detailMap.set(k, { text, value });
  return '<button type="button" class="inline" data-detail="' + k + '">' + esc(text) + '</button>';
}
const badge = (text, t) => '<span class="chip ' + t + '">' + esc(text) + '</span>';
const tone = (s) => ({ Healthy: 'ok', Degraded: 'warn', Offline: 'error', ok: 'ok', warn: 'warn', error: 'error', info: 'info', Success: 'ok', Error: 'error', running: 'info', failed: 'error' }[s] || 'unknown');
const levelName = (s) => ({ ok: 'Recovered', warn: 'Warning', error: 'Error', info: 'Info' }[s] || s);
const live = (id, html) => '<div data-live="' + id + '">' + html + '</div>';
const panel = (title, sub, body, actions = '') => '<section class="panel"><div class="panel-head"><div><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' + actions + '</div>' + body + '</section>';
const head = (t, s, actions = '') => '<div class="page-head"><div><h1>' + esc(t) + '</h1><p>' + esc(s) + '</p></div>' + actions + '</div>';
const note = (s, html = false) => '<p class="note">' + ico('info') + '<span>' + (html ? s : esc(s)) + '</span></p>';
const empty = (s) => '<p class="empty">' + esc(s) + '</p>';
const has = (k) => Array.isArray(data?.[k]) && data[k].length > 0;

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
const input = (id, label, value, type = 'search') => '<input id="' + id + '" type="' + type + '" placeholder="' + esc(label) + '" aria-label="' + esc(label) + '" value="' + esc(value) + '" autocomplete="off">';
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
function stats(arr) {
  const ok = arr.filter((x) => x.outcome === 'Success').length;
  const times = arr.map((x) => x.ms).filter(Number.isFinite).sort((a, b) => a - b);
  return {
    count: arr.length,
    rate: arr.length ? ((ok / arr.length) * 100).toFixed(1) + '%' : '—',
    p95: times.length ? num(times[Math.max(0, Math.ceil(times.length * 0.95) - 1)]) + ' ms' : '—',
  };
}
function serviceRows(list) {
  return (list || []).map((s) => '<div class="service"><span class="svc-icon">' + ico(SERVICE_ICONS[s.name] || 'connections') + '</span><div>' + detail(s.name, s) + '<small>' + esc(s.detail || SERVICE_DETAIL[s.name] || '') + (Number.isFinite(s.latency) ? ' · ' + num(s.latency) + ' ms' : '') + '</small></div>' + badge(s.status, tone(s.status)) + '</div>').join('') || empty('No service states yet.');
}
const card = (t, v, sub, icon) => '<div class="card"><div class="card-top"><span>' + esc(t) + '</span><span class="kpi-ico">' + ico(icon) + '</span></div><div class="big">' + esc(v) + '</div><small>' + esc(sub) + '</small></div>';

function chart(arr) {
  if (!arr.length) return empty('No commands recorded in this time range.');
  const buckets = range === 168 ? 14 : 12;
  const start = stamp() - range * 3600000, step = (range * 3600000) / buckets;
  const marks = Array.from({ length: buckets }, () => [0, 0]);
  for (const x of arr) {
    const i = Math.min(buckets - 1, Math.floor((Date.parse(x.time) - start) / step));
    if (i >= 0) { marks[i][0]++; if (x.outcome === 'Error') marks[i][1]++; }
  }
  const max = Math.max(4, Math.ceil(Math.max(...marks.map((m) => m[0])) / 4) * 4);
  const lx = (i) => 44 + (i * 556) / (buckets - 1);
  const ly = (v) => 141 - (v / max) * 124;
  const points = (n) => marks.map((m, i) => lx(i).toFixed(1) + ',' + ly(m[n]).toFixed(1)).join(' ');
  const guides = [0, 1, 2, 3, 4].map((i) => '<line class="guide" x1="44" x2="600" y1="' + ly((max * i) / 4) + '" y2="' + ly((max * i) / 4) + '"/><text text-anchor="end" x="36" y="' + (ly((max * i) / 4) + 4) + '">' + num((max * i) / 4) + '</text>').join('');
  const xLabels = [0, 1, 2, 3].map((i) => '<text text-anchor="' + (i === 0 ? 'start' : i === 3 ? 'end' : 'middle') + '" x="' + (44 + (i * 556) / 3) + '" y="162">' + (i === 3 ? 'Now' : Math.round(range * (1 - i / 3)) + 'h ago') + '</text>').join('');
  const hits = marks.map((m, i) => '<circle tabindex="0" class="hit" cx="' + lx(i) + '" cy="' + ly(m[0]) + '" r="4.5"><title>' + esc(time(new Date(start + i * step).toISOString())) + ': ' + m[0] + ' commands, ' + m[1] + ' errors</title></circle>').join('');
  return '<svg class="chart" viewBox="0 0 610 168" role="img" aria-label="Command volume and error count over ' + range + ' hours">'
    + '<defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>'
    + guides + '<polygon class="fill" points="44,141 ' + points(0) + ' 600,141"/><polyline class="plot" points="' + points(0) + '"/><polyline class="plot second" points="' + points(1) + '"/>' + hits + xLabels
    + '</svg><div class="legend"><span>Commands</span><span>Errors</span></div>';
}

const LOG_COLS = [{ name: 'Time', kind: 'meta' }, { name: 'Source', kind: 'meta' }, { name: 'Event', kind: 'primary' }, { name: 'Level', kind: '' }];
const logRows = (logs) => logs.map((x) => [esc(time(x.time)), esc(x.source), detail(x.message, x), badge(levelName(x.level), tone(x.level))]);
const logTable = (logs) => table(LOG_COLS, logRows(logs), 'No events match this time range or filter.', true);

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
const controlsOn = () => Boolean(data?.server?.controls);
const busy = () => Boolean(data?.actions?.current);

function controlButton(action, label, icon, extra = '') {
  const off = !controlsOn() || busy() || (['fetch', 'pull', 'pull-restart'].includes(action) && !data?.server?.repo);
  const running = data?.actions?.current?.action === action;
  return '<button type="button" class="btn control ' + extra + (running ? ' is-running' : '') + '" data-control="' + action + '"' + (off ? ' disabled' : '') + '>' + ico(icon) + '<span>' + esc(running ? label + '…' : label) + '</span></button>';
}
function controlPanel() {
  const p = data?.process || {}, g = data?.git, [label, t] = processState();
  const running = p.state === 'active';
  const facts = [
    ['PID', p.pid ?? '—'],
    ['Uptime', p.startedAt ? duration(p.startedAt) : '—'],
    ['Memory', mib(p.memoryBytes)],
    ['Restarts', p.restarts ?? '—'],
  ].map(([k, v]) => '<div class="fact"><small>' + k + '</small><strong>' + esc(v) + '</strong></div>').join('');
  const gitLine = !g ? '<span class="hint">Start the server with --repo to show Git details.</span>'
    : g.error ? '<span class="hint">' + esc(g.error) + '</span>'
      : '<span class="git-ref">' + ico('branch') + '<strong>' + esc(g.branch || 'detached') + '</strong><code>' + esc(g.commit) + '</code></span><span class="git-subject">' + esc(g.subject) + '</span>'
        + (g.behind ? badge(g.behind + ' behind', 'warn') : g.behind === 0 ? badge('Up to date', 'ok') : '') + (g.dirty ? badge(g.dirty + ' local change' + (g.dirty > 1 ? 's' : ''), 'warn') : '');
  const lock = !controlsOn() ? note(conn === 'ok' && !data?.server?.controls ? 'Controls are off. Set MIKA_DASHBOARD_TOKEN on the server and enter it in Settings.' : 'Enter your access token in Settings to use controls.') : '';
  return '<section class="panel control-panel">'
    + '<div class="control-head"><div class="control-title"><span class="state-dot ' + t + '"></span><div><h2>Mika bot</h2><p>' + esc(data?.unit || 'mika.service') + '</p></div></div>' + badge(label, t) + '</div>'
    + '<div class="facts">' + facts + '</div>'
    + '<div class="git-line">' + gitLine + '</div>'
    + '<div class="control-groups"><div class="control-group"><small>Process</small><div class="controls">'
    + (running ? controlButton('restart', 'Restart', 'restart', 'primary') : controlButton('start', 'Start', 'play', 'primary'))
    + (running ? controlButton('stop', 'Stop', 'stop') : controlButton('restart', 'Restart', 'restart'))
    + controlButton('kill', 'Force stop', 'bolt', 'danger')
    + '</div></div><div class="control-group"><small>Code</small><div class="controls">'
    + controlButton('fetch', 'Check for updates', 'refresh') + controlButton('pull', 'Git pull', 'download') + controlButton('pull-restart', 'Pull & restart', 'restart')
    + '</div></div></div>' + lock + actionOutput(true) + '</section>';
}
function actionOutput(latestOnly) {
  const a = data?.actions;
  const list = [a?.current, ...(a?.history || [])].filter(Boolean);
  if (!list.length) return latestOnly ? '' : empty('No actions run since the server started.');
  const one = (r) => '<div class="action-run"><div class="action-head">' + badge(r.state === 'running' ? 'Running' : r.state === 'ok' ? 'Done' : 'Failed', r.state === 'ok' ? 'ok' : tone(r.state)) + '<strong>' + esc(r.label) + '</strong><small>' + esc(r.state === 'running' ? 'started ' + ago(r.startedAt) : ago(r.finishedAt)) + '</small></div>' + (r.output ? '<pre>' + esc(r.output.trim()) + '</pre>' : '') + '</div>';
  return latestOnly ? one(list[0]) : list.map(one).join('');
}

/* ---------- Pages ---------- */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
function telemetryNote() {
  if (!data?.telemetry?.configured || data.telemetry.fresh || data.process?.state !== 'active') return '';
  return note('No fresh telemetry from the bot. Set <code>MIKA_TELEMETRY_FILE=telemetry.json</code> in Mika’s <code>.env</code> and restart it to see commands and live connection states.', true);
}
function overview() {
  const rows = recent(data.commands), k = stats(rows), events = recent(data.logs);
  const known = (data.services || []).filter((x) => x.status !== 'Unknown');
  const good = known.filter((x) => x.status === 'Healthy').length;
  const bad = known.filter((x) => x.status === 'Offline').length;
  const statusTone = !known.length ? '' : bad ? 'error' : good < known.length ? 'warn' : 'ok';
  const statusText = !known.length ? 'No current service states'
    : bad ? bad + ' service' + (bad > 1 ? 's' : '') + ' offline'
      : good < known.length ? (known.length - good) + ' service' + (known.length - good > 1 ? 's need' : ' needs') + ' attention'
        : 'All known services healthy';
  const cards = card('Commands', has('commands') ? num(k.count) : '—', 'In the selected range', 'commands')
    + card('Success rate', k.rate, 'Of recorded commands', 'check')
    + card('P95 duration', k.p95, '95% finished within', 'clock')
    + card('Healthy services', known.length ? good + ' / ' + known.length : '—', 'Latest known states', 'pulse');
  return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>' + greeting() + '.</h1>'
    + live('status', '<div class="status-line ' + statusTone + '"><span class="dot"></span>' + esc(statusText) + '</div>') + '</section>'
    + live('control', controlPanel())
    + live('tnote', telemetryNote())
    + '<div class="section-head"><h2>At a glance</h2>' + rangeCtl() + '</div>' + live('cards', '<div class="cards">' + cards + '</div>')
    + '<div class="grid">' + panel('Command activity', 'Volume and errors across the selected range', live('chart', chart(rows)))
    + panel('Service health', 'From the bot and its logs', live('services', serviceRows(data.services))) + '</div>'
    + panel('Recent events', 'Latest activity from the journal', live('events', logTable(events.slice(0, 6))), '<a class="inline" href="#logs">Open logs</a>');
}

const COMMAND_COLS = [{ name: 'Command', kind: 'primary' }, { name: 'Runs', kind: 'num' }, { name: 'Success', kind: 'num' }, { name: 'P95', kind: 'num' }];
function topCommands(r) {
  const agg = new Map();
  for (const c of r) { const a = agg.get(c.name) || []; a.push(c); agg.set(c.name, a); }
  return [...agg].sort((a, b) => b[1].length - a[1].length).map(([name, list]) => {
    const s = stats(list);
    return [detail(name, { name, ...s }), num(s.count), esc(s.rate), esc(s.p95)];
  });
}
function commandView() {
  const r = recent(data.commands);
  const setup = !data.telemetry?.configured || (!has('commands') && !data.telemetry?.fresh)
    ? note('Command stats come from the bot’s telemetry file. Add <code>MIKA_TELEMETRY_FILE=telemetry.json</code> to Mika’s <code>.env</code>, restart Mika, and start the server with <code>--repo</code>.', true) : '';
  return head('Commands', 'Usage, success rates, and recent invocations, recorded by the bot.', rangeCtl()) + setup
    + '<div class="grid equal">' + panel('Volume', 'Commands and errors over time', live('cchart', chart(r))) + panel('Top commands', 'Ranked by volume', live('top', table(COMMAND_COLS, topCommands(r), 'No commands recorded in this time range.'))) + '</div>'
    + panel('Recent invocations', 'Search command names or filter by outcome. Showing up to 40 matches.',
      '<div class="filterbar">' + input('commandQ', 'Search command names', view.commandQ) + select('commandStatus', 'Command outcome', ['All outcomes', 'Success', 'Error'], view.commandStatus) + '</div>' + live('cmdresults', commandResults()));
}
const INVOCATION_COLS = [{ name: 'Time', kind: 'meta' }, { name: 'Command', kind: 'primary' }, { name: 'Outcome', kind: '' }, { name: 'Duration', kind: 'meta' }];
function commandResults() {
  const q = view.commandQ.trim().toLowerCase();
  const rows = recent(data.commands)
    .filter((x) => x.name.toLowerCase().includes(q) && (view.commandStatus === 'All outcomes' || x.outcome === view.commandStatus))
    .slice(0, 40)
    .map((x) => [esc(time(x.time)), detail(x.name, x), badge(x.outcome, tone(x.outcome)), Number.isFinite(x.ms) ? num(x.ms) + ' ms' : '—']);
  return table(INVOCATION_COLS, rows, 'No invocations match these filters.');
}

function getLogs() {
  const q = view.logQ.trim().toLowerCase();
  return recent(data.logs).filter((x) => (view.logLevel === 'All levels' || x.level === view.logLevel)
    && (view.logSource === 'All sources' || x.source === view.logSource)
    && (x.message + ' ' + x.source).toLowerCase().includes(q));
}
function logsView() {
  const incidents = recent(data.logs).filter((x) => ['warn', 'error', 'ok'].includes(x.level));
  const journalNote = data.journal === false ? note('The server can’t read Mika’s journal. Add its user to the systemd-journal group, or run it as the bot’s user.') : '';
  return head('Logs & incidents', 'Live from Mika’s systemd journal. Updates every few seconds.', rangeCtl()) + journalNote
    + panel('Incident timeline', 'Warnings, errors, and recoveries in this time range', live('incidents', logTable(incidents.slice(0, 12))))
    + panel('Event explorer', 'Search the event message or source. Showing up to 100 matches.',
      '<div class="filterbar">' + input('logQ', 'Search event messages', view.logQ)
      + select('logLevel', 'Event level', ['All levels', ['info', 'Info'], ['warn', 'Warning'], ['error', 'Error'], ['ok', 'Recovered']], view.logLevel)
      + select('logSource', 'Event source', ['All sources', 'Mika process', 'Discord Gateway', 'MongoDB Main', 'MongoDB Cache', 'AniList', 'Kitsu'], view.logSource)
      + button('Export CSV', 'log-export') + '</div>' + live('logresults', logTable(getLogs().slice(0, 100))));
}

function gauge(label, value, icon) {
  const valid = Number.isFinite(value), v = valid ? Math.max(0, Math.min(100, value)) : 0;
  const t = v >= 90 ? ' error' : v >= 75 ? ' warn' : '';
  return '<div class="card"><div class="card-top"><span>' + esc(label) + '</span><span class="kpi-ico">' + ico(icon) + '</span></div><div class="big">' + (valid ? num(Math.round(v * 10) / 10) + '%' : '—') + '</div><div class="bar' + t + '" aria-hidden="true"><span style="width:' + v + '%"></span></div></div>';
}
const COMMIT_COLS = [{ name: 'Commit', kind: 'meta' }, { name: 'Message', kind: 'primary' }, { name: 'Author', kind: 'meta' }, { name: 'When', kind: 'meta' }];
function gitPanel() {
  const g = data.git;
  if (!g) return empty('Start the server with --repo /path/to/Mika to show Git details and enable pulls.');
  if (g.error) return empty(g.error);
  const facts = [
    ['Branch', g.branch || 'detached'], ['Tracking', g.upstream || 'none'],
    ['Behind / ahead', (g.behind ?? '—') + ' / ' + (g.ahead ?? '—')], ['Last checked', g.fetchedAt ? ago(g.fetchedAt) : 'never'],
  ].map(([k, v]) => '<div class="fact"><small>' + k + '</small><strong>' + esc(v) + '</strong></div>').join('');
  return '<div class="facts">' + facts + '</div>' + table(COMMIT_COLS, (g.history || []).map((c) => ['<code>' + esc(c.commit) + '</code>', esc(c.subject), esc(c.author), esc(ago(c.time))]), 'No commits found.', true);
}
function systemView() {
  const h = data.host || {}, p = data.process || {};
  return head('System & Git', 'The Pi, the bot process, and the code it runs.')
    + live('gauges', '<div class="cards">' + gauge('CPU', h.cpu, 'chip') + gauge('Memory', h.memory, 'host') + gauge('Disk', h.disk, 'database') + card('Bot memory', mib(p.memoryBytes), 'All shard processes', 'pulse') + '</div>')
    + panel('Host', 'Reported by the server', live('runtime', h.name
      ? '<div class="runtime"><span class="svc-icon">' + ico('host') + '</span><div><h3>' + esc(h.name) + '</h3><p class="hint">' + esc([h.platform, 'Uptime ' + (h.uptime || 'unknown')].filter(Boolean).join(' · ')) + '</p></div></div>'
      : empty('No host details yet.')))
    + panel('Repository', 'The Mika checkout the bot runs from', live('git', gitPanel()), controlsOn() && data.server?.repo ? controlButton('fetch', 'Check for updates', 'refresh') : '')
    + panel('Action history', 'Controls run since the server started', live('history', actionOutput(false)));
}

function settingsView() {
  const t = document.documentElement.dataset.theme || 'system';
  const seg = (k, label) => '<button type="button" data-act="theme-' + k + '" aria-pressed="' + (t === k) + '">' + label + '</button>';
  const srv = data?.server;
  const remembered = (() => { try { return Boolean(localStorage.getItem('mika-token')); } catch { return false; } })();
  return head('Settings', 'Access and appearance for this browser.')
    + '<div class="settings">'
    + panel('Access token', 'Needed for controls, and for everything when the server has a token set.',
      '<form id="token-form" class="token-form">' + input('token', token ? 'Token saved · enter a new one to replace it' : 'Paste MIKA_DASHBOARD_TOKEN', '', 'password')
      + '<label class="check"><input type="checkbox" id="remember"' + (remembered ? ' checked' : '') + '> Remember on this device</label>'
      + '<div class="controls"><button class="btn primary" type="submit">Save token</button>' + (token ? button('Forget token', 'forget') : '') + '</div></form>')
    + panel('Appearance', 'Saved on this browser only.', '<div class="segmented" role="group" aria-label="Color theme">' + seg('system', 'System') + seg('light', 'Light') + seg('dark', 'Dark') + '</div>')
    + panel('Server', 'What this dashboard is connected to.', live('server', srv
      ? '<div class="facts">' + [['Unit', srv.unit], ['Controls', srv.controls ? 'On' : 'Off'], ['Git', srv.repo ? 'Connected' : 'Not set'], ['Telemetry', data.telemetry?.fresh ? 'Live' : srv.telemetry ? 'Waiting for bot' : 'Not set']].map(([k, v]) => '<div class="fact"><small>' + k + '</small><strong>' + esc(v) + '</strong></div>').join('') + '</div>'
      : empty(conn === 'locked' ? 'Enter the token to connect.' : 'Not connected.')))
    + panel('Safety', 'How the controls are protected.', '<p>The server listens on this machine only unless you choose otherwise, needs the token for every control, and runs one action at a time. Reach it from another computer with an SSH tunnel or Tailscale, not by opening a port.</p>')
    + '</div>';
}

function offlineView() {
  if (conn === 'locked') {
    return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>Locked.</h1><p>This server needs its access token before it shows anything.</p></section>'
      + panel('Access token', 'Paste the value of MIKA_DASHBOARD_TOKEN from the Pi.', '<form id="token-form" class="token-form">' + input('token', 'Access token', '', 'password')
      + '<label class="check"><input type="checkbox" id="remember"> Remember on this device</label><div class="controls"><button class="btn primary" type="submit">Unlock</button></div></form>');
  }
  if (conn === 'connecting') return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>Connecting…</h1></section>';
  return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>Can’t reach Mika.</h1><p>The dashboard needs its server running on the Pi.</p></section>'
    + panel('Start the server', esc(connError || 'No response from /api/status.'), '<pre>python3 tools/server.py --unit mika.service --repo /path/to/Mika</pre><p class="hint">Then open http://127.0.0.1:4173/ on the Pi, or tunnel to it with <code>ssh -L 4173:127.0.0.1:4173 your-pi</code>.</p>' + '<div class="controls">' + button('Try again', 'retry', 'primary') + '</div>');
}

const pages = { overview, commands: commandView, logs: logsView, system: systemView, settings: settingsView };
function chrome() {
  current = location.hash.slice(1);
  if (!Object.hasOwn(titles, current)) current = 'overview';
  $('#crumb').textContent = titles[current];
  document.title = (current === 'overview' ? '' : titles[current] + ' · ') + 'Mika Control Room';
  $$('nav a').forEach((a) => { if (a.dataset.page === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const m = $('#mode'), [label, t] = data ? processState() : [{ connecting: 'Connecting', locked: 'Locked', offline: 'Offline' }[conn], conn === 'offline' ? 'error' : 'unknown'];
  m.textContent = conn === 'ok' ? label : { connecting: 'Connecting', locked: 'Locked', offline: 'Server offline' }[conn];
  m.title = m.textContent;
  m.className = 'mode ' + (conn === 'ok' ? t : conn === 'offline' ? 'error' : 'unknown') + (conn === 'ok' ? ' live' : '');
  $('#side-status').textContent = conn === 'ok' ? label + (data.git?.branch ? ' · ' + data.git.branch : '') : m.textContent;
  $('#source-footer').textContent = conn === 'ok' ? (data.source + ' · Updated ' + new Date(data.capturedAt).toLocaleTimeString()) : 'Not connected';
}
function pageHtml() {
  detailMap.clear();
  return conn === 'ok' && data ? pages[current]() : (current === 'settings' && data ? settingsView() : offlineView());
}
function render() {
  chrome();
  $('#main').innerHTML = pageHtml();
}
// Swap only regions whose content changed, so inputs, focus, and scroll stay put.
function refreshLive() {
  chrome();
  const main = $('#main');
  const wantLive = conn === 'ok' && data;
  if (!wantLive || !main.querySelector('[data-live]')) { if (!main.contains(document.activeElement) || !wantLive) render(); return; }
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
const authHeaders = () => (token ? { Authorization: 'Bearer ' + token } : {});
async function poll(first = false) {
  clearTimeout(pollTimer);
  try {
    const res = await fetch('api/status', { cache: 'no-store', headers: authHeaders() });
    if (res.status === 401) { conn = 'locked'; data = null; }
    else if (!res.ok) throw new Error('Server answered ' + res.status + '.');
    else { data = await res.json(); conn = 'ok'; connError = ''; }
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
  if (first) render(); else refreshLive();
  if (document.visibilityState !== 'hidden') pollTimer = setTimeout(poll, busy() ? BUSY_POLL_MS : POLL_MS);
}
let lastAction = null;
const CONFIRM = {
  stop: ['Stop Mika?', 'The bot goes offline in every server until you start it again.'],
  restart: ['Restart Mika?', 'The bot disconnects for a few seconds and comes back.'],
  kill: ['Force stop Mika?', 'Kills every bot process immediately, without a clean shutdown. Use this only when Stop hangs.'],
  pull: ['Pull the latest code?', 'Runs git pull --ff-only in the Mika checkout, and npm ci if dependencies changed. The running bot keeps the old code until it restarts.'],
  'pull-restart': ['Pull and restart?', 'Pulls the latest code, installs changed dependencies, then restarts Mika.'],
};
function confirmAction(action) {
  const c = CONFIRM[action];
  if (!c) return Promise.resolve(true);
  const dlg = $('#confirm');
  $('#confirm-title').textContent = c[0];
  $('#confirm-body').textContent = c[1];
  $('#confirm-ok').textContent = { stop: 'Stop', restart: 'Restart', kill: 'Force stop', pull: 'Pull', 'pull-restart': 'Pull & restart' }[action];
  $('#confirm-ok').classList.toggle('danger', action === 'kill' || action === 'stop');
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true }));
}
async function runAction(action) {
  if (!(await confirmAction(action))) return;
  try {
    const res = await fetch('api/action', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ action }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { alertUser(body.error || 'The server refused that action.'); if (res.status === 401) poll(); return; }
    lastAction = body.action.id;
    alertUser(body.action.label + ' started.');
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
  if (t !== 'light' && t !== 'dark') { delete document.documentElement.dataset.theme; store.setPref('mika-theme', 'system'); }
  else { document.documentElement.dataset.theme = t; store.setPref('mika-theme', t); }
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
$('#main').addEventListener('click', (e) => {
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
    case 'forget': token = ''; store.setToken(''); alertUser('Token forgotten on this browser.'); poll(true); break;
    case 'retry': conn = 'connecting'; render(); poll(true); break;
    default: break;
  }
});
$('#main').addEventListener('submit', (e) => {
  if (e.target.id !== 'token-form') return;
  e.preventDefault();
  const v = $('#token').value.trim();
  if (!v) { alertUser('Paste the token first.'); return; }
  token = v;
  store.setToken(v, $('#remember').checked);
  alertUser('Token saved.');
  poll(true);
});
$('#main').addEventListener('input', (e) => {
  const { id, value } = e.target;
  if (id === 'logQ') { view.logQ = value; refreshLive(); }
  if (id === 'commandQ') { view.commandQ = value; refreshLive(); }
});
$('#main').addEventListener('change', (e) => {
  const { id, value } = e.target;
  if (id === 'range') { range = Number(value); refreshLive(); return; }
  if (['logLevel', 'logSource', 'commandStatus'].includes(id)) { view[id] = value; refreshLive(); }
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
