# BreatheWise — Clean Air Intelligence (AI-Powered)

A self-contained web application and zero-dependency Node.js backend that helps families explore air-quality-aware routines, indoor air practices, sustainable choices, user authentication, and an AI assistant powered by the **Google Gemini API** (with automatic local fallback when no API key is configured).

## Quick start

1. **Configure environment (optional for live LLM responses):**
   Copy `.env.example` to `.env` and set your `GEMINI_API_KEY` (and optional `SESSION_SECRET`):
   ```bash
   copy .env.example .env
   ```
   If `GEMINI_API_KEY` is omitted, the assistant automatically runs in **local fallback mode** using context-aware rule-based guidance.

2. **Start the server (requires Node.js 20+):**
   ```bash
   node server.mjs
   ```
   Then open `http://127.0.0.1:4173` in Chrome, Edge, or Firefox. Unauthenticated visitors are redirected to `/login`.

3. **Sign in or create an account:**
   - Use the **Create account** tab on `/login` to register a new user, or
   - Click **Use demo account** (`demo@breathewise.local` / `BreatheWise123!`).

4. **Run tests:**
   ```bash
   node --test tests/*.test.mjs
   ```

## What's included

- `server.mjs` — Node.js HTTP server serving the login page, dashboard, session gating, and API endpoints (`/api/v1/auth/*`, `/api/v1/health`, `/api/v1/air-quality`, `/api/v1/assistant/chat`).
- `login.html` — Sign in and Create account page with password visibility toggle and one-click demo access.
- `index.html` — Responsive single-page dashboard connected to the backend API and user session.
- `src/authService.mjs` — Scrypt password hashing, HMAC-signed `HttpOnly` session cookies, and local JSON user store (`data/users.json`).
- `src/config.mjs` — `.env` loader and runtime configuration.
- `src/airQualityService.mjs` — Normalized demo air-quality dataset and metadata.
- `src/llmService.mjs` — Google Gemini API integration with conversation history, city/household context grounding, and deterministic fallback.
- `src/safetyValidator.mjs` — Input validation and output safety guardrails.
- `tests/assistant.test.mjs` — Unit and HTTP handler integration tests.
- `docs/` — Architecture, API contracts, roadmap, and safety/data guidelines.

## Important prototype limitations

- AQI, PM2.5, PM10, NO2, and weather values remain illustrative demo data.
- The AI assistant grounds responses in the demo city/household/checklist context and includes safety guardrails, but is not a medical device.
- The impact figures are illustrative estimates, not measured emissions reductions.

Do not use the demo readings to make health or travel decisions. Check current official air-quality advisories and monitoring sources.
