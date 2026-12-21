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

6. Set `PUBLIC_WSS_URL=wss://<your-tunnel-host>/relay` and `PUBLIC_BASE_URL=https://<your-tunnel-host>` in `.env`.

## Twilio Webhook URLs

Configure these URLs on your Twilio phone number:

- **Voice Webhook (A call comes in, HTTP POST):** `https://<your-tunnel-host>/voice/incoming`
- **Call Status Callback (HTTP POST):** `https://<your-tunnel-host>/voice/status`
- **ConversationRelay WebSocket (returned automatically in TwiML):** `wss://<your-tunnel-host>/relay`

Set `TWILIO_VALIDATE_SIGNATURE=true` in `.env` to enforce `X-Twilio-Signature` validation on `/voice/incoming` and `/voice/status` (leave `false` for local testing without signed webhooks).

## API & Testing Endpoints

| Method & Path | Purpose |
| --- | --- |
| `GET /health` | Service health check |
| `POST /voice/incoming` | Twilio Voice webhook returning ConversationRelay TwiML |
| `POST /voice/status` | Twilio status callback finalizing session and triggering SMS |
| `GET /voice/sessions` | List all live and persisted call sessions |
| `GET /voice/sessions/:callSid` | Inspect a single call session by `callSid` |
| `GET /voice/alerts` | List structured `SMS_ALERT_PAYLOAD` logs |
| `POST /voice/simulate-turn` | Local/non-production simulation trigger for testing risk scoring and SMS deduplication without placing a live call |

### Build & Test

```bash
npm run build
npm run build --prefix dashboard
npm test
```

## Environment Variables

| Variable | Description |
| --- | --- |
| `PORT` | Backend HTTP/WebSocket port (default `3000`) |
| `DASHBOARD_ORIGIN` | Allowed CORS origin(s) for dashboard (default `http://localhost:3001`) |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token |
| `TWILIO_FROM_NUMBER` | Twilio phone number in E.164 format |
| `USER_ALERT_PHONE` | Recipient phone number for SMS scam alerts |
| `TWILIO_VALIDATE_SIGNATURE` | Set `true` to enforce Twilio webhook signature validation |
| `PUBLIC_BASE_URL` | Public HTTPS base URL used for webhook signature verification |
| `PUBLIC_WSS_URL` | Public WebSocket URL for ConversationRelay (`wss://<tunnel>/relay`) |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Gemini model ID (default `gemini-2.5-flash`) |
| `ENABLE_SIMULATION` | Set `true` to allow `/voice/simulate-turn` in production |
| `SESSION_STORE_PATH` | Path for persisted JSON session snapshot (default `data/sessions.json`) |

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
