# Development Roadmap

## Phase 1 — Prototype (included)
- Single-file responsive UI.
- Demo city selector and simulated pollutant readings.
- Local routine generation and assistant demo responses.
- Indoor checklist and illustrative impact tracker.

## Phase 2 — Frontend engineering
- Split the single-file prototype into reusable React components.
- Add routing, form validation, accessibility checks, and loading/error states.
- Add tests for navigation, routine generation, and checklist interactions.

## Phase 3 — Live data
- Integrate a trusted AQI source and weather provider.
- Normalize units and AQI standards.
- Show monitoring station, observation timestamp, and data freshness.
- Handle missing, stale, or conflicting observations.

## Phase 4 — GenAI
- Connect an LLM through a backend service.
- Supply only validated environmental context to the model.
- Use structured outputs for routine recommendations.
- Add a safety validator and fallback responses.
- Consider LangGraph only if multi-step agent orchestration is genuinely needed.

## Phase 5 — Accounts and persistence
- Add authentication and consent.
- Store household preferences and action logs.
- Add data deletion/export controls and access rules.

## Phase 6 — Evaluation and deployment
- Test recommendations against expert-reviewed scenarios.
- Evaluate factuality, safety, latency, and failure handling.
- Deploy frontend and backend separately.
- Monitor errors, provider availability, and model usage.
