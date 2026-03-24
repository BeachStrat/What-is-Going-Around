# Product Requirements Document (PRD)
## What’s Going Around?

---

## 1. Overview

**What’s Going Around?** is a privacy-first, anonymous illness tracking app that helps people understand what illnesses are currently spreading in their local area.

The product answers a simple, high-value question:

> “Is this just me, or is something going around?”

---

## 2. Problem Statement

People frequently experience symptoms and have no easy way to determine:
- if others nearby are experiencing similar symptoms
- if an illness is spreading locally
- whether their situation is isolated or part of a trend

Existing solutions:
- are too slow (news, official reports)
- too complex (medical platforms)
- or not localized enough

---

## 3. Goals

### Primary Goals
- Provide real-time awareness of local illness trends
- Enable fast, anonymous symptom reporting
- Deliver clear, simple insights for everyday users
- Build trust through strict privacy practices

### Secondary Goals
- Detect early signals of spreading illness
- Help families make better daily decisions
- Encourage repeat usage during illness events

---

## 4. Non-Goals (MVP)

- No medical diagnosis
- No user health history tracking
- No social features
- No detailed personal profiles
- No precise GPS tracking
- No accounts required

---

## 5. Target Users

### Primary: Parents
- Want to know what is going around at school/daycare
- Need fast answers with minimal effort
- Highly sensitive to privacy

### Secondary: General Adults
- Experiencing symptoms
- Want to validate if others are seeing the same

### Tertiary: Health-Conscious Users
- Interested in trends and prevention

---

## 6. Core Value Proposition

- **Anonymous** → no login required
- **Fast** → submit symptoms in under 10 seconds
- **Local** → relevant to your area
- **Clear** → simple summaries, no clutter

---

## 7. User Experience Principles

- “Grandparent simple”
- Minimal taps
- No friction to submit
- Plain language (not medical jargon)
- Useful within seconds

---

## 8. Key Features (MVP)

### 8.1 Symptom Reporting

Users can:
- select one or more symptoms
- optionally select severity
- optionally select duration
- submit anonymously

#### Requirements
- completion time <10 seconds
- mobile-first design
- no login required

---

### 8.2 Symptom Taxonomy

#### Core Symptoms
- Fever
- Cough
- Sore throat
- Runny nose
- Fatigue
- Headache
- Body aches
- Nausea
- Vomiting
- Diarrhea

#### Severity
- Mild
- Moderate
- Severe

#### Duration
- <24 hours
- 1–3 days
- 4–7 days
- 7+ days

---

### 8.3 Local Trend Dashboard

Displays:
- top symptoms in area
- trend direction (rising / stable / decreasing)
- recent activity (24h / 72h / 7d)

#### Example Output
- Fever — Rising
- Cough — High
- Stomach symptoms — Increasing

---

### 8.4 Plain-Language Summary

System generates a simple explanation:

Example:
> “Fever and cough are increasing in your area over the past 48 hours.”

#### Requirements
- easy to understand
- no medical claims
- based on actual data

---

### 8.5 Coarse Location Handling

- location is captured but not precise
- stored as rounded or bucketed data
- no exact GPS retained

---

## 9. Privacy Requirements (Critical)

### Must-Haves
- no personal identifiers
- no accounts required
- no exact location storage
- no device tracking beyond minimal session handling

### Data Collected
- symptoms
- timestamp
- coarse location
- optional severity/duration

### Data Not Collected
- name
- email
- phone number
- exact address
- exact GPS

---

## 10. Data Model (MVP)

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
  "severity": "moderate",
  "duration": "1-3d"
}

11. Aggregation Logic

System computes:
	•	symptom frequency by region
	•	rolling time windows (24h / 72h / 7d)
	•	trend direction

Example Logic
trend = (current_window - previous_window) / previous_window

Output simplified to:
	•	Rising
	•	Stable
	•	Decreasing

⸻

12. AI / Summary Layer (MVP)

Inputs:
	•	aggregated symptom data
	•	location
	•	time window

Output:
	•	short, plain-language summary

Constraints:
	•	no diagnosis
	•	no speculation beyond data
	•	no alarming language

⸻

13. Technical Requirements

Frontend
	•	mobile-first web app (PWA)
	•	simple UI
	•	fast load time

Backend
	•	API for report submission
	•	aggregation service
	•	validation layer

Database
	•	supports time-based queries
	•	supports location grouping
	•	no personal data stored

⸻

14. Success Metrics

Product
	•	time to submit (<10 seconds)
	•	daily reports per user
	•	repeat usage

Data
	•	reports per region
	•	signal clarity (low noise)

UX
	•	dashboard clarity
	•	summary usefulness

⸻

15. Risks

Low Data Volume
	•	weak trends early

Mitigation:
	•	start with local pilot
	•	seed initial usage

⸻

False / Bad Data
	•	inaccurate reporting

Mitigation:
	•	rate limiting
	•	anomaly filtering

⸻

Privacy Concerns
	•	user hesitation

Mitigation:
	•	clear messaging
	•	minimal data collection

⸻

16. Launch Strategy

Phase 1
	•	small local rollout
	•	friends/family testing
	•	validate usefulness

Phase 2
	•	expand to communities
	•	parent groups
	•	schools

Phase 3
	•	broader awareness
	•	shareable insights

⸻

17. MVP Definition (Cut Line)

MVP is complete when:
	•	user can submit symptoms anonymously
	•	reports are stored without identity
	•	trends display locally
	•	summary explains trends clearly
	•	privacy approach is transparent

Everything else is secondary.

⸻

18. Product Philosophy

If it’s not fast, it won’t be used.

If it’s not trusted, it won’t be used.

If it’s not useful immediately, it won’t be used.

