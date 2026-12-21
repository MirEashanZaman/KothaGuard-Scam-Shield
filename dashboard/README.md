# KothaGuard Dashboard

Next.js (App Router, TypeScript) live monitoring dashboard for KothaGuard: Scam Shield.

## Features

- Polls `GET /health`, `GET /voice/sessions`, and `GET /voice/alerts` every 2 seconds.
- Displays backend health status, total calls handled, active calls, high-risk call count, and logged SMS alerts.
- Renders each call session with caller number, `BN`/`EN` language badge, live `0–100` risk meter, highlighted scam flags (`PIN/OTP request`, `Account block threat`, `Agent/bank impersonation`, `Secrecy/pressure`), summary, and speaker-labeled real-time transcript.
- Renders logged `SMS_ALERT_PAYLOAD` alerts with Bangladesh mobile-banking helplines (`bKash 16247 | Nagad 16167`).

## Local Setup

1. Install dependencies:

```bash
npm install --prefix dashboard
```

2. Configure the backend URL (optional, defaults to `http://localhost:3000`):

```bash
cp dashboard/.env.example dashboard/.env.local
```

3. Run the dashboard on port `3001`:

```bash
npm run dev --prefix dashboard
```

4. Build for production:

```bash
npm run build --prefix dashboard
```
