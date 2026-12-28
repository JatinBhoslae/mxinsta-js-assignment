# MXInsta — JavaScript Technical Assignment

This repository contains the existing MXInsta social application with local PostgreSQL deployment, Agora RTC integration and Stripe test-mode wallet payments.

## Implemented requirements

| Task | Implementation |
| --- | --- |
| Local deployment | React frontend, Express API, PostgreSQL backup restoration and environment configuration |
| Agora streaming | Authenticated RTC tokens, host broadcasting, audience playback, microphone and camera controls, room lifecycle |
| Stripe payments | Hosted Checkout, USD wallet top-ups, localized INR payment through Adaptive Pricing, signed webhooks, payment history, retryable failures and cancellation |

Additional Live Room features: listener presence, raise-hand requests, host-approved audio-only guest speakers, explicit guest microphone opt-in, speaker-seat removal and database-backed chat.

## Stack

React 18, Vite, TypeScript, Tailwind CSS, Node.js, Express, PostgreSQL, WebSocket, Agora RTC Web SDK (`agora-rtc-sdk-ng`), Agora server token SDK (`agora-token`) and Stripe Node SDK.

## Local installation

Requirements: Node.js and npm, PostgreSQL (tested on PostgreSQL 16), Stripe CLI, an Agora project with token authentication, a Stripe sandbox account, and the original database backup supplied with the assignment. A modern browser with camera/microphone access is needed for live streaming.

```bash
git clone https://github.com/JatinBhoslae/mxinsta-js-assignment.git
cd mxinsta-js-assignment
npm install --legacy-peer-deps
(cd server && npm install)
```

Access to a private repository may require an invitation or GitHub authentication.

### Database setup

Start PostgreSQL. Using a local PostgreSQL administrator, create the application role and database if they do not already exist:

```bash
createuser --login --pwprompt mxinsta
createdb --owner=mxinsta mxinsta
```

Use the company-provided PostgreSQL backup `mxinsta_2026-12-22_06-29-02_pgsql_data.sql.gz` (not committed to this repository). Restore to a **fresh** database with a local PostgreSQL administrator:

```bash
gunzip -c /path/to/mxinsta_2026-12-22_06-29-02_pgsql_data.sql.gz > /tmp/mxinsta-restore.sql
psql -d mxinsta -v ON_ERROR_STOP=1 -f /tmp/mxinsta-restore.sql
```

The supplied backup used during development contained legacy orphan records affecting three foreign keys. If restoration stops on those constraints, do not repeatedly restore into a partially populated database. On a fresh local database, review the corresponding `ADD CONSTRAINT` statements in a copy of the dump and add `NOT VALID` before the terminating semicolon for **only** these affected foreign keys, preserving their original columns, referenced tables and delete/update actions:

- `conversation_participants_conversation_id_fkey`
- `messages_conversation_id_fkey`
- `wallets_user_id_fkey`

This was the local compatibility approach: legacy records were retained and new writes remain subject to the foreign keys. The constraints must be validated after the orphan records are reconciled before production use. If additional restore errors occur, inspect them instead of ignoring them. Ensure the `mxinsta` role can access the restored application tables and functions using the grants from the supplied database setup.

After restoring, apply the new room-chat migration from the repository root:

```bash
psql -d mxinsta -v ON_ERROR_STOP=1 -f db/migrations/20261228090000_live_room_chat.sql
```

Verify the database and the application's role access:

```bash
psql -d mxinsta -c 'SELECT count(*) FROM public.users;'
psql -h 127.0.0.1 -U mxinsta -d mxinsta -c 'SELECT count(*) FROM public.posts;'
psql -d mxinsta -c "SELECT conname, convalidated FROM pg_constraint WHERE contype='f' AND NOT convalidated;"
```

The original media files are not included in the database backup; some historical images may therefore be unavailable in a local restore.

### Environment configuration

Create local `.env` files from the committed examples (do not overwrite existing working files):

```bash
cp -n .env.example .env
cp -n server/.env.example server/.env
```

Set the root `.env` to:

```dotenv
VITE_API_URL=http://localhost:4000
```

Set the relevant values in `server/.env`:

```dotenv
NODE_ENV=development
PORT=4000
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=mxinsta
DB_USER=mxinsta
DB_PASSWORD=YOUR_LOCAL_DATABASE_PASSWORD
JWT_SECRET=YOUR_RANDOM_SECRET
JWT_EXPIRES_IN=7d
SIGNED_URL_SECRET=YOUR_RANDOM_SECRET
PUBLISH_SECRET=YOUR_RANDOM_SECRET
SEED_SECRET=YOUR_RANDOM_SECRET
DEMO_SECRET=YOUR_RANDOM_SECRET
UPLOAD_DIR=./uploads
STORAGE_BASE_URL=http://localhost:4000
CORS_ORIGIN=http://localhost:8080
APP_URL=http://localhost:8080
AGORA_APP_ID=YOUR_AGORA_APP_ID
AGORA_APP_CERTIFICATE=YOUR_AGORA_APP_CERTIFICATE
PAYMENTS_PROVIDER=stripe
STRIPE_SECRET_KEY=YOUR_STRIPE_TEST_SECRET_KEY
STRIPE_WEBHOOK_SECRET=YOUR_STRIPE_CLI_SIGNING_SECRET
```

