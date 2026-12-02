'use strict';
/* Mika Control Room — standalone, read-only. No network requests except same-origin snapshot.json. */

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
  upload: '<path d="M12 15V4m-4 4 4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
};
const ico = (n) => '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[n] + '</svg>';
const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.6 4.9 2.7 7.6 7.5 8.4.6.1.6 1 0 1.1-4.8.8-6.9 3.5-7.5 8.4-.1.6-1 .6-1.1 0-.6-4.9-2.7-7.6-7.5-8.4-.6-.1-.6-1 0-1.1 4.8-.8 6.9-3.5 7.5-8.4.1-.6 1-.6 1.1 0Z"/></svg>';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat();
const num = (v) => (v != null && Number.isFinite(Number(v)) ? nf.format(Number(v)) : '—');
const dtf = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const time = (t) => (t && Number.isFinite(Date.parse(t)) ? dtf.format(new Date(t)) : '—');

// [name, default detail, icon]. Names must match the collector's SERVICES list.
const services = [
  ['Mika process', 'Sharding manager and bot', 'host'],
  ['Discord Gateway', 'Discord', 'connections'],
  ['MongoDB Main', 'Primary data · MIKADATABASE', 'database'],
  ['MongoDB Cache', 'Anime cache · MONGO_CACHE_URI', 'database'],
  ['AniList', 'Anime provider', 'connections'],
  ['Kitsu', 'Anime provider', 'connections'],
];
const PROVIDERS = ['AniList', 'Kitsu'];
const titles = { overview: 'Overview', commands: 'Commands', connections: 'Connections', database: 'Database', logs: 'Logs & incidents', host: 'Host & releases', settings: 'Data & settings' };

/* ---------- Demo data (mirrors the real bot's commands and collections) ---------- */
function demo() {
  const now = Date.now();
  const at = (h) => new Date(now - h * 3600000).toISOString();
  const names = ['/guess play', '/search', '/guess stats', '/level', '/profile', '/help', '/leaderboard', '/randomanime', '/guess daily'];
  const ev = (h, source, level, message) => ({ time: at(h), source, level, message });
  const logs = [
    ev(0.21, 'MongoDB Cache', 'ok', 'Reconnected to cache database.'),
    ev(0.24, 'MongoDB Cache', 'warn', 'Disconnected from cache database.'),
    ev(0.25, 'AniList', 'error', 'AniList request failed.'),
    ev(1.6, 'Mika process', 'info', 'Registered 24 global commands.'),
    ev(3.1, 'MongoDB Main', 'ok', 'Reconnected to database.'),
    ev(3.3, 'MongoDB Main', 'warn', 'Disconnected from database.'),
    ev(3.31, 'MongoDB Main', 'error', 'Database error. MongoNetworkError: connection timed out'),
    ev(5.6, 'Mika process', 'error', 'Guess reveal failed.'),
    ev(20, 'Kitsu', 'warn', 'Kitsu upstream request was rate limited.'),
    ev(34.9, 'Discord Gateway', 'ok', 'Ready! Logged in as Mika#0000'),
    ev(34.95, 'MongoDB Main', 'ok', 'Connected to database.'),
    ev(34.96, 'MongoDB Cache', 'ok', 'Connected to cache database.'),
    ev(35, 'Discord Gateway', 'info', 'Launched shard 0'),
  ];
  const slices = [171, 109, 95, 137, 88, 75, 116, 154, 91, 125, 134, 205];
  const times = slices.flatMap((n, j) => Array.from({ length: n }, (_, i) => j * 2 + ((i + 0.05) * 2) / n));
  const commands = Array.from({ length: 4800 }, (_, i) => {
    const h = i < 1500 ? times[i] : 24 + ((i - 1500) / 3300) * 144;
    const k = [0, 1, 0, 2, 3, 0, 6, 0, 4, 1, 0, 5, 7, 0, 8, 2, 3][i % 17];
    return { time: at(h + 0.001), name: names[k], outcome: i % 73 === 0 ? 'Error' : 'Success', ms: 65 + ((i * 89 + k * 83) % 310) + (i % 73 === 0 ? 460 : 0) };
  });
  return {
    version: 1, capturedAt: at(0), source: 'Demo telemetry', logs, commands,
    services: services.map(([name, detail], i) => ({ name, detail, status: i === 4 ? 'Degraded' : 'Healthy', latency: [null, 42, 28, 34, 410, 166][i] })),
    host: { name: 'mika-pi · example', platform: 'Raspberry Pi OS · ARM64', cpu: 13, memory: 42, disk: 37, uptime: '4d 6h 12m', processMemory: '183.4 MiB' },
    releases: [
      { time: at(35), version: 'Mika 2.0.0', commit: 'example', detail: 'Service restarted; snapshot confirms healthy process' },
      { time: at(123), version: 'Mika 1.9.2', commit: 'example', detail: 'Previous sample release' },
    ],
    collections: [
      { name: 'guessplayers', cluster: 'Main', documents: [
        { userID: 'demo-user-01', guildID: 'demo-guild', wins: 16, crystals: 420, streak: 3, bestStreak: 7 },
        { userID: 'demo-user-02', guildID: 'demo-guild', wins: 41, crystals: 870, streak: 0, bestStreak: 12 },
        { userID: 'demo-user-03', guildID: 'demo-guild', wins: 4, crystals: 82, streak: 1, bestStreak: 2 },
      ] },
      { name: 'chatactivities', cluster: 'Main', documents: [
        { userID: 'demo-user-01', guildID: 'demo-guild', messages: 380 },
        { userID: 'demo-user-02', guildID: 'demo-guild', messages: 1290 },
      ] },
      { name: 'animecaches', cluster: 'Cache', documents: [
        { key: 'anilist:demo-1', title: 'Demo anime entry', expiresAt: at(-22) },
        { key: 'kitsu:demo-2', title: 'Another demo entry', expiresAt: at(-17) },
      ] },
      { name: 'guessanimes', cluster: 'Cache', documents: [{ key: 'anilist:demo-3', title: 'Demo guess pool entry' }] },
    ],
  };
}

