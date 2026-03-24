# Data Model

---

## Symptom Report

```json
{
  "id": "uuid",
  "timestamp": "ISO8601",
  "location": {
    "lat": 42.3,
    "lng": -82.9,
    "precision": "coarse"
  },
  "symptoms": ["fever", "cough"],
  "severity": "mild | moderate | severe",
  "duration": "<24h | 1-3d | 4-7d | 7+d"
}