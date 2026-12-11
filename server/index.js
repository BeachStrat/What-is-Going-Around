const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const { pool, initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 8000;

app.use(cors());
app.use(express.json());

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many submissions, please try again later.' }
});

const VALID_SYMPTOMS = [
  'fever', 'cough', 'sore_throat', 'runny_nose', 'fatigue',
  'headache', 'body_aches', 'nausea', 'vomiting', 'diarrhea'
];
const VALID_SEVERITIES = ['mild', 'moderate', 'severe'];
const VALID_DURATIONS = ['<24h', '1-3d', '4-7d', '7+d'];

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/reports', submitLimiter, async (req, res) => {
  const { lat, lng, symptoms, severity, duration } = req.body;

  if (!lat || !lng || !symptoms || !Array.isArray(symptoms) || symptoms.length === 0) {
    return res.status(400).json({ error: 'Missing required fields: lat, lng, symptoms' });
  }

  const invalidSymptoms = symptoms.filter(s => !VALID_SYMPTOMS.includes(s));
  if (invalidSymptoms.length > 0) {
    return res.status(400).json({ error: `Invalid symptoms: ${invalidSymptoms.join(', ')}` });
  }
  if (severity && !VALID_SEVERITIES.includes(severity)) {
    return res.status(400).json({ error: 'Invalid severity' });
  }
  if (duration && !VALID_DURATIONS.includes(duration)) {
    return res.status(400).json({ error: 'Invalid duration' });
  }

  const roundedLat = Math.round(lat * 10) / 10;
  const roundedLng = Math.round(lng * 10) / 10;

  const id = uuidv4();
  await pool.query(
    `INSERT INTO reports (id, lat, lng, symptoms, severity, duration)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, roundedLat, roundedLng, symptoms, severity || null, duration || null]
  );

  res.json({ success: true, id });
});

app.get('/api/trends', async (req, res) => {
  const { lat, lng, window: timeWindow = '72h' } = req.query;

  if (!lat || !lng) {
    return res.status(400).json({ error: 'Missing lat and lng' });
  }

  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);
  const radius = 1.0;

  const windowHours = { '24h': 24, '72h': 72, '7d': 168 }[timeWindow] || 72;
  const prevWindowHours = windowHours * 2;

  const [currentResult, previousResult] = await Promise.all([
    pool.query(
      `SELECT unnest(symptoms) as symptom, COUNT(*) as count
       FROM reports
       WHERE lat BETWEEN $1 AND $2
         AND lng BETWEEN $3 AND $4
         AND timestamp > NOW() - INTERVAL '${windowHours} hours'
       GROUP BY symptom
       ORDER BY count DESC`,
      [parsedLat - radius, parsedLat + radius, parsedLng - radius, parsedLng + radius]
    ),
    pool.query(
      `SELECT unnest(symptoms) as symptom, COUNT(*) as count
       FROM reports
       WHERE lat BETWEEN $1 AND $2
         AND lng BETWEEN $3 AND $4
         AND timestamp > NOW() - INTERVAL '${prevWindowHours} hours'
         AND timestamp <= NOW() - INTERVAL '${windowHours} hours'
       GROUP BY symptom`,
      [parsedLat - radius, parsedLat + radius, parsedLng - radius, parsedLng + radius]
    )
  ]);

  const prevMap = {};
  for (const row of previousResult.rows) {
    prevMap[row.symptom] = parseInt(row.count);
  }

  const trends = currentResult.rows.map(row => {
    const current = parseInt(row.count);
    const prev = prevMap[row.symptom] || 0;
    let direction = 'stable';
    if (prev === 0 && current > 0) direction = 'rising';
    else if (current > prev * 1.2) direction = 'rising';
    else if (current < prev * 0.8) direction = 'decreasing';
    return { symptom: row.symptom, count: current, direction };
  });

  const totalReports = (await pool.query(
    `SELECT COUNT(*) as count FROM reports
     WHERE lat BETWEEN $1 AND $2
       AND lng BETWEEN $3 AND $4
       AND timestamp > NOW() - INTERVAL '${windowHours} hours'`,
    [parsedLat - radius, parsedLat + radius, parsedLng - radius, parsedLng + radius]
  )).rows[0].count;

  const summary = generateSummary(trends, timeWindow, parseInt(totalReports));

  res.json({ trends, summary, totalReports: parseInt(totalReports), window: timeWindow });
});

app.get('/api/heatmap', async (req, res) => {
  const { symptom, window: timeWindow = '72h' } = req.query;

  const windowHours = { '24h': 24, '72h': 72, '7d': 168 }[timeWindow] || 72;

  const severityWeight = `
    CASE severity
      WHEN 'severe' THEN 2.0
      WHEN 'moderate' THEN 1.5
      ELSE 1.0
    END
  `;

  const durationWeight = `
    CASE duration
      WHEN '7+d' THEN 2.0
      WHEN '4-7d' THEN 1.6
      WHEN '1-3d' THEN 1.3
      ELSE 1.0
    END
  `;

  let query;
  let params;

  if (symptom && VALID_SYMPTOMS.includes(symptom)) {
    query = `
      SELECT lat, lng,
             SUM((${severityWeight}) * (${durationWeight})) AS weight
      FROM reports
      WHERE timestamp > NOW() - INTERVAL '${windowHours} hours'
        AND $1 = ANY(symptoms)
      GROUP BY lat, lng
    `;
    params = [symptom];
  } else {
    query = `
      SELECT lat, lng,
             SUM((${severityWeight}) * (${durationWeight})) AS weight
      FROM reports
      WHERE timestamp > NOW() - INTERVAL '${windowHours} hours'
      GROUP BY lat, lng
    `;
    params = [];
  }

  const result = await pool.query(query, params);

  const points = result.rows.map(row => ({
    lat: parseFloat(row.lat),
    lng: parseFloat(row.lng),
    weight: parseFloat(row.weight)
  }));

  res.json({ points });
});

function generateSummary(trends, timeWindow, totalReports) {
  if (totalReports === 0) {
    return 'No illness reports in your area recently. That\'s a good sign!';
  }

  const windowLabel = { '24h': 'the past 24 hours', '72h': 'the past 3 days', '7d': 'the past week' }[timeWindow] || 'recently';
  const risingSymptoms = trends.filter(t => t.direction === 'rising').slice(0, 3);
  const topSymptoms = trends.slice(0, 3);

  const symptomLabel = (s) => s.replace(/_/g, ' ');

  if (risingSymptoms.length > 0) {
    const names = risingSymptoms.map(t => symptomLabel(t.symptom)).join(' and ');
    return `${names.charAt(0).toUpperCase() + names.slice(1)} ${risingSymptoms.length === 1 ? 'is' : 'are'} increasing in your area over ${windowLabel}. ${totalReports} report${totalReports === 1 ? '' : 's'} submitted.`;
  } else if (topSymptoms.length > 0) {
    const names = topSymptoms.map(t => symptomLabel(t.symptom)).join(', ');
    return `The most reported symptoms in your area over ${windowLabel} are ${names}. ${totalReports} report${totalReports === 1 ? '' : 's'} submitted.`;
  }

  return `${totalReports} illness report${totalReports === 1 ? '' : 's'} in your area over ${windowLabel}.`;
}

initDb().then(() => {
  app.listen(PORT, 'localhost', () => {
    console.log(`API server running on http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