/* ---------- State ---------- */
const getPref = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
const freshView = () => ({ logQ: '', logLevel: 'All levels', logSource: 'All sources', commandQ: '', commandStatus: 'All outcomes', dbQ: '', dbIndex: 0, dbPage: 0 });
let data = demo();
let mode = 'demo';
let range = 24;
let current = 'overview';
let toastTimer;
let liveTimer = null;
let view = freshView();
const detailMap = new Map();

/* ---------- Building blocks ---------- */
const button = (text, action, extra = '') => '<button type="button" class="btn ' + extra + '" data-act="' + esc(action) + '">' + esc(text) + '</button>';
function detail(text, value) {
  const k = String(detailMap.size);
  detailMap.set(k, { text, value });
  return '<button type="button" class="inline" data-detail="' + k + '">' + esc(text) + '</button>';
}
const badge = (text, t) => '<span class="chip ' + t + '">' + esc(text) + '</span>';
const tone = (s) => ({ Healthy: 'ok', Degraded: 'warn', Offline: 'error', ok: 'ok', warn: 'warn', error: 'error', info: 'info', Success: 'ok', Error: 'error' }[s] || 'unknown');
const levelName = (s) => ({ ok: 'Recovered', warn: 'Warning', error: 'Error', info: 'Info' }[s] || s);
const panel = (title, sub, body, actions = '') => '<section class="panel"><div class="panel-head"><div><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' + actions + '</div>' + body + '</section>';
const head = (t, s, actions = '') => '<div class="page-head"><div><h1>' + esc(t) + '</h1><p>' + esc(s) + '</p></div>' + actions + '</div>';
const note = (s) => '<p class="note">' + ico('info') + '<span>' + esc(s) + '</span></p>';
const empty = (s) => '<p class="empty">' + esc(s) + '</p>';
const has = (k) => Array.isArray(data[k]) && data[k].length > 0;

/**
 * cols: [{ name, kind }] where kind is 'meta' (muted, e.g. time), 'primary' (main text),
 * 'num' (labelled on mobile), 'mono', or '' (plain).
 */