**Important:** remove or comment out the sample `DATABASE_URL` if using the individual `DB_*` variables; the backend gives a nonempty connection URL precedence. Replace placeholders with actual local credentials. Use independent random values for application secrets (`openssl rand -hex 32`). Keep API secrets and database passwords server-side. The Stripe integration uses hosted Checkout and does not need a frontend publishable key; use the company's authorized sandbox credentials.

### Run the application

Backend (terminal 1):

```bash
cd server
npm run dev
```

Frontend (terminal 2, repository root):

```bash
npm run dev
```

Open <http://localhost:8080>. The backend listens on port 4000. Use authorized test accounts from the supplied database; do not publish their passwords.

## Agora live streaming

The authenticated `/agora/token` endpoint checks the live session and assigns a publisher or audience token. A room host can publish audio/video; an accepted guest can opt in to audio publishing. The Agora SDK handles media transport, while the existing backend handles live-room state and guest permissions.

To test, use two separate browser profiles or devices. Sign in as the host and a viewer. Start a Live Room, allow camera/microphone access, join as the viewer, and check audio/video, host mute/camera controls, audience sound controls, listener count, guest requests, chat and room termination. Use headphones when testing on the same computer.

For guest publishing, enable the relevant co-host token authentication settings in the Agora project. Guests receive short-lived credentials and must be approved by the room host. Removing a guest returns that person to audience mode; it does not ban the viewer from the channel.

## Stripe sandbox payments

Stripe Checkout is created on the server from the requested USD wallet top-up. Stripe can present local currency (e.g. INR) when Adaptive Pricing is available and enabled for the account. Wallet amounts remain USD. The server retrieves the Checkout Session and verifies its identity, original amount, currency and paid status. The payment ledger and wallet credit are updated in one transaction with a locked payment row to prevent double credit.

Run the Stripe CLI in a third terminal from `server/`:

```bash
STRIPE_KEY=$(node -e 'require("dotenv").config({quiet:true}); process.stdout.write(process.env.STRIPE_SECRET_KEY || "")')
stripe listen --api-key "$STRIPE_KEY" \
  --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,payment_intent.payment_failed \
  --forward-to localhost:4000/payments/webhook
```

Copy the listener's signing secret into `server/.env` as `STRIPE_WEBHOOK_SECRET` and restart the backend. Keep the listener running. Do not share the signing secret or secret API key.

Open <http://localhost:8080/wallet> and start a top-up. Use Stripe sandbox test cards only:

| Test | Card |
| --- | --- |
| Successful payment | `4242 4242 4242 4242` |
| Declined card | `4000 0000 0000 0002` |

Use a future expiration date and any three-digit test CVC. A declined card leaves a retryable payment pending with a recorded failure reason. Cancel an unpaid session using the Payments tab; cancellation must not credit the wallet. Returning from Checkout is not proof of payment. An abandoned session may remain pending until explicitly cancelled or expired.

## Verification

The following were observed during local development on December 28, 2026:

| Check | Result |
| --- | --- |
| Local frontend/backend and restored PostgreSQL | Running |
| Live Room host and viewer audio/video, ending room | Passed in local testing |
| Host mic/camera, guest audio, listener count and chat | Reported working after final room update |
| Successful USD top-ups | Recorded as `succeeded` |
| INR Checkout payment | Reported successful; original USD top-up credited |
| Declined card | `card_declined` recorded; no wallet credit |
| Manual cancellation | Recorded as `cancelled`; no wallet credit |
| Stripe success, failure and expiry callbacks | HTTP 200 |
| Replay of the same completed Checkout event twice | HTTP 200 for both; implementation guards duplicate credit |
| Invalid webhook signature | HTTP 400 |
| Backend TypeScript and frontend production build | Passed during development; rerun on final checkout |

To inspect payment state and duplicate ledger entries:

```bash
psql -d mxinsta -P pager=off -c "SELECT provider, amount, currency, status, metadata->>'last_failure' AS failure_reason FROM public.payment_intents WHERE provider='stripe' ORDER BY created_at DESC LIMIT 10;"
psql -d mxinsta -P pager=off -c "SELECT ref_id, count(*) FROM public.wallet_transactions WHERE type='topup' AND ref_type='payment_intent' AND metadata->>'provider'='stripe' GROUP BY ref_id HAVING count(*) > 1;"
```

The duplicate query should return zero rows. Verify the wallet balance also remains unchanged after replaying a successful payment event.

Build checks:

```bash
(cd server && npm run typecheck && npm run build)
npm run build
```

## Known limitations and scope

- Switching between an approved guest speaker and audience requires RTC reconnection. Local testing observed a short 3–4 second interruption when a guest is removed; initial playback may take about 5–6 seconds. The host camera-off indicator can appear transiently during reconnection.
- Manual cancellation is verified. The automatic Checkout back-navigation cancellation path should be verified independently; abandoned sessions can stay pending until cancelled or expired.
- Guest removal is speaker-seat removal, not an instant channel ban or immediate revocation of already-issued tokens. Full production moderation and multi-device/load testing are outside the scope of this local assignment.
- Three legacy foreign keys were restored as `NOT VALID`; historical data and missing media need reconciliation before production use.
- Stripe is sandbox-only; the application is not intended to accept real money. The existing social application has not undergone a full security audit.
- Non-blocking Browserslist, Tailwind and bundle-size warnings were observed during frontend builds.

## Security and submission

Keep `.env` files, database dumps, test account passwords, API keys and private uploads outside Git. Share the repository privately with authorized reviewers. If any credentials were previously committed or disclosed, rotate them with the credential owner and review repository history before public distribution. The supplied source and database are for authorized evaluation, not public redistribution.
