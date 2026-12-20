# AGENTS.md — KothaGuard: Scam Shield

## Project Overview

KothaGuard is a solo Track 1 Voice AI Agent for the Twilio Voice AI Hackathon. Users forward suspicious or unknown calls to a dedicated Twilio number. The backend answers via Twilio ConversationRelay, stalls mobile-banking scammers (e.g., fake bKash/Nagad agents) in natural Bangla (with English fallback on DTMF `2`), scores fraud risk live (0–100), and sends a post-call Twilio SMS alert.

## Tech Stack (Do Not Substitute)

- **Runtime / Backend:** NestJS + TypeScript
- **WebSockets:** `@nestjs/platform-ws` + `ws` (do NOT use `socket.io` — Twilio ConversationRelay requires raw WebSockets)
- **Telephony:** `twilio` SDK (`Programmable Voice`, `ConversationRelay`, `Programmable SMS`)
- **AI SDK:** `@google/genai` (do NOT use the legacy `@google/generative-ai` package)
- **Default Model:** `gemini-2.5-flash` (overridable via `GEMINI_MODEL` env var)
- **Database:** PostgreSQL (or SQLite for rapid local dev)

## Twilio ConversationRelay Protocol Rules

Do NOT confuse ConversationRelay with Twilio Media Streams (no base64 mulaw audio buffers).

- **Incoming TwiML (`POST /voice/incoming`):**
  Return `text/xml` using `<Connect><ConversationRelay url="wss://<host>/relay" welcomeGreeting="..." ttsProvider="Google" transcriptionProvider="Google" language="bn-IN" /></Connect>`.
- **Incoming WebSocket JSON Events (from Twilio to `/relay`):**
  - `setup`: `{ "type": "setup", "callSid": "...", "from": "..." }`
  - `prompt`: `{ "type": "prompt", "voicePrompt": "..." }`
  - `dtmf`: `{ "type": "dtmf", "digit": "1" | "2" }` (`1` = Bangla, `2` = English)
  - `interrupt`: handle gracefully if received
- **Outgoing WebSocket JSON Response (from `/relay` to Twilio):**
  - Send `{ "type": "text", "token": "<replyText>", "last": true }`

## Gemini Structured Output & Risk Scoring Rules

- Always use `responseMimeType: "application/json"` with `responseSchema` via `@google/genai`.
- Each caller turn must return:
  - `replyText` (string, max 2 short sentences for low TTS latency)
  - `credentialHarvesting` (boolean, +40 weight — PIN, OTP, verification code)
  - `urgencyThreat` (boolean, +25 weight — account blocked/suspended threat)
  - `authorityImpersonation` (boolean, +20 weight — fake bKash/Nagad/bank agent)
  - `secrecyPressure` (boolean, +15 weight — don't hang up / don't tell anyone)
  - `shortReason` (string, brief summary for SMS and dashboard)
- Risk score is cumulative across the call, capped at `100`.
- Trigger `SmsService.sendAlert()` once when `riskScore >= 75` OR on call completion (`POST /voice/status` or WebSocket `close`).

## Persona & Safety Guardrails

- **Language:** Natural Bangla (`bn-IN`) by default; switch to English (`en-US`) immediately on DTMF `2` so judges can test.
- **Behavior:** Polite, slightly confused, stalling caller. Ask for agent ID, employee code, or branch name.
- **Hard Guardrail:** Never invent, reveal, or repeat real PINs, OTPs, passwords, or NID numbers.
- **Framing:** Always describe the flow as answering _forwarded_ calls to a Twilio number—never claim carrier-level call interception or tapping.

## Git Workflow (Strict)

- **Always push all files individually.** Stage, commit, and push one file at a time (e.g., `git add "<path>" && git commit -m "<message>" && git push`).
- Never use bulk staging or combined commits (`git add .`, `git add -A`, or committing multiple files in a single commit).
- Always wrap file paths containing spaces in double quotes.

## Code Style & Repo Hygiene

- Keep final source files **clean and comment-free**.
- Never commit `.env` files or API keys; keep `.env.example` updated.
- Keep an MIT `LICENSE` and clear `README.md` at the repository root.
- Always log the exact SMS alert payload in memory/DB/dashboard so demos remain reliable regardless of regional `+880` carrier Sender ID restrictions.
