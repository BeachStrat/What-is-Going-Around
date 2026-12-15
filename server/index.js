/*
 * What's Going Around? — one server for the web page and the API.
 *
 * PRIVACY RULES THIS FILE FOLLOWS (checked by `npm run privacy-check`):
 *  - Never log requests, bodies, IPs, headers or locations.
 *  - Never store anything except: hour, ~11 km square, symptoms, severity, duration.
 *  - Reject exact coordinates: the phone must round them first.
 *  - Never show the public any group smaller than MIN_GROUP reports.
 *  - Never send exact counts: only rough ones like "5-9", on the list AND the map.
 *  - The spam limiter only ever holds a scrambled (hashed) IP, in memory, for 2 hours at most.
 */
'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { pool, initDb, purgeOldReports } = require('./db');

const PORT = Number(process.env.PORT) || 5000;
const PUBLIC_DIR = path.join(__dirname, '..', 'app', 'public');
const MIN_GROUP = 5;      // smallest number of reports the public may ever see
const COUNT_BANDS = [MIN_GROUP, 10, 20, 50, 100]; // where each rough count starts: 5-9, 10-19, ... 100+
const REPORTS_PER_HOUR = 3; // per internet connection
const AREA_RADIUS = 0.3;  // dashboard area: about ±33 km around the chosen square

const VALID_SYMPTOMS = [
  'fever', 'cough', 'sore_throat', 'runny_nose', 'fatigue',
  'headache', 'body_aches', 'nausea', 'vomiting', 'diarrhea',
];
const VALID_SEVERITIES = ['mild', 'moderate', 'severe'];
const VALID_DURATIONS = ['<24h', '1-3d', '4-7d', '7+d'];
const WINDOW_HOURS = { '24h': 24, '72h': 72, '7d': 168 };

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render's load balancer sits in front of us

// ---- Browser lockdown: the page may only talk to us (and the map images).
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://tile.openstreetmap.org",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; '));
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), interest-cohort=()');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(compression());
app.use(express.json({ limit: '2kb' }));

// ---- Spam limiter. The key is a scrambled IP using a secret that changes on
// every restart, so even the in-memory key can't be turned back into an IP.
const LIMITER_SECRET = crypto.randomBytes(32);
// Cloudflare sits in front of Render and always sets CF-Connecting-IP itself, so a
// visitor can't fake it. Without it, two families behind the same proxy could end up
// sharing one allowance. Used only to make the scrambled key below.
const connectionOf = (req) => String(req.get('cf-connecting-ip') || req.ip);
const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: REPORTS_PER_HOUR,
  // If WE fail (a 5xx error), don't use up the parent's allowance.
  skipFailedRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode < 500,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => crypto.createHmac('sha256', LIMITER_SECRET).update(connectionOf(req)).digest('hex').slice(0, 32),
  message: { error: `To keep results honest, each internet connection can send ${REPORTS_PER_HOUR} reports an hour. Please try again later.` },
});

// ---- helpers
const isCoarse = (v, max) =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max &&
  Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
// Rough counts: the exact number never leaves the server, so nobody can watch it
// tick up by one and learn that a particular person just reported.
const bandStart = n => COUNT_BANDS.filter(b => b <= n).pop();
const roughCount = n => {
  const start = bandStart(n);
  const next = COUNT_BANDS[COUNT_BANDS.indexOf(start) + 1];
  return next ? `${start}-${next - 1}` : `${start}+`;
};
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.post('/api/reports', submitLimiter, wrap(async (req, res) => {
  // Only these five fields are ever read. Anything else sent is ignored.
  const { lat, lng, symptoms, severity, duration } = req.body || {};

  if (!isCoarse(lat, 90) || !isCoarse(lng, 180)) {
    return res.status(400).json({ error: 'Location must be rounded to one decimal place before sending.' });
  }
  if (!Array.isArray(symptoms) || symptoms.length === 0 || symptoms.length > VALID_SYMPTOMS.length ||
      !symptoms.every(s => VALID_SYMPTOMS.includes(s))) {
    return res.status(400).json({ error: 'Please choose symptoms from the list.' });
  }
  if (severity != null && !VALID_SEVERITIES.includes(severity)) {
    return res.status(400).json({ error: 'Invalid severity.' });
  }
  if (duration != null && !VALID_DURATIONS.includes(duration)) {
    return res.status(400).json({ error: 'Invalid duration.' });
  }

  await pool.query(
    `INSERT INTO reports (lat, lng, symptoms, severity, duration) VALUES ($1, $2, $3, $4, $5)`,
    [lat, lng, [...new Set(symptoms)], severity || null, duration || null]
  );
  res.status(201).json({ success: true });
}));

