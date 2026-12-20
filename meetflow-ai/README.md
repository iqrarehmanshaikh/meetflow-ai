# MeetFlow AI

*Turn Every Meeting Into Meaningful Action*

MeetFlow AI is a meeting workspace for recording or uploading audio, transcribing speech with Whisper, reviewing AI-generated reports and managing linked tasks. The interface shows real processing stages and lets users edit results, retry failures and delete meetings.

## Architecture

- React, TypeScript and Vite provide the responsive interface. TanStack Query manages server state, React Hook Form and Zod validate authentication forms, and dnd-kit supports task movement. Framer Motion handles restrained page transitions.
- FastAPI exposes authenticated REST endpoints. SQLAlchemy and Alembic manage the PostgreSQL schema. SQLite is available for local development and tests.
- A LangGraph workflow coordinates audio decoding, faster-whisper transcription, optional speaker diarization, structured analysis and persistence. The server uses the bundled FFmpeg executable from imageio-ffmpeg.
- Groq, Gemini, OpenRouter and an optional local OpenAI-compatible server are configurable through the server environment. One structured analysis is used for summaries, decisions and actions. Long transcripts are analyzed in sections and consolidated.
- Processing runs in a bounded, in-process thread pool. Stage checkpoints are persisted in the database. Interrupted jobs can be retried after a restart. Run one API process per database with this worker implementation. A distributed deployment needs a durable external job queue and worker leasing.

## Quick start with Docker

Requirements are Docker with Compose, a provider API key and enough disk space for images and Whisper models.

1. Copy `.env.example` to `.env`.
2. Replace `POSTGRES_PASSWORD` and `JWT_SECRET` with different random values. Use a URL-safe hexadecimal password for the Compose database URL. Set `AI_PROVIDER` and the corresponding API key.
3. Run `docker compose up --build`.
4. Open http://localhost:8080. Create an account, then record or upload a meeting.

The API runs migrations at startup. PostgreSQL and audio files use named volumes. Whisper downloads its configured model on first use. Microphone access requires localhost or HTTPS and browser permission. Configure TLS and the public URL for any internet-facing deployment.

## Local development

Requirements are Python 3.12, Node.js 20 or newer, npm and PostgreSQL if using the production database. An initial Whisper model download requires internet access and disk space.

From the project root in PowerShell:

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
Copy-Item .env.example .env
~~~

Edit `.env`. For a quick local SQLite run set `DATABASE_URL=sqlite:///./meetflow.db`. For PostgreSQL, create a database and set the connection string to `postgresql+psycopg://USER:PASSWORD@localhost:5432/DB`. Set a random `JWT_SECRET` of at least 32 characters and configure one AI provider. Generate a secret with `python -c "import secrets; print(secrets.token_hex(32))"`.

~~~powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000
~~~

In a second terminal

~~~powershell
Set-Location frontend
npm ci --legacy-peer-deps
npm run dev
~~~

Open http://localhost:5173. Vite proxies API requests to port 8000. The API documentation is at http://localhost:8000/docs. Development mode can create the schema automatically, but migrations are the supported way to evolve it. Production mode requires a stable JWT secret and an already migrated database.

## Meeting workflow

1. Enter a meeting title and optionally participants, language, type and notes. Confirm that everyone has consented to recording and external AI analysis.
2. Record with the browser microphone or select an MP3, WAV, M4A or WebM file. Recording can be paused, resumed or discarded. Uploads show progress and can be canceled.
3. Follow the processing stages. If a stage fails, review the error and retry. Completed stages are reused.
4. Review the report, edit its summaries, search the transcript and manage linked tasks. Download a PDF or JSON report. Task owners and deadlines can be corrected manually.

The server validates audio signatures and limits file size. Audio is stored outside the public frontend and served only after an ownership check. User records, meetings, tasks and exports are scoped to the signed-in account. Deleting a meeting removes its linked records and audio. Disable audio retention in Settings to remove original audio after successful processing. Transcripts and reports remain available.

## AI configuration

