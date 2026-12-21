# KothaGuard: Scam Shield

KothaGuard is a solo Track 1 Voice AI Agent built for the Twilio Voice AI Hackathon. Users forward suspicious or unknown calls to a dedicated Twilio phone number. KothaGuard answers the forwarded call through Twilio ConversationRelay, stalls mobile-banking scammers (such as fake bKash or Nagad agents) in natural Bangla with an instant English fallback on DTMF `2`, scores fraud risk live from `0` to `100` using Gemini structured output, sends a deduplicated Twilio SMS alert, and streams live session state to a Next.js monitoring dashboard.

## How It Works

1. A user forwards a suspicious or unknown call to their dedicated KothaGuard Twilio number.
2. Twilio sends an HTTP webhook to `POST /voice/incoming`, and KothaGuard responds with `text/xml` TwiML connecting the call to `<ConversationRelay url="wss://<tunnel>/relay" ... />` (`bn-IN` default, `en-US` on DTMF `2`).
3. Twilio ConversationRelay streams caller speech transcripts and DTMF events as JSON over a raw WebSocket connection to `/relay`.
4. KothaGuard evaluates each turn with Google Gemini (`@google/genai`, `gemini-2.5-flash`) using structured JSON output to generate a short stalling reply (max 2 sentences) and update cumulative fraud risk (`0–100`):
   - `credentialHarvesting` (PIN/OTP/code): `+40`
   - `urgencyThreat` (account block/suspension): `+25`
   - `authorityImpersonation` (fake bKash/Nagad/bank agent): `+20`
   - `secrecyPressure` (don't hang up / don't tell anyone): `+15`
5. Once `riskScore >= 75`, or when the call ends (WebSocket `close` or `POST /voice/status`), KothaGuard sends a single deduplicated Twilio SMS alert including `bKash 16247 | Nagad 16167` helplines and logs the structured `SMS_ALERT_PAYLOAD`.
6. The Next.js dashboard polls `/health`, `/voice/sessions`, and `/voice/alerts` every 2 seconds to display live transcripts, risk meters, flags, and logged SMS alerts.

## Tech Stack

- **Backend:** NestJS + TypeScript (`src/`)
- **WebSockets:** `@nestjs/platform-ws` + `ws` (raw WebSockets for Twilio ConversationRelay)
- **Telephony:** Twilio (`Programmable Voice`, `ConversationRelay`, `Programmable SMS`)
- **AI:** Google Gemini via `@google/genai` (`gemini-2.5-flash`)
- **Persistence:** Atomic JSON snapshot repository (`JsonSessionRepository`) with stale session cleanup
- **Dashboard:** Next.js App Router + TypeScript (`dashboard/`)

## Architecture & Design Patterns

```mermaid
flowchart LR
  Caller["Forwarded Call"] --> Twilio["Twilio Voice & ConversationRelay"]
  Twilio -- "POST /voice/incoming & /status" --> Guard["TwilioSignatureGuard"]
  Guard --> Controller["CallsController"]
  Twilio -- "WSS /relay (setup, dtmf, prompt, interrupt)" --> Gateway["RelayGateway"]
  Gateway --> Gemini["GeminiService (@google/genai)"]
  Gateway --> Scorer["RiskScorerService (0-100)"]
  Scorer --> Repo["SessionRepository / JsonSessionRepository"]
  Gateway -- "riskScore >= 75 or close" --> SMS["SmsService (Twilio SMS + Audit Log)"]
  Controller -- "call end fallback" --> SMS
  Dashboard["Next.js Dashboard (2s poll)"] -- "GET /health, /voice/sessions, /voice/alerts" --> Controller
```

KothaGuard keeps the voice path low-latency and avoids unnecessary abstraction while applying clean NestJS boundaries:

| Pattern | Implementation | Role |
| --- | --- | --- |
| **Repository** | `SessionRepository` + `JsonSessionRepository` | Decouples call-session persistence (atomic JSON snapshots + stale cleanup) from scoring and controllers, allowing drop-in Postgres/SQLite replacement. |
| **Gateway / Adapter** | `RelayGateway`, `GeminiService`, `SmsService` | Translates raw Twilio ConversationRelay WebSocket JSON events, Gemini structured JSON responses, and Twilio Programmable SMS behind typed domain services. |
| **Guard Boundary** | `TwilioSignatureGuard` | Env-gated `X-Twilio-Signature` HMAC verification protecting `POST /voice/incoming` and `POST /voice/status`. |
| **Modular DI** | `AiModule`, `CallsModule`, `NotificationsModule` | Scopes AI, telephony/risk state, and SMS alerting cleanly across NestJS dependency injection boundaries. |
| **Idempotent Alerting** | `alertSent` + `sentCallSids` guard | Guarantees at most one SMS alert per `callSid` across mid-call (`riskScore >= 75`), WebSocket `close`, and `POST /voice/status` triggers. |

## Security & Threat Model

KothaGuard targets voice social-engineering (vishing) against mobile-banking users with lightweight, low-latency controls:

