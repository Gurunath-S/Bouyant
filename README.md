# Buoyant Media — Exhibition Stall Booking & Event Management Platform

Buoyant Media is a full-stack B2B SaaS platform for exhibition floor-plan design, interactive stall reservation, multi-mode payment processing (Razorpay, Cash, Cheque), tax invoicing, and exhibitor governance.

---

## Tech Stack

- **Frontend (`client/`):** React 18, TypeScript, Vite, Tailwind CSS, Zustand, TanStack React Query, React Hook Form, Zod, Lucide Icons, Leaflet
- **Backend (`server/`):** Node.js, Express, TypeScript, Prisma ORM, PostgreSQL, ioredis (optional distributed locks), JWT auth, `bcryptjs`, Zod
- **Integrations & Documents:** Razorpay (orders + webhooks), Nodemailer (SMTP), Cloudinary (image storage with base64 fallback), `pdfmake` / `pdfkit` (in-memory PDF invoices, receipts, and contract forms), WhatsApp Cloud API / Askeva

---

## Project Structure

```text
.
├── client/                     # React + Vite frontend
│   └── src/
│       ├── features/           # Auth, bookings, floor-plan studio, payments, invoices, dashboards
│       ├── services/           # API clients
│       └── stores/             # Zustand state stores
├── server/                     # Express + Prisma backend
│   ├── prisma/
│   │   ├── schema.prisma       # Authoritative PostgreSQL schema
│   │   ├── migrations/         # Historical SQL migrations
│   │   └── create_superadmin.ts# Single Super Admin creation script
│   └── src/
│       ├── config/             # Env, Prisma DB, Redis, Razorpay, permissions
│       ├── job/                # Scheduled payment reminder cron
│       ├── modules/            # auth, bookings, companies, exhibitions, floor-plans, invoices,
│       │                       # notifications, payments, receipt, reports, stalls, upload, users
│       └── services/           # Email, WhatsApp, PDF generators (Invoice, Receipt, Contract)
├── scripts/                    # Database backup scripts (backup.sh, backup.ps1)
├── docs/                       # Integration docs (e.g. WHATSAPP_INTEGRATION.md)
└── package.json                # Root workspace scripts
```

---

## Key Features

1. **Atomic Stall Holds & Concurrency Control:** PostgreSQL transactional locks and conditional stall status transitions prevent double bookings, with automatic expiry cleanup every 30 seconds (`STALL_HOLD_DURATION_MINUTES`).
2. **Interactive Floor Plan Studio:** Drag-and-drop stall layout builder supporting custom stalls, bulk stall rows, blueprint uploads, categories (`STANDARD`, `PREMIUM`, `CORNER`, `ISLAND`), and live availability.
3. **Exhibitor Registration & Deferred Credentials:** First-time guest companies/users are saved during checkout, while initial portal login credentials are only generated and emailed after payment is verified (or after SuperAdmin clears a cheque).
4. **Multi-Mode Payments & Verification:**
   - **Online (Razorpay):** Full or partial payments with server-side signature & webhook verification.
   - **Offline Cash & Cheque:** Admin/Staff assisted bookings; cheques transition to `PENDING_CHEQUE_VERIFICATION` until SuperAdmin approves or rejects them.
5. **In-Memory PDF Generation:** Tax Invoices (issued upon full payment), Payment Receipts, and Exhibition Contract Forms are generated dynamically as PDF buffers in memory and attached to emails or streamed to the browser.
6. **Role-Based Governance (`SUPERADMIN`, `ADMIN`, `STAFF`, `CLIENT`):** Granular page access controls, credential update notifications (username/password), sales attribution (`spcode`), and financial reporting.

---

## Environment Variables

### Backend (`server/.env`)

Create `server/.env` before running Prisma or starting the server:

