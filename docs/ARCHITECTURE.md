# Proposed Production Architecture

```text
Browser / Mobile Web
        |
        v
React or Next.js Frontend
        |
        v
FastAPI Backend / API Gateway
        |
        +--------------------+
        |                    |
        v                    v
AQI Data Adapter       Weather Data Adapter
(CPCB / OpenAQ)        (weather provider)
        |                    |
        +----------+---------+
                   |
                   v
          Data Validation Layer
                   |
                   v
            Recommendation Service
                   |
          +--------+---------+
          |        |         |
          v        v         v
       AQI/Safety Lifestyle Mobility
        rules    profile    rules
          |        |         |
          +--------+---------+
                   |
                   v
          LLM / Agent Orchestrator
          (optional LangGraph)
                   |
                   v
          Safety & Output Validation
                   |
                   v
        Personalized Plan + Explanation
                   |
          +--------+---------+
          |                  |
          v                  v
    Firestore/Postgres   Impact Calculator
          |                  |
          +--------+---------+
                   |
                   v
             User Dashboard
```

## Design principles
- Keep AQI interpretation and emissions arithmetic deterministic and testable.
- Use the language model for explanations, dialogue, and preference-aware wording—not to invent measurements.
- Store API credentials only on the server.
- Attach source, timestamp, pollutant units, and station metadata to external readings.
- Provide graceful fallback behavior when upstream data is stale or unavailable.
- Validate generated advice against safety rules before showing it.

## Suggested modules
- `aqi_service`: retrieves and normalizes AQI/pollutant observations.
- `weather_service`: retrieves weather context.
- `profile_service`: stores household and commute preferences.
- `recommendation_service`: builds rule-grounded recommendations.
- `llm_service`: generates natural-language explanations.
- `impact_calculator`: calculates clearly labelled estimates.
- `safety_validator`: blocks unsupported or unsafe claims.
