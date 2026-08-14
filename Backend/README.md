# RelayWA Backend

Phase-one Node.js backend for RelayWA.

## Features

- Express API with TypeScript
- PostgreSQL schema and migration
- Email/password signup and signin with JWT
- WhatsApp session creation with Baileys QR generation
- WhatsApp text message sending through connected sessions
- Versioned API routes under `/api/v1`

## Setup

```bash
npm install
npm run db:migrate
npm run dev
```

## Core Endpoints

- `POST /api/v1/auth/signup`
- `POST /api/v1/auth/signin`
- `GET /api/v1/auth/me`
- `GET /api/v1/sessions`
- `POST /api/v1/sessions`
- `GET /api/v1/sessions/:sessionId/qr`
- `POST /api/v1/sessions/:sessionId/reconnect`
- `POST /api/v1/sessions/:sessionId/disconnect`
- `GET /api/v1/messages`
- `POST /api/v1/messages/send`
