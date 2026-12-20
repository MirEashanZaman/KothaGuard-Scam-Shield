# KothaGuard: Scam Shield

KothaGuard is a solo Track 1 Voice AI Agent built for the Twilio Voice AI Hackathon. Users forward suspicious or unknown calls to a dedicated Twilio phone number. KothaGuard answers the forwarded call through Twilio ConversationRelay, stalls mobile-banking scammers (such as fake bKash or Nagad agents) in natural Bangla with an instant English fallback on DTMF `2`, scores fraud risk live from `0` to `100` using Gemini structured output, and sends a post-call Twilio SMS alert.

## How It Works

1. A user forwards a suspicious or unknown call to their dedicated KothaGuard Twilio number.
2. Twilio sends an HTTP webhook to `POST /voice/incoming`, and KothaGuard responds with TwiML connecting the call to `<ConversationRelay url="wss://<tunnel>/relay" ... />`.
3. Twilio ConversationRelay streams caller speech transcripts and DTMF events as JSON over a raw WebSocket connection to `/relay`.
4. KothaGuard evaluates each turn with Google Gemini (`@google/genai`, `gemini-2.5-flash`) using structured JSON output to generate a short stalling reply and update the cumulative fraud risk score (`0–100`).
5. Callers speak in natural Bangla (`bn-IN`) by default, or press `2` (DTMF) to switch immediately to English (`en-US`).
6. When the cumulative risk score reaches `75` or higher, or when the call ends, KothaGuard sends a summary alert via Twilio Programmable SMS and logs the alert payload.

## Tech Stack

- **Backend:** NestJS + TypeScript
- **WebSockets:** `@nestjs/platform-ws` + `ws` (raw WebSockets for Twilio ConversationRelay)
- **Telephony:** Twilio (`Programmable Voice`, `ConversationRelay`, `Programmable SMS`)
- **AI:** Google Gemini via `@google/genai` (`gemini-2.5-flash`)
- **Environment Configuration:** `dotenv`

## Prerequisites

- Node.js 20+ and npm
- A Twilio account with a Voice + SMS enabled phone number
- A Google Gemini API key
- A public HTTPS/WSS tunnel (`ngrok` or Cloudflare Tunnel `cloudflared`) pointing to local port `3000`

## Setup

1. Install dependencies:

```bash
npm install
```

2. Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

3. Start the NestJS server locally:

```bash
npm run start:dev
```

4. Expose local port `3000` with a public tunnel:

Using Cloudflare Tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
```

Or using ngrok:

```bash
ngrok http 3000
```

5. Set `PUBLIC_WSS_URL` in `.env` to `wss://<your-tunnel-host>/relay` and configure your Twilio phone number's Voice webhook to `https://<your-tunnel-host>/voice/incoming`.

## Environment Variables

| Variable | Description |
| --- | --- |
| `PORT` | Local HTTP/WebSocket server port (default `3000`) |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token |
| `TWILIO_FROM_NUMBER` | Twilio phone number in E.164 format |
| `USER_ALERT_PHONE` | Recipient phone number for SMS scam alerts |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Gemini model ID (default `gemini-2.5-flash`) |
| `PUBLIC_WSS_URL` | Public WebSocket URL for ConversationRelay (`wss://<tunnel>/relay`) |

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