- **Prompt-Injection Isolation:** Caller speech (`voicePrompt`) is treated strictly as untrusted input. Persona rules and PIN/OTP/NID safety guardrails live in Gemini system instructions, and responses are constrained to a strict JSON schema (`responseSchema`).
- **PII / Credential Redaction (DLP):** `redactSensitiveText()` masks English and Bangla PIN, OTP, password, card, and Bangladesh NID digit sequences before transcripts or summaries are written to `data/sessions.json`, returned to the dashboard, or included in `SMS_ALERT_PAYLOAD`.
- **Webhook Authenticity & Attack Surface:** `TwilioSignatureGuard` verifies `X-Twilio-Signature` HMAC headers on `POST /voice/incoming` and `POST /voice/status` when `TWILIO_VALIDATE_SIGNATURE=true`. `POST /voice/simulate-turn` is disabled in `production` unless `ENABLE_SIMULATION=true`.
- **Transport, CORS & Container Hygiene:** Twilio ConversationRelay connects over TLS (`wss://`), CORS is locked to `DASHBOARD_ORIGIN`, `.env` is excluded from git and Docker layers, and the production container runs as non-root `USER node`.
- **Scope & Honesty Boundary:** KothaGuard screens *forwarded* calls routed to a Twilio number using conversational risk detection. It does **not** perform carrier/SS7 interception, voice biometric authentication, or bank-side account holds.

## Local Run Commands (`3000` + `3001`)

1. Install dependencies for backend and dashboard:

```bash
npm install
npm install --prefix dashboard
```

2. Copy environment templates and fill in your credentials:

```bash
cp .env.example .env
cp dashboard/.env.example dashboard/.env.local
```

3. Start the NestJS backend on port `3000`:

```bash
npm run start:dev
```

4. Start the Next.js dashboard on port `3001` (in a second terminal):

```bash
npm run dev --prefix dashboard
```

5. Expose local port `3000` with Cloudflare Tunnel (or ngrok) in a third terminal:

```bash
cloudflared tunnel --url http://localhost:3000
```

Or with ngrok:

```bash
ngrok http 3000
```

6. For local tunnel testing, set `TWILIO_VALIDATE_SIGNATURE=false`, `ENABLE_SIMULATION=true`, `DASHBOARD_ORIGIN=http://localhost:3001`, `PUBLIC_BASE_URL=https://<your-tunnel-host>`, and `PUBLIC_WSS_URL=wss://<your-tunnel-host>/relay` in `.env`.

## Production Deployment Checklist

### 1. Backend Hosting (Railway / Render / Fly.io)

This repository includes [Dockerfile](Dockerfile), [render.yaml](render.yaml), and [railway.json](railway.json) for containerized NestJS + WebSocket (`/relay`) deployment. Set these environment variables in your host's dashboard (never commit `.env`):

```env
PORT=3000
NODE_ENV=production

PUBLIC_BASE_URL=https://<your-backend-domain>
PUBLIC_WSS_URL=wss://<your-backend-domain>/relay
DASHBOARD_ORIGIN=https://<your-dashboard-domain>

TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=<your_twilio_auth_token>
TWILIO_FROM_NUMBER=+1XXXXXXXXXX
USER_ALERT_PHONE=+1XXXXXXXXXX

GEMINI_API_KEY=<your_gemini_api_key>
GEMINI_MODEL=gemini-2.5-flash

TWILIO_VALIDATE_SIGNATURE=true
ENABLE_SIMULATION=false
SESSION_STORE_PATH=data/sessions.json
```

> **SMS Number Note:** If you set a `+880` number for `USER_ALERT_PHONE`, regional carrier Alphanumeric Sender ID rules on Grameenphone/Robi/Teletalk can block SMS delivery. Using a verified non-restricted number for live SMS delivery while showing the logged `SMS_ALERT_PAYLOAD` on the dashboard keeps demos reliable.

### 2. Frontend Dashboard Hosting (Netlify / Vercel)

Set the project root / base directory to `dashboard` (see [dashboard/netlify.toml](dashboard/netlify.toml)) and configure:

```env
NEXT_PUBLIC_API_URL=https://<your-backend-domain>
```

### 3. Twilio Console Webhook Setup

Go to **Phone Numbers → Manage → Active numbers → Your Twilio Number → Voice Configuration**:

- **A call comes in:** `https://<your-backend-domain>/voice/incoming` (`HTTP POST`)
- **Call status changes (Status Callback):** `https://<your-backend-domain>/voice/status` (`HTTP POST`)
- **ConversationRelay WebSocket:** No separate Twilio field required — `POST /voice/incoming` automatically returns `<ConversationRelay url="wss://<your-backend-domain>/relay" ... />`.

### 4. Production Smoke Check

1. `GET https://<your-backend-domain>/health` returns `{"status":"ok","service":"kothaguard-scam-shield"}`.
2. Open `https://<your-dashboard-domain>` and confirm the **Backend Online** status badge is green with zero browser CORS errors.
3. Dial your Twilio number from a phone:
   - Default answer greets in Bangla (`bn-IN`).
   - Press `2` on the keypad to switch immediately to English (`en-US`).
   - Mention a PIN/OTP or "account will be blocked" and confirm the live `0–100` risk meter, active flags, transcript, and SMS Alert payload appear on the dashboard.

## API & Testing Endpoints

| Method & Path | Purpose |
| --- | --- |
| `GET /health` | Service health check |
| `POST /voice/incoming` | Twilio Voice webhook returning ConversationRelay TwiML |
| `POST /voice/status` | Twilio status callback finalizing session and triggering SMS |
| `GET /voice/sessions` | List all live and persisted call sessions |
| `GET /voice/sessions/:callSid` | Inspect a single call session by `callSid` |
| `GET /voice/alerts` | List structured `SMS_ALERT_PAYLOAD` logs |
| `POST /voice/simulate-turn` | Non-production simulation trigger for testing risk scoring and SMS deduplication without placing a live call |

### Build & Test

```bash
npm run build
npm run build --prefix dashboard
npm test
```

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
