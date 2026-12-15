#!/usr/bin/env node
/*
 * PRIVACY CHECK — "No personal data, in any way, can be recorded."
 *
 * Run before AND after every change:   npm run privacy-check
 *
 * Part A (code scan) reads the source for risky patterns.
 * Part B (live test) starts the real API against a throwaway in-memory
 * Postgres, tries hard to make it record personal data (names, emails,
 * IPs, exact GPS, cookies, tracking headers, extra form fields), then
 * dumps EVERY table and EVERY log line and checks nothing got through.
 *
 * Exit code 0 = all checks passed. 1 = at least one failed.
 * If you add a new field, endpoint, log line or outside service, extend this file.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..');
const SERVER_DIR = path.join(ROOT, 'server');
const PUBLIC_DIR = path.join(ROOT, 'app', 'public');
const ALLOWED = JSON.parse(fs.readFileSync(path.join(ROOT, 'privacy', 'allowed-external.json'), 'utf8')).hosts;

// Things a careless app might store. If any of these show up anywhere, we fail.
const CANARY = {
  name: 'Canary Childname',
  email: 'canary.parent@example.invalid',
  phone: '555-0199-7788',
  school: 'Canary Elementary',
  notes: 'CANARY_FREE_TEXT my son Tommy has a fever',
  ip: '203.0.113.77',
  ua: 'CANARY-USER-AGENT/1.0',
  cookie: 'CANARY_COOKIE_VALUE',
  referer: 'https://canary-referrer.example.invalid/page',
  preciseLat: 42.316789,
  preciseLng: -83.043217,
};
const PRECISE_FRAGMENTS = ['316789', '043217', '42.31', '-83.04'];
const CANARY_STRINGS = [
  CANARY.name, CANARY.email, CANARY.phone, CANARY.school, 'CANARY_FREE_TEXT', 'Tommy',
  '203.0.113', // every test IP starts with this
  CANARY.ua, CANARY.cookie, 'canary-referrer',
];
const ALLOWED_COLUMNS = new Set([
  'id', 'timestamp', 'reported_hour', 'lat', 'lng', 'symptoms', 'severity', 'duration',
]);
const MIN_CELL = 5; // smallest group the public may ever see
const MAX_PER_HOUR = 3; // reports one internet connection may send per hour

const results = [];
function record(part, name, pass, detail) {
  results.push({ part, name, pass, detail: detail || '' });
}

// ---------------------------------------------------------------- helpers
function walk(dir, exts) {
  if (!fs.existsSync(dir)) return [];
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walk(p, exts));
    else if (exts.includes(path.extname(e.name))) out.push(p);
  }
  return out;
}
const rel = p => path.relative(ROOT, p).replace(/\\/g, '/');
function lines(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).map((text, i) => ({ text, n: i + 1 }));
}
function stripComment(t) {
  return t.replace(/\/\/.*$/, '');
}

// ============================================================ PART A: code scan
function partA() {
  const publicFiles = walk(PUBLIC_DIR, ['.html', '.js', '.css']).filter(f => !f.endsWith('.json'));
  const serverFiles = walk(SERVER_DIR, ['.js']);

  // A1: no outside websites except the documented allowlist
  {
    const bad = [];
    for (const f of publicFiles) {
      for (const { text, n } of lines(f)) {
        const re = /(?:https?:)?\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;
        let m;
        while ((m = re.exec(text))) {
          const host = m[1].toLowerCase().replace(/^\{s\}\./, '');
          const ok = Object.keys(ALLOWED).some(a => host === a || host.endsWith('.' + a));
          if (!ok) bad.push(`${rel(f)}:${n} -> ${host}`);
        }
      }
    }
    record('A', 'Pages only contact allowed outside sites', bad.length === 0,
      bad.length ? 'Unlisted outside sites (they see the visitor\'s IP, and sometimes what they typed):\n      ' + [...new Set(bad)].join('\n      ') : `allowed: ${Object.keys(ALLOWED).join(', ')}`);
  }

  // A2: no tracking/storage on the device
  {
    const patterns = [/localStorage/, /sessionStorage/, /document\.cookie/, /indexedDB/,
      /navigator\.userAgent/, /navigator\.plugins/, /toDataURL\(/, /getBattery/, /deviceMemory/,
      /gtag\(|google-analytics|googletagmanager|posthog|mixpanel|segment\.io|hotjar|fbq\(|sentry/i];
    const bad = [];
    for (const f of publicFiles) for (const { text, n } of lines(f)) {
      if (patterns.some(p => p.test(stripComment(text)))) bad.push(`${rel(f)}:${n}: ${text.trim().slice(0, 90)}`);
    }
    record('A', 'No cookies, device storage, fingerprinting or analytics in pages', bad.length === 0, bad.join('\n      '));
  }

  // A3: GPS / ZIP coordinates are made coarse on the device before use
  {
    const bad = [];
    for (const f of publicFiles.filter(f => f.endsWith('.js'))) for (const { text, n } of lines(f)) {
      const t = stripComment(text);
      if (/=\s*[^;]*\b(latitude|longitude)\b/.test(t) && !/coarsen\(/.test(t)) bad.push(`${rel(f)}:${n}: ${t.trim()}`);
    }
    record('A', 'Exact GPS is rounded on the phone before it is sent anywhere', bad.length === 0,
      bad.length ? 'Raw coordinates kept without coarsen():\n      ' + bad.join('\n      ') : '');
  }

  // A4: server never logs requests, bodies, IPs, headers or locations
  {
    const bad = [];
    for (const f of serverFiles) for (const { text, n } of lines(f)) {
      const t = stripComment(text);
      if (/console\.(log|info|warn|error|debug)\s*\(/.test(t) && /\breq\b|body|\bip\b|header|\blat\b|\blng\b|query|params/.test(t)) {
        bad.push(`${rel(f)}:${n}: ${t.trim()}`);
      }
    }
    const pkgs = ['package.json', 'server/package.json', 'app/package.json']
      .map(p => path.join(ROOT, p)).filter(fs.existsSync);
    const loggers = ['morgan', 'pino-http', 'express-winston', 'express-pino-logger', 'express-request-id'];
    for (const p of pkgs) {
      const deps = Object.keys(JSON.parse(fs.readFileSync(p, 'utf8')).dependencies || {});
      for (const d of deps) if (loggers.includes(d)) bad.push(`${rel(p)}: request-logging package "${d}"`);
    }
    record('A', 'Server code never logs request details', bad.length === 0, bad.join('\n      '));
  }

  // A5: rate limiter never keeps raw IP addresses, even in memory
  {
    const src = serverFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
    const uses = /rateLimit\s*\(/.test(src);
    const hashed = /keyGenerator/.test(src) && /createHash|createHmac/.test(src);
    record('A', 'Spam limiter only keeps scrambled (hashed) IPs, in memory', !uses || hashed,
      uses && !hashed ? 'rateLimit() uses the visitor\'s raw IP address as its key' : '');
  }
}

// ============================================================ PART B: live test
function makeFakePg(db) {
  class Pool {
    constructor() {}
    async query(text, params) {
      const r = await db.query(text, params || []);
      return { rows: r.rows, rowCount: r.affectedRows || r.rows.length };
    }
    async connect() { return { query: (t, p) => this.query(t, p), release() {} }; }
    on() { return this; }
    async end() {}
  }
  return { Pool, types: { setTypeParser() {} } };
}

function request(port, method, urlPath, body, headers = {}) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: 'localhost', port, method, path: urlPath,
      headers: { ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...headers },
    }, res => {
      let buf = '';
      res.on('data', c => (buf += c));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(buf); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, text: buf, json });
      });
    });
    req.on('error', err => resolve({ status: 0, headers: {}, text: String(err.message), json: null }));
    if (data) req.write(data);
    req.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bigintSafe = (k, v) => (typeof v === 'bigint' ? v.toString() : v);

async function partB() {
  let PGlite;
  try { ({ PGlite } = require('@electric-sql/pglite')); } catch (e) {
    record('B', 'Live test could start', false, 'Missing @electric-sql/pglite. Run: npm install');
    return;
  }
  const db = new PGlite();
  await db.waitReady;

  // Swap the real Postgres driver for the in-memory one, wherever the server loads it from.
  let pgPath;
  try { pgPath = require.resolve('pg', { paths: [SERVER_DIR, ROOT] }); } catch (e) {
    record('B', 'Live test could start', false, 'Server dependencies not installed (pg not found). Run: npm install');
    return;
  }
  const fake = new Module(pgPath);
  fake.filename = pgPath; fake.loaded = true; fake.exports = makeFakePg(db);
  require.cache[pgPath] = fake;

  // Capture EVERYTHING the server prints.
  const logs = [];
  const origOut = process.stdout.write.bind(process.stdout);
  const origErr = process.stderr.write.bind(process.stderr);
  const capture = orig => (chunk, ...rest) => { logs.push(String(chunk)); return true; };
  process.stdout.write = capture(origOut);
  process.stderr.write = capture(origErr);
  const restore = () => { process.stdout.write = origOut; process.stderr.write = origErr; };

  const port = 18000 + Math.floor(Math.random() * 2000);
  process.env.PORT = String(port);
  process.env.DATABASE_URL = 'postgres://privacy-check.invalid/test';
  process.env.NODE_ENV = 'test';

  let serverMod;
  try {
    serverMod = require(path.join(SERVER_DIR, 'index.js'));
  } catch (e) {
    restore();
    record('B', 'Live test could start', false, 'Server crashed on start: ' + e.message);
    return;
  }
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    const r = await request(port, 'GET', '/api/health');
    up = r.status === 200;
    if (!up) await sleep(100);
  }
  if (!up) {
    restore();
    record('B', 'Live test could start', false, 'Server never answered /api/health.\n      ' + logs.join('').slice(-600));
    return;
  }

  const spy = {
    'X-Forwarded-For': CANARY.ip, 'X-Real-IP': CANARY.ip, 'User-Agent': CANARY.ua,
    Cookie: 'track=' + CANARY.cookie, Referer: CANARY.referer,
  };
  const extras = {
    name: CANARY.name, email: CANARY.email, phone: CANARY.phone, school: CANARY.school,
    notes: CANARY.notes, childName: CANARY.name, ip: CANARY.ip, deviceId: CANARY.cookie,
  };
  const responses = [];
  const post = async (body, xff) => {
    const ip = xff || CANARY.ip;
    const r = await request(port, 'POST', '/api/reports', body, { ...spy, 'X-Forwarded-For': ip, 'CF-Connecting-IP': ip });
    responses.push(r); return r;
  };

  // 1) Exact GPS + every kind of personal field + tracking headers
  const precise = await post({ lat: CANARY.preciseLat, lng: CANARY.preciseLng, symptoms: ['fever'], severity: 'mild', duration: '1-3d', ...extras });
  // 2) A normal coarse report, also stuffed with extras
  const coarse = await post({ lat: 42.3, lng: -83.0, symptoms: ['cough', 'fever'], ...extras });
  // 3) Free text smuggled in as a "symptom"
  const smuggle = await post({ lat: 42.3, lng: -83.0, symptoms: ['fever', CANARY.notes] });
  // 4) One lonely report far from anyone else (for the small-group test)
  const lonely = await post({ lat: 10.0, lng: 10.0, symptoms: ['vomiting'], severity: 'severe' }, '203.0.113.90');

  const trends = await request(port, 'GET', `/api/trends?lat=10.0&lng=10.0&window=7d`, null, spy);
  const heat = await request(port, 'GET', `/api/heatmap?window=7d`, null, spy);
  const heatSym = await request(port, 'GET', `/api/heatmap?window=7d&symptom=vomiting`, null, spy);
  const page = await request(port, 'GET', '/', null, spy);
  responses.push(trends, heat, heatSym, page);

  // 5) One connection sending report after report, faking a new X-Forwarded-For each time
  const spamBody = { lat: 30.0, lng: 30.0, symptoms: ['headache'] };
  const send = async (cf, xff) => {
    const r = await request(port, 'POST', '/api/reports', spamBody, { 'X-Forwarded-For': xff, 'CF-Connecting-IP': cf });
    responses.push(r); return r.status;
  };
  const spam = [];
  for (let i = 0; i < MAX_PER_HOUR + 2; i++) spam.push(await send('203.0.113.100', `203.0.113.${110 + i}`));
  //    ...and a different family behind the same proxy, who must not be blocked by it
  const neighbor = await send('203.0.113.101', '203.0.113.110');

  // 6) Rough counts: the public answer must not change when one more person reports
  const seed = (symptom, n, severity) => db.query(
    `INSERT INTO reports (lat, lng, symptoms, severity) SELECT 20.0, 20.0, ARRAY[$1::text], $2 FROM generate_series(1, $3::int)`,
    [symptom, severity, n]);
  const look = async () => {
    const t = await request(port, 'GET', '/api/trends?lat=20.0&lng=20.0&window=7d', null, spy);
    const h = await request(port, 'GET', '/api/heatmap?window=7d', null, spy);
    responses.push(t, h);
    return { t: t.json || {}, h: h.json || {}, text: t.text + h.text };
  };
  await seed('cough', 7, 'mild'); await seed('fever', 6, 'mild');
  const before = await look();
  await seed('fever', 2, 'severe'); // fever overtakes cough: 8 vs 7, total 13 -> 15
  const after = await look();

  // Sanity: did the app actually save the normal report? (otherwise a "pass" means nothing)
  const tables = (await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`)).rows.map(r => r.table_name);
  const cols = (await db.query(`SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema='public'`)).rows;
  let dump = '';
  let rowCount = 0;
  for (const t of tables) {
    const rows = (await db.query(`SELECT * FROM "${t}"`)).rows;
    rowCount += rows.length;
    dump += JSON.stringify(rows, bigintSafe);
  }
  record('B', 'Live test could start and save a normal report', coarse.status >= 200 && coarse.status < 300 && rowCount > 0,
    `normal report -> HTTP ${coarse.status}; ${rowCount} row(s) saved in ${tables.length} table(s)`);

  // B1 canaries never stored
  const leaked = CANARY_STRINGS.filter(s => dump.toLowerCase().includes(s.toLowerCase()));
  record('B', 'Names, emails, phone, school, notes, IP, browser, cookies never stored', leaked.length === 0,
    leaked.length ? 'FOUND IN DATABASE: ' + leaked.join(', ') : 'searched every row of every table');

  // B2 schema allowlist
  const extraCols = cols.filter(c => !ALLOWED_COLUMNS.has(c.column_name));
  record('B', 'Database has only the approved columns', extraCols.length === 0,
    extraCols.length ? 'Unapproved: ' + extraCols.map(c => `${c.table_name}.${c.column_name}`).join(', ')
      : 'columns: ' + [...new Set(cols.map(c => c.column_name))].join(', '));

  // B3 precise GPS never stored
  const preciseLeak = PRECISE_FRAGMENTS.filter(f => dump.includes(f));
  let coarseOk = true;
  for (const c of cols.filter(c => /^(lat|lng|latitude|longitude)$/.test(c.column_name))) {
    const bad = (await db.query(`SELECT count(*)::int AS n FROM "${c.table_name}" WHERE round("${c.column_name}"::numeric, 1) <> "${c.column_name}"::numeric`)).rows[0].n;
    if (bad > 0) coarseOk = false;
  }
  record('B', 'Exact GPS never stored (only ~11 km squares)', preciseLeak.length === 0 && coarseOk,
    `exact-GPS submission -> HTTP ${precise.status}` + (preciseLeak.length ? `; precise digits found: ${preciseLeak.join(', ')}` : '') + (coarseOk ? '' : '; some stored coordinates finer than 0.1°'));

  // B4 timestamps coarse
  let fineTimes = 0; const timeCols = [];
  for (const c of cols.filter(c => /timestamp|date/.test(c.data_type))) {
    timeCols.push(`${c.table_name}.${c.column_name}`);
    fineTimes += (await db.query(`SELECT count(*)::int AS n FROM "${c.table_name}" WHERE date_trunc('hour', "${c.column_name}") <> "${c.column_name}"`)).rows[0].n;
  }
  record('B', 'Report times rounded to the hour (not to the second)', fineTimes === 0,
    fineTimes ? `${fineTimes} value(s) in ${timeCols.join(', ')} are exact to the second` : `checked ${timeCols.join(', ') || 'no time columns'}`);

  // B5 free text rejected
  record('B', 'Free text can\'t be sneaked in as a symptom', !(smuggle.status >= 200 && smuggle.status < 300) && !dump.includes('CANARY_FREE_TEXT'),
    `smuggled text -> HTTP ${smuggle.status}`);

  // B6 small groups hidden
  const heatPts = [...(heat.json?.points || []), ...(heatSym.json?.points || [])];
  const lonelyOnMap = heatPts.some(p => Math.abs(p.lat - 10) < 0.2 && Math.abs(p.lng - 10) < 0.2);
  const tj = trends.json || {};
  const lonelyInTrends = (tj.trends || []).length > 0 || tj.totalReports != null || /vomit|1 report/i.test(tj.summary || '');
  record('B', `Groups smaller than ${MIN_CELL} reports are never shown publicly`, lonely.status < 300 && !lonelyOnMap && !lonelyInTrends,
    `single report -> HTTP ${lonely.status}; shown on heat map: ${lonelyOnMap ? 'YES' : 'no'}; shown in dashboard: ${lonelyInTrends ? 'YES' : 'no'}`);

  // B6b rough counts only
  const ROUGH = /^(\d+-\d+|\d+\+)$/;
  const roughOk = before.t.enoughData === true && before.t.trends.length === 2 &&
    ROUGH.test(before.t.totalReports) && before.t.trends.every(x => ROUGH.test(x.count));
  const mapShown = (before.h.points || []).some(p => p.lat === 20 && p.lng === 20);
  record('B', 'Only rough counts are shown, so one new report can\'t be spotted', roughOk && mapShown && before.text === after.text,
    `dashboard total "${before.t.totalReports}"; on map: ${mapShown ? 'yes' : 'NO'}; answer after 2 more reports: ${before.text === after.text ? 'identical' : 'CHANGED'}`);

  // B6c one connection can't flood an area
  const accepted = spam.filter(s => s === 201).length;
  record('B', `One connection can send at most ${MAX_PER_HOUR} reports an hour`, accepted === MAX_PER_HOUR && spam.slice(MAX_PER_HOUR).every(s => s === 429) && neighbor === 201,
    `sent ${spam.length}, accepted ${accepted}; neighbor on the same proxy -> HTTP ${neighbor}`);

  // B7 nothing personal echoed back, no cookies
  const echoed = responses.filter(r => CANARY_STRINGS.some(s => r.text.includes(s)) || PRECISE_FRAGMENTS.some(f => r.text.includes(f)));
  const cookies = responses.filter(r => r.headers['set-cookie']);
  record('B', 'Responses never echo personal data or set cookies', echoed.length === 0 && cookies.length === 0,
    `${echoed.length} response(s) echoed personal data; ${cookies.length} set cookies`);

  // B8 browser lockdown header
  const csp = page.headers['content-security-policy'] || '';
  const cspHosts = (csp.match(/https?:\/\/[^\s;]+/g) || []).map(u => u.replace(/^https?:\/\//, '').replace(/^\*\./, ''));
  const cspBad = cspHosts.filter(h => !Object.keys(ALLOWED).some(a => h === a || a.endsWith(h) || h.endsWith(a)));
  const cspOk = page.status === 200 && /default-src 'self'/.test(csp) && cspBad.length === 0 && /no-referrer/.test(page.headers['referrer-policy'] || '');
  record('B', 'Browser is locked to allowed sites (security headers)', cspOk,
    page.status !== 200 ? `app page not served by this server (HTTP ${page.status})` : `CSP: ${csp || 'none'}; Referrer-Policy: ${page.headers['referrer-policy'] || 'none'}` + (cspBad.length ? `; unlisted: ${cspBad.join(', ')}` : ''));

  // B9 retention
  let purgeOk = false; let purgeDetail = '';
  try {
    const dbMod = require(path.join(SERVER_DIR, 'db.js'));
    if (typeof dbMod.purgeOldReports !== 'function') purgeDetail = 'no purgeOldReports() in server/db.js: reports are kept forever';
    else {
      const t = tables.includes('reports') ? 'reports' : tables[0];
      const timeCol = cols.find(c => c.table_name === t && /timestamp/.test(c.data_type)).column_name;
      await db.query(`INSERT INTO "${t}" (id, "${timeCol}", lat, lng, symptoms) VALUES (gen_random_uuid(), date_trunc('hour', now() - interval '45 days'), 1.0, 1.0, ARRAY['cough'])`);
      await dbMod.purgeOldReports();
      const left = (await db.query(`SELECT count(*)::int AS n FROM "${t}" WHERE "${timeCol}" < now() - interval '${dbMod.RETENTION_DAYS || 30} days'`)).rows[0].n;
      purgeOk = left === 0;
      purgeDetail = `${dbMod.RETENTION_DAYS} day limit; a 45-day-old report was ${purgeOk ? 'deleted' : 'NOT deleted'}`;
    }
  } catch (e) { purgeDetail = 'error: ' + e.message; }
  record('B', 'Old reports are deleted automatically', purgeOk, purgeDetail);

  // B10 logs
  const logText = logs.join('');
  const logLeaks = [...CANARY_STRINGS, ...PRECISE_FRAGMENTS, '203.0.113'].filter(s => logText.includes(s));
  record('B', 'Server logs contain no personal data', logLeaks.length === 0,
    logLeaks.length ? 'In logs: ' + [...new Set(logLeaks)].join(', ') : `${logs.length} log line(s) checked`);

  restore();
  if (serverMod && serverMod.server) serverMod.server.close();
}

// ============================================================ report
(async () => {
  partA();
  try { await partB(); } catch (e) { record('B', 'Live test ran to completion', false, e.stack); }

  const pass = results.filter(r => r.pass).length;
  const fail = results.length - pass;
  console.log('\n PRIVACY CHECK — no personal data may be recorded');
  console.log(' ' + '='.repeat(60));
  for (const r of results) {
    console.log(` ${r.pass ? 'PASS' : 'FAIL'}  [${r.part}] ${r.name}`);
    if (r.detail && (!r.pass || process.argv.includes('--verbose'))) console.log('      ' + r.detail);
  }
  console.log(' ' + '='.repeat(60));
  console.log(` ${pass} passed, ${fail} failed  ->  ${fail ? 'NOT SAFE TO SHIP' : 'ALL CLEAR'}\n`);
  process.exit(fail ? 1 : 0);
})();
