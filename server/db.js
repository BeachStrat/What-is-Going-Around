const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reports (
      id UUID PRIMARY KEY,
      timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      lat DECIMAL(6,2) NOT NULL,
      lng DECIMAL(6,2) NOT NULL,
      symptoms TEXT[] NOT NULL,
      severity VARCHAR(20),
      duration VARCHAR(20)
    )
  `);
  console.log('Database initialized');
}

module.exports = { pool, initDb };