| Variable | Required | Default / Notes |
| --- | --- | --- |
| `PORT` | No | `5000` |
| `NODE_ENV` | Yes | `development` or `production` |
| `DATABASE_URL` | **Yes** | PostgreSQL connection URI (e.g. `postgresql://user:pass@localhost:5432/buoyant_media?schema=public`) |
| `JWT_SECRET` | **Yes (prod)** | Strong random secret (server throws in `production` if unset/default) |
| `JWT_EXPIRES_IN` | No | `1d` |
| `REFRESH_TOKEN_SECRET` | **Yes (prod)** | Distinct strong random secret (required in `production`) |
| `REFRESH_TOKEN_EXPIRES_IN` | No | `7d` |
| `CLIENT_URL` | **Yes (prod)** | Allowed frontend origin(s), comma-separated (default `http://localhost:5173`) |
| `API_BASE_URL` | Recommended | Public backend URL used for signed receipt download links in emails |
| `STALL_HOLD_DURATION_MINUTES` | No | `30` |
| `REDIS_URL` | No | `redis://localhost:6379` |
| `TRUST_PROXY` | No | Auto-enabled (`1`) in production / Render / Vercel |
| `RAZORPAY_API_KEY` / `RAZORPAY_KEY_ID` | For online pay | Razorpay key ID |
| `RAZORPAY_API_SECRET` / `RAZORPAY_KEY_SECRET` | For online pay | Razorpay key secret |
| `RAZORPAY_WEBHOOK_SECRET` | For webhooks | Falls back to `RAZORPAY_API_SECRET` if unset |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | For email | Defaults to `smtp.gmail.com`, `587`, `false` (`true` on port `465`) |
| `SMTP_USER`, `SMTP_PASS` | For email | Also checks `EMAIL_USER` / `EMAIL_PASS` (required in production for guest registration) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`) | Recommended | Used for exhibition banners, blueprints, and contract logos; falls back to inline base64 data URLs if omitted |
| `GSTIN_API_KEY` | Optional | External GSTIN lookup provider key |
| `WHATSAPP_ENABLED`, `WHATSAPP_API_VERSION`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `ASKEVA_TOKEN` | Optional | WhatsApp notification configuration (see `docs/WHATSAPP_INTEGRATION.md`) |

### Frontend (`client/.env`)

```env
VITE_API_BASE_URL="http://localhost:5000/api/v1"
```

In production builds hosted behind the same domain/reverse proxy, `client/src/services/api/apiClient.ts` defaults to `/api/v1` when `VITE_API_BASE_URL` is omitted.

---

## Fresh Server / Production Setup (Clean Database + One Super Admin)

1. **Install dependencies:**
   ```bash
   cd server && npm install
   cd ../client && npm install
   ```

2. **Configure `server/.env`** (pointing `DATABASE_URL` to your PostgreSQL database, with production `JWT_SECRET` and `REFRESH_TOKEN_SECRET`).

3. **Reset & push the Prisma schema (creates all tables empty):**
   ```bash
   cd server
   npx prisma db push --force-reset
   npx prisma generate
   ```
   > **Note:** Use `npx prisma db push --force-reset` only on a fresh or test database you want to completely wipe. To apply schema additions to an existing database *without* losing data, run `npx prisma db push` without `--force-reset`.

4. **Create the initial Super Admin account:**
   Edit `SUPERADMIN_CONFIG` at the top of `server/prisma/create_superadmin.ts` with the desired email, username, name, phone, SP code, and password, then run:
   ```bash
   cd server
   npm run create:superadmin
   ```

5. **Build and start:**
   ```bash
   # From repository root
   npm run build
   npm start
   ```
   Verify the API is live via `GET /api/v1/health`.

---

## Local Development

Run backend and frontend in separate terminals from the repository root:

```bash
# Terminal 1 — Backend (http://localhost:5000)
npm run dev:server

# Terminal 2 — Frontend (http://localhost:5173)
npm run dev:client
```

Run linter across the workspace:

```bash
npm run lint
```

---

## Available Scripts

### Root (`package.json`)
- `npm run dev:server` — Start backend dev server (`tsx watch src/server.ts`)
- `npm run dev:client` — Start Vite frontend dev server
- `npm run build` — Install/generate Prisma client and build both `server` and `client`
- `npm run build:server` — Run `prisma generate` and `tsc` in `server/`
- `npm run build:client` — Run `tsc && vite build` in `client/`
- `npm start` — Start compiled production server (`node dist/src/server.js`)
- `npm run lint` / `npm run lint:fix` — Run `oxlint`
- `npm run backup` — Run `scripts/backup.sh`

### Server (`server/package.json`)
- `npm run dev` / `npm run build` / `npm start`
- `npm run prisma:generate` / `npm run prisma:migrate`
- `npm run create:superadmin` — Create or update the configured `SUPERADMIN` user (`prisma/create_superadmin.ts`)

### Client (`client/package.json`)
- `npm run dev` / `npm run build` / `npm run lint` / `npm run preview`
