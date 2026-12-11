#!/usr/bin/env node
/*
 * Builds app/public/zip-areas.json: every US ZIP code mapped to a ~11 km square
 * (latitude/longitude rounded to 1 decimal place).
 *
 * Why: the phone looks up the ZIP itself, so the ZIP a parent types is never
 * sent to us or to any outside website.
 *
 * Format: { "42.3,-83.1": "4820148202...", ... }  (each ZIP is 5 characters)
 * Run:    npm run build:zips   (only needed if the zipcodes package is updated)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { codes } = require('zipcodes');

const cells = {};
let count = 0;
for (const zip of Object.keys(codes).sort()) {
  const c = codes[zip];
  if (c.country !== 'US' || !/^\d{5}$/.test(zip)) continue;
  const lat = Math.round(Number(c.latitude) * 10) / 10;
  const lng = Math.round(Number(c.longitude) * 10) / 10;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  const key = `${lat},${lng}`;
  cells[key] = (cells[key] || '') + zip;
  count++;
}
const out = path.join(__dirname, '..', 'app', 'public', 'zip-areas.json');
fs.writeFileSync(out, JSON.stringify(cells));
console.log(`Wrote ${count} ZIP codes in ${Object.keys(cells).length} areas -> ${path.relative(process.cwd(), out)} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