function table(cols, rows, em = 'No rows match these filters.', compact = false) {
  if (!rows.length) return empty(em);
  const cls = (c) => ({ primary: 'primary wrap', mono: 'mono' }[c.kind] || c.kind || '');
  const label = (c) => (c.kind === 'num' ? ' data-label="' + esc(c.name) + '"' : '');
  return '<div class="table-wrap" tabindex="0" role="region" aria-label="' + esc(cols.map((c) => c.name).join(', ')) + ' table"><table class="stack' + (compact ? ' compact' : '') + '"><thead><tr>'
    + cols.map((c) => '<th scope="col">' + esc(c.name) + '</th>').join('') + '</tr></thead><tbody>'
    + rows.map((row) => '<tr>' + row.map((x, i) => '<td class="' + cls(cols[i]) + '"' + label(cols[i]) + '>' + x + '</td>').join('') + '</tr>').join('')
    + '</tbody></table></div>';
}
const input = (id, label, value) => '<input id="' + id + '" type="search" placeholder="' + esc(label) + '" aria-label="' + esc(label) + '" value="' + esc(value) + '" autocomplete="off">';
const select = (id, label, values, value) => '<select id="' + id + '" aria-label="' + esc(label) + '">' + values.map((v) => {
  const [k, t] = Array.isArray(v) ? v : [v, v];
  return '<option value="' + esc(k) + '"' + (String(value) === String(k) ? ' selected' : '') + '>' + esc(t) + '</option>';
}).join('') + '</select>';
const rangeCtl = () => select('range', 'Time range', [[6, 'Last 6 hours'], [24, 'Last 24 hours'], [168, 'Last 7 days']], range);

const stamp = () => Date.parse(data.capturedAt) || Date.now();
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
  return list.map((s) => {
    const icon = (services.find((a) => a[0] === s.name) || [null, null, 'connections'])[2];
    return '<div class="service"><span class="svc-icon">' + ico(icon) + '</span><div>' + detail(s.name, s) + '<small>' + esc(s.detail) + (Number.isFinite(s.latency) ? ' · ' + num(s.latency) + ' ms' : '') + '</small></div>' + badge(s.status, tone(s.status)) + '</div>';
  }).join('') || empty('No service states included.');
}
const card = (t, v, sub, icon) => '<div class="card"><div class="card-top"><span>' + esc(t) + '</span><span class="kpi-ico">' + ico(icon) + '</span></div><div class="big">' + esc(v) + '</div><small>' + esc(sub) + '</small></div>';

