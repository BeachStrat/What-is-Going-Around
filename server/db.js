/*
 * Database: Neon Postgres in production (DATABASE_URL set),
 * or a local PGlite database in .data/ when developing on your own computer.
 *
 * PRIVACY: the reports table is the ONLY data this app keeps. Every column is
 * on the approved list in scripts/privacy-check.js. Adding a column means
 * updating that list on purpose, and saying why.
 */
'use strict';
const path = require('path');

const RETENTION_DAYS = 30; // raw reports are deleted after this many days

function makePool() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const local = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
    // Encryption is set by the `ssl` option below (TLS with a verified certificate),
    // so drop sslmode from the URL. Neon's URLs include sslmode=require, which makes
    // the pg driver print a warning on every start.
    const url = new URL(process.env.DATABASE_URL);
    url.searchParams.delete('sslmode');
    return new Pool({
      connectionString: url.toString(),
      ssl: local ? false : { rejectUnauthorized: true },
      max: 5,
    });
  }
  // Local development only: a real Postgres running inside Node, stored in .data/
  const { PGlite } = require('@electric-sql/pglite');
  const dir = path.join(__dirname, '..', '.data', 'pglite');
  require('fs').mkdirSync(path.dirname(dir), { recursive: true });
  const db = new PGlite(dir);
  return {
    async query(text, params) {
      const r = await db.query(text, params || []);
      return { rows: r.rows, rowCount: r.affectedRows };
    },
  };
}

const pool = makePool();

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reports (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      reported_hour TIMESTAMPTZ NOT NULL DEFAULT date_trunc('hour', now()),
      lat           NUMERIC(4,1) NOT NULL,
      lng           NUMERIC(4,1) NOT NULL,
      symptoms      TEXT[] NOT NULL,
      severity      VARCHAR(10),
      duration      VARCHAR(10)
    )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS reports_hour_idx ON reports (reported_hour)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS reports_cell_idx ON reports (lat, lng)`);
}

async function purgeOldReports() {
  const r = await pool.query(
    `DELETE FROM reports WHERE reported_hour < now() - make_interval(days => $1)`,
    [RETENTION_DAYS]
  );
  return r.rowCount || 0;
}

module.exports = { pool, initDb, purgeOldReports, RETENTION_DAYS };
