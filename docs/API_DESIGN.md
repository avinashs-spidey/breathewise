# Suggested API Design

All endpoints below are proposed contracts; they are not implemented in the static prototype.

## `GET /api/v1/air-quality?city=Chennai`
Returns normalized air-quality observations.

Example response:
```json
{
  "location": "Chennai",
  "aqi": 82,
  "aqi_standard": "provider-defined",
  "pollutants": {
    "pm25": {"value": 24.1, "unit": "µg/m³"},
    "pm10": {"value": 49.0, "unit": "µg/m³"}
  },
  "source": "configured-provider",
  "observed_at": "2026-11-25T08:00:00+05:30",
  "is_stale": false
}
```

## `POST /api/v1/profile`
Stores user-selected household and lifestyle preferences.

Request:
```json
{
  "household_type": "family_with_children",
  "commute_mode": "public_transport",
  "city": "Chennai"
}
```

## `POST /api/v1/routines`
Generates a daily plan using validated AQI/weather data and the user's profile.

Request:
```json
{
  "city": "Chennai",
  "household_type": "family_with_children",
  "commute_mode": "public_transport"
}
```

## `POST /api/v1/assistant/chat`
Accepts a user question and relevant validated context. The backend should apply safety checks before returning generated content.

Request:
```json
{
  "message": "How can I improve indoor air quality?",
  "city": "Chennai"
}
```

## `POST /api/v1/impact/actions`
Logs a user action with enough detail to estimate avoided emissions.

Request:
```json
{
  "action_type": "shared_trip",
  "distance_km": 8,
  "passengers": 2,
  "baseline_mode": "solo_petrol_car"
}
```

## `GET /api/v1/impact/summary`
Returns logged actions and estimates with methodology, assumptions, and uncertainty.

## API implementation notes
- Validate all inputs and units.
- Rate-limit assistant endpoints.
- Never expose provider or LLM API keys in frontend code.
- Keep personal profile data minimal and protected.
- Return source and timestamp metadata with environmental observations.