function chart(arr) {
  if (!arr.length) return empty('No command samples for this time range.');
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

/* ---------- Pages ---------- */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
function overview() {
  const rows = recent(data.commands), k = stats(rows), events = recent(data.logs);
  const known = data.services.filter((x) => x.status !== 'Unknown');
  const good = known.filter((x) => x.status === 'Healthy').length;
  const bad = known.filter((x) => x.status === 'Offline').length;
  const statusTone = !known.length ? '' : bad ? 'error' : good < known.length ? 'warn' : 'ok';
  const statusText = !known.length ? 'No current service states in this snapshot'
    : bad ? bad + ' service' + (bad > 1 ? 's' : '') + ' offline'
      : good < known.length ? (known.length - good) + ' service' + (known.length - good > 1 ? 's need' : ' needs') + ' attention'
        : 'All known services healthy';
  const cards = card('Commands', has('commands') ? num(k.count) : '—', 'In the selected range', 'commands')
    + card('Success rate', k.rate, 'Of recorded commands', 'check')
    + card('P95 duration', k.p95, '95% finished within', 'clock')
    + card('Healthy services', known.length ? good + ' / ' + known.length : '—', 'Latest known states', 'pulse');
  return '<section class="hero"><div class="eyebrow">' + SPARK + 'Mika · Control Room</div><h1>' + greeting() + '.</h1>'
    + '<p>Command activity, MongoDB health, and host telemetry, all in one quiet place.</p>'
    + '<div class="status-line ' + statusTone + '"><span class="dot"></span>' + esc(statusText) + '</div></section>'
    + '<div class="section-head"><h2>At a glance</h2>' + rangeCtl() + '</div><div class="cards">' + cards + '</div>'
    + '<div class="grid">' + panel('Command activity', 'Volume and errors across the selected range', chart(rows))
    + panel('Service health', 'Latest status in this snapshot', serviceRows(data.services), '<a class="inline" href="#connections">View all</a>') + '</div>'
    + panel('Recent events', 'Latest operational activity in the selected range', logTable(events.slice(0, 6)), '<a class="inline" href="#logs">Open logs</a>');
}

const COMMAND_COLS = [{ name: 'Command', kind: 'primary' }, { name: 'Runs', kind: 'num' }, { name: 'Success', kind: 'num' }, { name: 'P95', kind: 'num' }];
function commandView() {
  const r = recent(data.commands), agg = new Map();
  for (const c of r) { const a = agg.get(c.name) || []; a.push(c); agg.set(c.name, a); }
  const grouped = [...agg].sort((a, b) => b[1].length - a[1].length).map(([name, list]) => {
    const s = stats(list);
    return [detail(name, { name, ...s }), num(s.count), esc(s.rate), esc(s.p95)];
  });
  return head('Commands', 'Usage, success rates, and recent invocations.', rangeCtl())
    + (!has('commands') ? note('This snapshot has no per-command telemetry. Mika’s logs do not record successful commands, so command history needs a separate telemetry source.') : '')
    + '<div class="grid equal">' + panel('Volume', 'Commands and errors over time', chart(r)) + panel('Top commands', 'Ranked by observed volume', table(COMMAND_COLS, grouped, 'No commands observed in this time range.')) + '</div>'
    + panel('Recent invocations', 'Search command names or filter by outcome. Showing up to 40 matches.',
      '<div class="filterbar">' + input('commandQ', 'Search command names', view.commandQ) + select('commandStatus', 'Command outcome', ['All outcomes', 'Success', 'Error'], view.commandStatus) + '</div><div id="cmdresults">' + commandResults() + '</div>');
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

function connectionView() {
  const logs = recent(data.logs).filter((x) => x.source !== 'Mika process');
  return head('Connections', 'Discord, both MongoDB connections, and the anime providers.', rangeCtl())
    + note('States come from observed events, never from pinging MongoDB or opening new connections. Unknown means the snapshot doesn’t establish current health.')
    + '<div class="grid equal">' + panel('Core services', 'Bot, gateway, and data stores', serviceRows(data.services.filter((s) => !PROVIDERS.includes(s.name))))
    + panel('Anime providers', 'External API signals', serviceRows(data.services.filter((s) => PROVIDERS.includes(s.name)))) + '</div>'
    + panel('Connection history', 'Events recorded in the selected range', logTable(logs.slice(0, 60)));
}

function dbView() {
  const cols = data.collections;
  view.dbIndex = Math.min(view.dbIndex, Math.max(0, cols.length - 1));
  return head('Database', 'Browse read-only collection snapshots. This is not a live database client.')
    + note('No connection strings or credentials belong here. Use sanitized exports for collection browsing.')
    + '<div class="grid equal">' + panel('Primary data', 'Main MongoDB connection', serviceRows(data.services.filter((s) => s.name === 'MongoDB Main')))
    + panel('Anime cache', 'Separate cache connection (mika-cache)', serviceRows(data.services.filter((s) => s.name === 'MongoDB Cache'))) + '</div>'
    + panel('Collection browser', 'Search fields and values. Select a document to inspect its JSON.', cols.length
      ? '<div class="filterbar">' + select('dbIndex', 'Collection', cols.map((c, i) => [i, c.cluster + ' / ' + c.name]), view.dbIndex) + input('dbQ', 'Search documents', view.dbQ) + '</div><div id="dbresults">' + dbResults() + '</div>'
      : empty('No collections in this snapshot. Import a sanitized snapshot containing collections.'));
}
const DB_COLS = [{ name: 'Document', kind: 'primary' }, { name: 'Fields', kind: 'num' }, { name: 'Preview', kind: 'mono' }];
function dbResults() {
  const c = data.collections[view.dbIndex];
  if (!c) return '';
  const q = view.dbQ.trim().toLowerCase();
  const matches = c.documents.filter((x) => JSON.stringify(x).toLowerCase().includes(q));
  const chunk = 10, pages = Math.max(1, Math.ceil(matches.length / chunk));
  view.dbPage = Math.max(0, Math.min(view.dbPage, pages - 1));
  const rows = matches.slice(view.dbPage * chunk, view.dbPage * chunk + chunk);
  const label = (x, i) => String(x.id ?? x._id ?? x.key ?? x.userID ?? ('Document ' + (view.dbPage * chunk + i + 1)));
  return table(DB_COLS, rows.map((x, i) => [detail(label(x, i), x), esc(Object.keys(x).length), esc(JSON.stringify(x).slice(0, 145))]), 'No documents match this search.')
    + '<div class="pagination"><button type="button" class="btn" data-act="db-prev"' + (view.dbPage === 0 ? ' disabled' : '') + '>Previous</button><span class="hint">' + (view.dbPage + 1) + ' / ' + pages + '</span><button type="button" class="btn" data-act="db-next"' + (view.dbPage + 1 >= pages ? ' disabled' : '') + '>Next</button></div>';
}

function getLogs() {
  const q = view.logQ.trim().toLowerCase();
  return recent(data.logs).filter((x) => (view.logLevel === 'All levels' || x.level === view.logLevel)
    && (view.logSource === 'All sources' || x.source === view.logSource)
    && (x.message + ' ' + x.source).toLowerCase().includes(q));
}
function logsView() {
  const incidents = recent(data.logs).filter((x) => ['warn', 'error', 'ok'].includes(x.level));
  return head('Logs & incidents', 'Search service events and trace failures through recovery.', rangeCtl())
    + panel('Incident timeline', 'Warnings, errors, and recoveries in this time range', logTable(incidents.slice(0, 12)))
    + panel('Event explorer', 'Search the event message or source. Showing up to 100 matches.',
      '<div class="filterbar">' + input('logQ', 'Search event messages', view.logQ)
      + select('logLevel', 'Event level', ['All levels', ['info', 'Info'], ['warn', 'Warning'], ['error', 'Error'], ['ok', 'Recovered']], view.logLevel)
      + select('logSource', 'Event source', ['All sources', ...new Set((data.logs || []).map((x) => x.source))], view.logSource)
      + button('Export CSV', 'log-export') + '</div><div id="logresults">' + logTable(getLogs().slice(0, 100)) + '</div>');
}

function gauge(label, value, icon) {
  const valid = Number.isFinite(value), v = valid ? Math.max(0, Math.min(100, value)) : 0;
  const t = v >= 90 ? ' error' : v >= 75 ? ' warn' : '';
  return '<div class="card"><div class="card-top"><span>' + esc(label) + '</span><span class="kpi-ico">' + ico(icon) + '</span></div><div class="big">' + (valid ? num(Math.round(v * 10) / 10) + '%' : '—') + '</div><div class="bar' + t + '" aria-hidden="true"><span style="width:' + v + '%"></span></div></div>';
}
const RELEASE_COLS = [{ name: 'Time', kind: 'meta' }, { name: 'Version', kind: 'primary' }, { name: 'Details', kind: '' }];
function hostView() {
  const h = data.host || {};
  return head('Host & releases', 'Resource usage and previous release snapshots.')
    + '<div class="cards">' + gauge('CPU', h.cpu, 'chip') + gauge('Memory', h.memory, 'host') + gauge('Disk', h.disk, 'database') + card('Bot memory', h.processMemory || '—', 'Service memory, all shards', 'pulse') + '</div>'
    + panel('Runtime', 'Host as reported by the latest snapshot', h.name
      ? '<div class="runtime"><span class="svc-icon">' + ico('host') + '</span><div><h3>' + esc(h.name) + '</h3><p class="hint">' + esc([h.platform, 'Uptime ' + (h.uptime || 'unknown')].filter(Boolean).join(' · ')) + '</p></div></div>'
      : empty('No runtime details in this snapshot.'))
    + panel('Release history', 'Read-only records. This dashboard cannot pull code or run migrations.', table(RELEASE_COLS, data.releases.map((r) => [esc(time(r.time)), detail(r.version, r), esc(r.detail)]), 'No release records included.'));
}

function settingsView() {
  const t = document.documentElement.dataset.theme || 'system';
  const seg = (k, label) => '<button type="button" data-act="theme-' + k + '" aria-pressed="' + (t === k) + '">' + label + '</button>';
  return head('Data & settings', 'Choose a data source and personalize the console.')
    + '<div class="settings">'
    + panel('Telemetry source', 'Imported files stay in this browser’s memory.', '<p>Current source: <strong>' + esc(data.source) + '</strong> · ' + esc(time(data.capturedAt)) + '</p><div class="controls">' + button('Import snapshot or journal', 'import', 'primary') + button('Download JSON', 'snapshot-export') + button('Reset to demo', 'reset') + '</div>')
    + panel('Local refresh', 'For the Pi collector, served from the same origin.', '<p>Reads <code>snapshot.json</code> every 30 seconds. It never opens a connection to MongoDB.</p>' + button(liveTimer ? 'Stop local refresh' : 'Start local refresh', 'live', liveTimer ? '' : 'primary'))
    + panel('Appearance', 'Saved on this browser only.', '<div class="segmented" role="group" aria-label="Color theme">' + seg('system', 'System') + seg('light', 'Light') + seg('dark', 'Dark') + '</div>')
    + panel('Scope', 'Read-only by design.', '<p>No live database access, writes, Git pulls, or migrations. Mika’s logs show database and gateway events; full command history needs a telemetry source that records successful invocations.</p>')
    + '</div>';
}

const pages = { overview, commands: commandView, connections: connectionView, database: dbView, logs: logsView, host: hostView, settings: settingsView };
function render() {
  detailMap.clear();
  current = location.hash.slice(1);
  if (!Object.hasOwn(titles, current)) current = 'overview';
  $('#crumb').textContent = titles[current];
  document.title = (current === 'overview' ? '' : titles[current] + ' · ') + 'Mika Control Room';
  $$('nav a').forEach((a) => { if (a.dataset.page === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const m = $('#mode');
  m.textContent = { demo: 'Demo data', import: 'Imported snapshot', local: 'Live snapshot' }[mode];
  m.title = m.textContent;
  m.classList.toggle('live', mode === 'local' && Boolean(liveTimer));
  $('#source-footer').textContent = mode === 'demo' ? 'Example telemetry · Not connected to Mika' : data.source + ' · Captured ' + time(data.capturedAt) + ' · Read-only';
  $('#main').innerHTML = pages[current]();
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
  if (t !== 'light' && t !== 'dark') { delete document.documentElement.dataset.theme; setPref('mika-theme', 'system'); }
  else { document.documentElement.dataset.theme = t; setPref('mika-theme', t); }
  $('#theme').innerHTML = ico(effectiveTheme() === 'light' ? 'moon' : 'sun');
}
function setNav(open) {
  $('#sidebar').classList.toggle('open', open);
  $('#menu').setAttribute('aria-expanded', String(open));
  const scrim = $('#scrim');
  if (open) { scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add('on')); $('#sidebar nav a[aria-current]')?.focus(); }
  else { scrim.classList.remove('on'); setTimeout(() => { if (!$('#sidebar').classList.contains('open')) scrim.hidden = true; }, 250); }
}

/* ---------- Import / normalize ---------- */
const validTime = (s) => typeof s === 'string' && Number.isFinite(Date.parse(s));
const object = (x) => x && typeof x === 'object' && !Array.isArray(x);
const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
function normalize(x) {
  if (!object(x) || x.version !== 1 || !validTime(x.capturedAt)) throw new Error('Expected snapshot version 1 and a valid capturedAt timestamp.');
  const ar = (k) => (Array.isArray(x[k]) ? x[k] : []);
  const logs = ar('logs').filter((l) => object(l) && validTime(l.time) && typeof l.message === 'string').slice(0, 15000)
    .map((l) => ({ time: l.time, source: str(l.source, 80) || 'Mika process', level: ['ok', 'info', 'warn', 'error'].includes(l.level) ? l.level : 'info', message: str(l.message, 1000) }));
  const commands = ar('commands').filter((c) => object(c) && validTime(c.time) && typeof c.name === 'string' && ['Success', 'Error'].includes(c.outcome)).slice(0, 30000)
    .map((c) => ({ time: c.time, name: str(c.name, 80), outcome: c.outcome, ms: Number.isFinite(c.ms) && c.ms >= 0 ? c.ms : null }));
  const ss = services.map(([name, d]) => {
    const p = ar('services').find((s) => object(s) && s.name === name) || {};
    return { name, detail: str(p.detail, 100) || d, status: ['Healthy', 'Degraded', 'Offline'].includes(p.status) ? p.status : 'Unknown', latency: Number.isFinite(p.latency) && p.latency >= 0 ? p.latency : null };
  });
  const collections = ar('collections').filter((c) => object(c) && typeof c.name === 'string' && Array.isArray(c.documents)).slice(0, 50)
    .map((c) => ({ name: str(c.name, 75), cluster: str(c.cluster, 50) || 'Snapshot', documents: c.documents.filter(object).slice(0, 3000) }));
  const releases = ar('releases').filter((r) => object(r) && validTime(r.time) && typeof r.version === 'string').slice(0, 500)
    .map((r) => ({ time: r.time, version: str(r.version, 100), commit: str(r.commit, 80), detail: str(r.detail) }));
  const h = object(x.host) ? x.host : {};
  const host = { ...Object.fromEntries(['name', 'platform', 'uptime', 'processMemory'].map((k) => [k, str(h[k], 120)])), ...Object.fromEntries(['cpu', 'memory', 'disk'].map((k) => [k, Number.isFinite(h[k]) ? h[k] : null])) };
  for (const a of [logs, commands, releases]) a.sort((p, q) => Date.parse(q.time) - Date.parse(p.time));
  return { version: 1, capturedAt: x.capturedAt, source: str(x.source, 100) || 'Imported snapshot', logs, commands, services: ss, collections, releases, host };
}

// Keep these rules in sync with classify() in tools/collect.py. They match the
// Mika bot's console output (mongoEvents, db/cacheConnection.js, events/ready.js, mika.js).
const RULES = {
  cache: /cache database|cache mongodb|cache eviction|cache indexes/,
  main: /\bdatabase\b|mongoose|mongo|index build/,
  gateway: /discord|gateway|logged in as|launched shard|\bshard\b/,
  ok: /^(?:re)?connected to|reconnected|session resumed|^ready! logged in/,
  error: /error\b|timed? out|failed|exception|econnrefused|enotfound|not created/,
  warn: /disconnect|rate limit|warning|skipp(?:ed|ing)/,
  stack: /^\s+at\s/,
};
function classify(message, priority) {
  const s = message.trim().toLowerCase(), p = priority == null ? '' : String(priority);
  const source = RULES.cache.test(s) ? 'MongoDB Cache' : RULES.main.test(s) ? 'MongoDB Main' : s.includes('anilist') ? 'AniList' : s.includes('kitsu') ? 'Kitsu' : RULES.gateway.test(s) ? 'Discord Gateway' : 'Mika process';
  const level = RULES.ok.test(s) ? 'ok' : RULES.error.test(s) || ['0', '1', '2', '3'].includes(p) ? 'error' : RULES.warn.test(s) || p === '4' ? 'warn' : 'info';
  return { source, level };
}
function journal(raw) {
  const logs = [];
  let skipped = 0;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const x = JSON.parse(line);
      const t = x.__REALTIME_TIMESTAMP ? new Date(Number(x.__REALTIME_TIMESTAMP) / 1000).toISOString() : x.time;
      const m = x.MESSAGE ?? x.message;
      if (!validTime(t) || typeof m !== 'string') { skipped++; continue; }
      if (!m.trim() || RULES.stack.test(m)) continue;
      logs.push({ time: t, ...classify(m, x.PRIORITY), message: m });
    } catch { skipped++; }
  }
  if (!logs.length) throw new Error('No timestamped JSON lines found. Export the journal with journalctl -o json, or import a v1 JSON snapshot.');
  logs.sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  return { snapshot: normalize({ version: 1, capturedAt: logs[0].time, source: 'Imported journal', logs }), skipped };
}
function ingest(raw) {
  let x;
  try { x = JSON.parse(raw); } catch { /* not a single JSON document; try JSON Lines */ }
  if (object(x) && Object.hasOwn(x, 'version')) return { snapshot: normalize(x), skipped: 0 };
  return journal(raw);
}
function switchData(next, newMode) { data = next; mode = newMode; view = freshView(); render(); }
function download(name, body, type) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([body], { type }));
  a.href = u; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function csvCell(s) { s = String(s ?? ''); if (/^\s*[=+@-]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; }

/* ---------- Local refresh ---------- */
async function pull() {
  const res = await fetch('snapshot.json', { cache: 'no-store', credentials: 'same-origin' });
  if (!res.ok) throw new Error('No local snapshot found.');
  const next = normalize(await res.json());
  if (!liveTimer) return;
  if (mode === 'local') {
    data = next;
    // Don't yank the page out from under someone typing or reading a detail.
    const busy = ['INPUT', 'SELECT'].includes(document.activeElement?.tagName) || $('#detail').open;
    if (!busy) render();
  } else switchData(next, 'local');
}
function stopLive() { clearInterval(liveTimer); liveTimer = null; }
function modal(text, value) {
  $('#dialog-body').innerHTML = '<h2 id="detail-title">' + esc(text) + '</h2><pre>' + esc(JSON.stringify(value, null, 2)) + '</pre>';
  $('#detail').showModal();
}

/* ---------- Events ---------- */
$('#main').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.detail != null) { const d = detailMap.get(b.dataset.detail); if (d) modal(d.text, d.value); return; }
  switch (b.dataset.act) {
    case 'import': $('#file').click(); break;
    case 'log-export':
      download('mika-events.csv', 'time,source,level,message\n' + getLogs().map((x) => [x.time, x.source, x.level, x.message].map(csvCell).join(',')).join('\n'), 'text/csv');
      alertUser('Filtered events exported.');
      break;
    case 'snapshot-export': download('mika-snapshot.json', JSON.stringify(data, null, 2), 'application/json'); break;
    case 'reset': stopLive(); switchData(demo(), 'demo'); alertUser('Demo data restored.'); break;
    case 'theme-system': case 'theme-light': case 'theme-dark':
      theme(b.dataset.act.slice(6)); render(); break;
    case 'live':
      if (liveTimer) { stopLive(); render(); alertUser('Local refresh stopped.'); break; }
      liveTimer = setInterval(() => pull().catch(() => alertUser('Local refresh unavailable. Showing the last snapshot.')), 30000);
      try { await pull(); render(); alertUser('Local refresh enabled.'); } catch { stopLive(); render(); alertUser('No valid snapshot.json found at this dashboard’s address.'); }
      break;
    case 'db-prev': case 'db-next':
      view.dbPage += b.dataset.act === 'db-next' ? 1 : -1;
      $('#dbresults').innerHTML = dbResults();
      $('#dbresults .table-wrap')?.focus();
      break;
    default: break;
  }
});
$('#main').addEventListener('input', (e) => {
  const { id, value } = e.target;
  if (id === 'logQ') { view.logQ = value; $('#logresults').innerHTML = logTable(getLogs().slice(0, 100)); }
  if (id === 'commandQ') { view.commandQ = value; $('#cmdresults').innerHTML = commandResults(); }
  if (id === 'dbQ') { view.dbQ = value; view.dbPage = 0; $('#dbresults').innerHTML = dbResults(); }
});
$('#main').addEventListener('change', (e) => {
  const { id, value } = e.target;
  if (id === 'range') { range = Number(value); render(); $('#range').focus(); return; }
  if (!['logLevel', 'logSource', 'commandStatus', 'dbIndex'].includes(id)) return;
  view[id] = id === 'dbIndex' ? Number(value) : value;
  if (id === 'dbIndex') { view.dbPage = 0; $('#dbresults').innerHTML = dbResults(); }
  else if (id === 'commandStatus') $('#cmdresults').innerHTML = commandResults();
  else $('#logresults').innerHTML = logTable(getLogs().slice(0, 100));
});
$('#file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    if (f.size > 10 * 1024 * 1024) throw new Error('Choose a file under 10 MB.');
    const { snapshot, skipped } = ingest(await f.text());
    stopLive();
    switchData(snapshot, 'import');
    alertUser('Imported ' + f.name + (skipped ? ' · Skipped ' + skipped + ' unrecognized lines.' : '.'));
  } catch (err) { alertUser(err.message); }
});
$('#theme').addEventListener('click', () => { theme(effectiveTheme() === 'light' ? 'dark' : 'light'); if (current === 'settings') render(); });
$('#import').innerHTML = ico('upload');
$('#import').addEventListener('click', () => $('#file').click());
$('#menu').innerHTML = ico('menu');
$('#close-nav').innerHTML = ico('close');
$('#menu').addEventListener('click', () => setNav(true));
$('#close-nav').addEventListener('click', () => { setNav(false); $('#menu').focus(); });
$('#scrim').addEventListener('click', () => setNav(false));
$$('nav a').forEach((a) => a.addEventListener('click', () => setNav(false)));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#sidebar').classList.contains('open')) { setNav(false); $('#menu').focus(); } });
$$('i[data-icon]').forEach((el) => { el.innerHTML = ico(el.dataset.icon); });
addEventListener('scroll', () => $('.top').classList.toggle('scrolled', scrollY > 4), { passive: true });
addEventListener('hashchange', () => { render(); $('#main').focus({ preventScroll: true }); window.scrollTo(0, 0); });
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (!document.documentElement.dataset.theme) theme('system'); });

theme(getPref('mika-theme', 'system'));
render();
