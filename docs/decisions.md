# Product Decisions Log

---

## 2026-03-24

### Decision
No login required for MVP

### Why
Reduce friction and increase reporting speed

### Tradeoff
No user history or personalization initially

---

## 2026-03-24

### Decision
Use coarse location only

### Why
Privacy and trust are core to adoption

### Tradeoff
Less precise geographic insights

---

## 2026-03-24

### Decision
Fixed symptom taxonomy for MVP

### Why
Cleaner data, easier aggregation

### Tradeoff
Less flexibility early on

---

## 2026-03-24

### Decision
Plain-language summaries instead of medical terminology

### Why
Target audience is general public, not clinicians

### Tradeoff
Less clinical precision

---

## 2026-12-14

### Decision
One internet connection can send 3 reports an hour (was 10 per 15 minutes). The public only sees rough counts (5-9, 10-19, 20-49, 50-99, 100+), on the dashboard and the heat map.

### Why
Someone could send 4 fake reports, then watch for the area to appear or a count to tick up, and learn that one real person had reported.

### Tradeoff
People sharing one connection (a school, an office, some mobile networks) share the 3 reports. Numbers are less precise.

### Still open
This makes the trick slower, not impossible. An area still appears at its 5th report, and 4 patient fakes can still get it there. The limit lives only in memory (saving it would mean recording connections), so it resets when the free server sleeps or restarts. Settle this before sharing the link widely. Main option: update public results once a day instead of instantly.

---
