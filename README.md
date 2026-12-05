# JanKram - Digital Queue Management System for Government Offices

Book a token online, watch your place in the queue update live, and get notified when your turn is near.
Built with **React (Vite) + Node.js/Express + MongoDB + Socket.IO**, in an Indian-government look
(tricolour accents, Ashoka-blue navy, Devanagari labels) with a modern, accessible UI.

## What is included

| Area | Features |
|---|---|
| **Citizens** (no login) | Book a token for an office/service/date, live position + estimated wait, SMS/email notifications (confirmation, approaching turn, called, delay, skipped, cancelled, rescheduled), reschedule/cancel, look up by token number + mobile, printable ticket |
| **Staff / counter operators** | Sign in to an assigned counter, call next token, start / complete / skip / recall, pause & resume for breaks, put skipped tokens back, live queue load |
| **Admins** | Manage offices, departments, services and counters; daily token limits and service timings; staff accounts; live overview; priority tokens (senior citizens, differently-abled, emergencies); reports with CSV export |
| **Public display board** | Full-screen "now serving" board for the waiting hall with optional voice announcements (`/board/<officeId>`) |
| **System** | Real-time updates without refresh (Socket.IO + polling fallback), wait-time prediction, conflict-free token allocation, role-based access control (JWT), rate limiting, multi-office |

Out of scope (per the brief): payments, biometrics, legacy-database integration, offline mode, native mobile app, cross-office queue sync.

## Quick start

Requirements: Node.js 18+ and a MongoDB (local, Docker or Atlas).

```bash
# 1. MongoDB (skip if you already have one)
docker compose up -d

# 2. Install
npm run install:all

# 3. Configure the server
cp server/.env.example server/.env        # defaults work for local development

# 4. Seed demo data (2 offices, services, counters, staff, 7 days of history for the reports)
npm run seed

# 5. Run (two terminals)
npm run dev:server     # API + sockets on http://localhost:5000
npm run dev:client     # web app on http://localhost:5173
```

Open http://localhost:5173.

**Demo accounts** (created by the seed; change before any real use)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@jankram.gov.in` | `Admin@123` |
| Counter operator | `staff1@jankram.gov.in` ... `staff7@jankram.gov.in` | `Staff@123` |

Tip: set `SEED_ON_START=true` in `server/.env` to seed automatically when the database is empty.

### Try the whole flow
1. Open the home page and **book a token** (any 10-digit mobile starting 6-9).
2. In another window sign in as `staff1@jankram.gov.in` -> **Call next token**. Your tracking page flips to "It is your turn" instantly.
3. Open **Queue display** to see the waiting-hall board update.
4. Sign in as admin to watch the **Live overview**, issue a **priority token**, and open **Reports**.

## Production build

```bash
npm run build            # builds client/dist
NODE_ENV=production JWT_SECRET=<long random string> MONGODB_URI=... PUBLIC_URL=https://your-domain npm start
```
When `client/dist` exists the Express server serves the web app too, so one process/container is enough
(put it behind nginx / an AWS load balancer and set `TRUST_PROXY=1`). `GET /api/health` is provided for health checks.

## Configuration (`server/.env`)

See `server/.env.example`. Key settings: `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `PUBLIC_URL`,
`APPROACH_THRESHOLD` (notify when this many tokens are ahead), `BOOKING_WINDOW_DAYS`.

**Notifications**: by default SMS and email are *logged to the server console and stored* (so citizens still see them on the
tracking page) - nothing is sent. Set `SMS_PROVIDER=fast2sms`, `msg91` or `twilio` plus its credentials (see `server/.env.example`) for SMS, and `SMTP_*`
for email. Check delivery with `npm --prefix server run test:sms -- 98XXXXXXXX`. Other gateways (NIC SMS...) can be added in
`server/src/services/notifier.js -> sendSms()`.

## How it works

* **Conflict-free tokens** - each (service, date) has an atomic counter incremented with `$inc` and capped by the daily limit in the same operation, plus a unique index on `(service, date, seq)`. Parallel bookings can never get the same number or exceed the limit.
* **No double-serving** - every staff action is a conditional update ("only if still waiting"), and a counter can hold only one token at a time, so two counters can never call the same citizen.
* **Wait-time prediction** - per service: `avg = blend(configured duration, observed duration of recently completed tokens)`; `eta = ceil(position x avg / open counters)`. Paused/closed counters do not count, so estimates react to breaks. Priority tokens are ordered first.
* **Real-time** - the server emits a tiny `queue:update` event per office; clients refetch through the REST API (which enforces access control), so no personal data travels over the socket.
* **Reports** - average wait, completion rate, daily throughput, tokens per counter, peak hours, and wait-time reduction against a baseline you enter.

## Project layout

```
server/src   config/ models/ routes/ (public, auth, staff, admin) services/ (queue, counter, report, notifier, realtime) seed.js index.js
client/src   pages/ (Home, Book, Track, Board, Login, staff/, admin/) components/ lib/ context/ index.css (design system)
```

## Accessibility & theme
Skip link, keyboard-friendly controls, visible focus, ARIA labels, text-size controls (A- / A / A+), reduced-motion support,
Noto Sans + Devanagari. The wheel mark is a neutral decorative symbol - it is not the State Emblem; this is a demo build and
is not an official Government of India site. Replace the branding with the department's own before deployment.

## Known gaps / next steps
* "User satisfaction score" KPI needs a post-service rating step (not in the brief's functional scope).
* Future enhancements from the brief: mobile app, AI-based prediction, multi-language UI, e-governance portal integration.