app.get('/api/trends', wrap(async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!isCoarse(lat, 90) || !isCoarse(lng, 180)) {
    return res.status(400).json({ error: 'Location must be rounded to one decimal place.' });
  }
  const timeWindow = WINDOW_HOURS[req.query.window] ? req.query.window : '72h';
  const hours = WINDOW_HOURS[timeWindow];
  const box = [lat - AREA_RADIUS, lat + AREA_RADIUS, lng - AREA_RADIUS, lng + AREA_RADIUS];

  const total = (await pool.query(
    `SELECT count(*)::int AS n FROM reports
      WHERE lat BETWEEN $1 AND $2 AND lng BETWEEN $3 AND $4
        AND reported_hour > now() - make_interval(hours => $5)`,
    [...box, hours]
  )).rows[0].n;

  if (total < MIN_GROUP) {
    return res.json({
      enoughData: false, trends: [], totalReports: null, window: timeWindow,
      summary: 'Not enough reports near you yet to show a trend. Every anonymous report helps your neighbors.',
    });
  }

  const counts = (await pool.query(
    `SELECT s AS symptom,
            count(*) FILTER (WHERE reported_hour >  now() - make_interval(hours => $5))::int AS current,
            count(*) FILTER (WHERE reported_hour <= now() - make_interval(hours => $5))::int AS previous
       FROM reports, unnest(symptoms) AS s
      WHERE lat BETWEEN $1 AND $2 AND lng BETWEEN $3 AND $4
        AND reported_hour > now() - make_interval(hours => $5 * 2)
      GROUP BY s`,
    [...box, hours]
  )).rows;

  const trends = counts
    .filter(r => r.current >= MIN_GROUP)
    // Sort by rough count, then by a fixed order. Sorting by exact count would give it away.
    .sort((a, b) => bandStart(b.current) - bandStart(a.current) ||
      VALID_SYMPTOMS.indexOf(a.symptom) - VALID_SYMPTOMS.indexOf(b.symptom))
    .map(r => ({ symptom: r.symptom, count: roughCount(r.current), direction: direction(r.current, r.previous) }));

  const roughTotal = roughCount(total);
  res.json({ enoughData: true, trends, totalReports: roughTotal, window: timeWindow, summary: summarize(trends, timeWindow, roughTotal) });
}));

app.get('/api/heatmap', wrap(async (req, res) => {
  const timeWindow = WINDOW_HOURS[req.query.window] ? req.query.window : '72h';
  const symptom = VALID_SYMPTOMS.includes(req.query.symptom) ? req.query.symptom : null;

  const rows = (await pool.query(
    `SELECT lat, lng,
            sum(CASE severity WHEN 'severe' THEN 2.0 WHEN 'moderate' THEN 1.5 ELSE 1.0 END *
                CASE duration WHEN '7+d' THEN 2.0 WHEN '4-7d' THEN 1.6 WHEN '1-3d' THEN 1.3 ELSE 1.0 END) AS weight
       FROM reports
      WHERE reported_hour > now() - make_interval(hours => $1)
        AND ($2::text IS NULL OR $2::text = ANY(symptoms))
      GROUP BY lat, lng
     HAVING count(*) >= $3`,
    [WINDOW_HOURS[timeWindow], symptom, MIN_GROUP]
  )).rows;

  res.json({
    minGroup: MIN_GROUP,
    points: rows.map(r => ({ lat: Number(r.lat), lng: Number(r.lng), weight: bandStart(Number(r.weight)) })), // rough, like the counts
  });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---- Web page + map library (served from here, not from an outside website)
const vendorDir = pkg => path.join(path.dirname(require.resolve(`${pkg}/package.json`)), 'dist');
app.use('/vendor/leaflet', express.static(vendorDir('leaflet')));
app.use('/vendor/leaflet-heat', express.static(vendorDir('leaflet.heat')));
app.use(express.static(PUBLIC_DIR));
app.get('*', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

// ---- Errors: log only a short code, never the request or the data in it.
app.use((err, req, res, next) => {
  const tooBig = err && err.type === 'entity.too.large';
  const badJson = err && err.type === 'entity.parse.failed';
  if (!tooBig && !badJson) console.error('API error:', (err && err.code) || 'unknown');
  res.status(tooBig ? 413 : badJson ? 400 : 500).json({ error: tooBig || badJson ? 'Bad request.' : 'Something went wrong.' });
});

// ---- trend helpers
function direction(current, previous) {
  if (current >= previous * 1.25 && current - previous >= 3) return 'rising';
  if (current <= previous * 0.75 && previous - current >= 3) return 'decreasing';
  return 'stable';
}

function summarize(trends, timeWindow, roughTotal) {
  const when = { '24h': 'the past 24 hours', '72h': 'the past 3 days', '7d': 'the past week' }[timeWindow];
  const label = s => s.replace(/_/g, ' ');
  const join = names => names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const rising = trends.filter(t => t.direction === 'rising').slice(0, 3).map(t => label(t.symptom));
  if (rising.length) {
    return `${cap(join(rising))} ${rising.length === 1 ? 'is' : 'are'} increasing near you over ${when}.`;
  }
  if (trends.length) {
    return `The most reported symptoms near you over ${when}: ${join(trends.slice(0, 3).map(t => label(t.symptom)))}.`;
  }
  return `${roughTotal} reports near you over ${when}, but no single symptom stands out yet.`;
}

// ---- start
const handle = { app, server: null };
handle.ready = initDb()
  .then(() => purgeOldReports())
  .then(() => {
    handle.server = app.listen(PORT, () => {
      if (process.env.NODE_ENV !== 'test') console.log(`What's Going Around running on port ${PORT}`);
    });
    setInterval(() => purgeOldReports().catch(() => console.error('Purge failed')), 60 * 60 * 1000).unref();
  })
  // Startup errors come from setup, never from a visitor's request, so the message is safe to show.
  .catch((err) => { console.error('Database setup failed:', err && err.message); process.exit(1); });

module.exports = handle;
