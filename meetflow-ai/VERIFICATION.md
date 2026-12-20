# Verification

## Phase 1 — Foundation
FastAPI imports, authentication, profile changes, password rotation and PostgreSQL migration smoke tests passed. The PostgreSQL smoke test used a disposable local cluster.

## Phase 2 — Capture
API tests verified consent enforcement, audio signature validation and real WAV decoding. Browser checks covered the dashboard and upload form. Physical microphone permission and recording still require testing on the target browser and device.

## Phase 3 — Transcription
The live Whisper test passed using the included public JFK speech recording. Speaker diarization is optional and was not exercised in this environment.

## Phase 4 — Analysis
Provider request formatting, structured parsing, missing-key handling and evidence validation passed with controlled HTTP responses. Hosted provider credentials were unavailable. See the live-provider test in `backend/tests/test_live_provider.py`.

## Phase 5 — Tasks and reports
API tests passed for task persistence, linked deletion, PDF export, checkpoint reuse and retry. The deterministic workflow tests substitute AI outputs while decoding real audio.

## Phase 6 — Workspace views
The frontend production build passed. Calendar and analytics use persisted task and meeting data.

## Phase 7 — Usability
Three frontend component tests passed. Browser review covered sign-in, overview navigation and the upload form. The interface includes keyboard controls, visible focus, consent, error feedback, reduced motion and discard confirmation. A full WCAG audit remains outstanding.

## Phase 8 — Packaging
Docker Compose, migrations and setup documentation are included. Docker itself was unavailable during verification. Validate the container build and your configured provider before deployment.

## Live verification — 2026-12-20

- Backend: 21 tests passed with live Whisper and hosted provider workflow enabled.
- Groq, OpenRouter and Gemini each returned a valid structured summary and an action from a short synthetic transcript.
- A simulated Groq HTTP 429 followed by a real OpenRouter request successfully produced an action.
- Updated unavailable model IDs in the local configuration. Restart the API after changing environment variables.
- Frontend: 3 tests passed and the production build succeeded. The build reports a large JavaScript chunk warning.
- Fresh local PostgreSQL migrations, authentication, meeting and task persistence, and cascade deletion passed.
- Browser landing page and navigation were checked. Physical microphone capture and a full accessibility audit remain unverified.
- Speaker diarization remains disabled until configured. Docker was unavailable for a container build test.
