# What's Going Around?

Privacy-first, anonymous local illness trend tracking.
"Is this just me, or is something going around?"

## Status
Working prototype, being prepared for a small pilot. Hosting: Render (app) + Neon (Postgres).

## The privacy rule
**No personal data, in any way, can be recorded.** Run the privacy check before AND after every change:

```
npm run privacy-check
```

It scans the code, then starts the real server against a throwaway database and tries to make it record names, emails, IPs, exact GPS, cookies and free text. It dumps every table and every log line to confirm nothing got through. Exit code 0 means all clear.

What the app keeps: symptoms (from a fixed list), optional severity and duration, a ~11 km square, and the hour. Reports are deleted after 30 days. Areas with fewer than 5 reports are never shown, and counts are only ever rough ("5-9 reports"). One internet connection can send 3 reports an hour. Details: `app/public/privacy.html`.

If a change adds a field, endpoint, log line or outside service, extend `scripts/privacy-check.js` (and `privacy/allowed-external.json` for any new outside site, with the reason).

## Run it on your computer
```
npm install
npm start          # http://localhost:5000 (uses a local database in .data/)
```

## Deploy (Render + Neon)
- Render Web Service connected to this repo. Build: `npm install`. Start: `npm start`.
- Environment variable `DATABASE_URL` = the Neon connection string.

## Structure
- `server/`: Express API and web server (`index.js`), database (`db.js`)
- `app/public/`: the web page (HTML/CSS/JS), privacy page, on-device ZIP table
- `scripts/privacy-check.js`: the privacy check
- `scripts/build-zip-table.js`: regenerates `app/public/zip-areas.json`
- `docs/`, `PRD.md`: product docs
