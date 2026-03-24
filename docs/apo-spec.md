# API Spec (MVP)

---

## POST /report

Submit anonymous symptom report

### Body
- symptoms: string[]
- severity: string (optional)
- duration: string (optional)
- location: { lat, lng }

### Response
- status: success | error

---

## GET /trends

Get local trends

### Query
- lat
- lng
- range (24h | 72h | 7d)

### Response
- topSymptoms
- trend direction
- summary