Set `AI_PROVIDER` to `groq`, `gemini` or `openrouter` and set the matching API key in the server environment. Model IDs can be changed with the corresponding environment variables. Keys never need to be placed in the frontend. Provider availability, quotas and model IDs depend on your account. Missing keys or provider errors leave the job in a failed state with a retry option.

Whisper runs locally using `WHISPER_MODEL`, `WHISPER_DEVICE` and `WHISPER_COMPUTE_TYPE`. Audio is normalized to mono 16 kHz and transcribed in bounded chunks with timestamp offsets. The default CPU configuration uses `base` and `int8`.

Speaker diarization is optional. Install `backend/requirements-diarization.txt`, accept the model access terms for `pyannote/speaker-diarization-3.1`, set `HF_TOKEN` and enable `DIARIZATION_ENABLED=true`. Diarization labels are anonymous until a user confirms a name. Without this configuration, the stage is explicitly skipped. Whisper alone does not establish speaker identity.

The analysis requires verbatim evidence for decisions and tasks. Unsupported evidence is discarded. Owners must match a supplied participant and appear in the evidence. Explicit dates and a limited set of English relative expressions are resolved against the meeting date. Relative dates are flagged for review. Missing information stays unassigned or unspecified. Users should review AI output before relying on it.

### Optional local inference

Set `AI_PROVIDER=local`, `LOCAL_AI_URL` to the full chat completions endpoint and `LOCAL_AI_MODEL` to its model alias. Set `LOCAL_AI_KEY` only if the server requires one. For example, run a llama.cpp server with a compatible instruction model and the alias `local-model` on port 8081. The model must support JSON responses. For a local llama.cpp executable, an example invocation is

~~~powershell
llama-server -m C:\models\instruct.gguf --alias local-model --host 127.0.0.1 --port 8081 -c 8192
~~~

Use an instruction-tuned model with a suitable context window. Keep the inference server private. In Docker, use a reachable private host address instead of the container's loopback address.

## Password reset

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` and `PUBLIC_URL` to enable reset emails. SMTP uses STARTTLS. Without mail configuration, the reset endpoint explains that email is unavailable. Password changes invalidate previously issued access tokens.

## Verification

~~~powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
Set-Location frontend
npm test
npm run build
~~~

The repeatable API tests cover authentication, isolation, file validation, real audio decoding, task persistence, export, checkpoints and retries. They substitute AI outputs for deterministic workflow tests. To run actual Whisper against the included public speech fixture, set `MEETFLOW_LIVE_WHISPER=1` before running pytest. To run the full pipeline against a configured provider, also set `MEETFLOW_LIVE_PROVIDER=1`. The latter sends the public fixture transcript to the selected provider and may incur API charges.

The speech fixture is derived from the public [Whisper JFK test recording](https://github.com/openai/whisper/blob/main/tests/jfk.flac), converted to 16 kHz mono WAV. The PostgreSQL smoke test can be run against a disposable migrated database with `python -m backend.tests.postgres_smoke`.

## Deployment notes

For production, use HTTPS, strong secrets, a managed PostgreSQL service, private storage with backups and an explicit retention policy. Restrict database and API network access. The included rate limiter is in-process and should be replaced with a shared gateway limiter for multiple instances. The current worker is designed for a single API process. Add monitoring, operational backups, malware scanning where required and a durable queue before scaling to multiple workers. Do not expose the development server or the storage directory publicly.

The interface targets WCAG 2.2 AA with semantic controls, visible focus, labels, keyboard alternatives, status announcements and reduced-motion support. A full accessibility audit and real microphone testing across browsers remain recommended before a public launch.

### Automatic LLM fallback

Set `AI_PROVIDER` to your preferred provider and add the keys you want to use to the server's `.env`. With `AI_FALLBACK_ENABLED=true`, a quota or rate-limit response automatically tries the next configured provider in `AI_FALLBACK_PROVIDERS`. The primary provider always goes first. Missing keys are skipped. The default order is `groq,openrouter,gemini`.

Fallback sends the meeting transcript to each provider tried. Set `AI_FALLBACK_ENABLED=false` to keep analysis with the primary provider only. Authentication and other errors are reported for correction. Restart the backend after editing `.env`.
