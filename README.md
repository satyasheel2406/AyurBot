# Ayurvedic Book Store – WhatsApp bot + admin dashboard

Monorepo: `apps/api` (Express + TypeScript + MongoDB, Meta WhatsApp Cloud API) · `apps/admin` (Next.js + Tailwind) · `packages/shared` (status constants/state machine).
There is **no public website** – customers use WhatsApp only; you use the admin dashboard.

> **Status honesty:** this code was written in an environment with no internet access, so `npm install`, the TypeScript build, the tests and a live WhatsApp round-trip have **not been run**. Expect to fix a few small type/runtime errors on first run (`npm test` is your first check). Nothing has been deployed.

## 1. Run locally
Requirements: Node 20+, a MongoDB (local, or a free Atlas cluster).
```bash
npm install
cp .env.example apps/api/.env          # fill JWT_SECRET, MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD (>=10 chars)
echo 'NEXT_PUBLIC_API_URL=http://localhost:4000' > apps/admin/.env.local
npm run seed                           # creates your admin user + default settings (no books, no prices, no UPI details)
npm run dev:api                        # http://localhost:4000  (Swagger: /api/docs)
npm run dev:admin                      # http://localhost:3000  -> log in
npm test                               # unit + integration tests (downloads an in-memory MongoDB on first run)
```
Then in the dashboard: **Settings** (store name, delivery charge, UPI ID/name, upload QR, enable QR) and **Books** (add your real catalogue).

## 2. Test with Meta's test number
1. developers.facebook.com → Create app (type *Business*) → add **WhatsApp**. In *API Setup* copy the **temporary access token** (24h; make a permanent System User token for real use) and **Phone number ID** → `WA_ACCESS_TOKEN`, `WA_PHONE_NUMBER_ID`.
2. *App settings → Basic*: copy **App secret** → `WA_APP_SECRET` (webhooks are rejected without it). Choose any random string for `WA_VERIFY_TOKEN`.
3. Expose your API over HTTPS: `cloudflared tunnel --url http://localhost:4000` (or ngrok). Set `PUBLIC_API_URL` to that https URL (WhatsApp downloads the QR/cover images from it) and restart the API.
4. WhatsApp → *Configuration* → Webhook: Callback URL `https://<tunnel>/webhooks/whatsapp`, Verify token = `WA_VERIFY_TOKEN`; subscribe to the **messages** field.
5. In *API Setup* add your own phone as a recipient (the test number can message only up to 5 verified recipients), message the test number "Hi".
6. In Settings, put your own number (e.g. `91XXXXXXXXXX`) under admin alerts, and send "Hi" from it to open the 24-hour window.

Manual end-to-end check: Hi → year → book → Add → quantity → Checkout → name/address/city/state/PIN → contact → Confirm → *dashboard*: open the order, tick availability, adjust price, **Confirm availability & send to customer** → customer taps **Continue** → bot sends your QR + amount → customer sends a UPI reference (+ optional screenshot) → *Payments* page: check your bank app, **Verify** (confirm dialog) → Mark processing → Dispatch with courier/tracking → Delivered. Each step messages the customer.

## 3. How the business rules are enforced
* Catalogue, prices and availability come only from MongoDB. Cart totals are recomputed server-side on every view and at order time; clients never send prices.
* Orders snapshot title/author/price/quantity. Duplicate orders are blocked three ways: dedupe on WhatsApp message ID, conversation state flip, and a unique idempotency key per cart version.
* Only `admin` role can change prices/delivery charge, verify/reject payments, issue refunds. `staff` can handle availability/shipping. Status moves go through a state machine (`packages/shared`) – e.g. an order cannot reach *Payment Verified* without passing *Payment Verification Pending* via an admin verify.
* Payments: the bot records a **claim** only. Duplicate active references are rejected (unique partial index). Screenshots are stored privately and served only to logged-in admins. Every action is in the payment audit log + order history. There is no automatic verification.
* Security: bcrypt, JWT in httpOnly cookie (+Bearer), Origin check against CSRF, helmet, CORS to admin origin only, rate limits, zod validation, HMAC `X-Hub-Signature-256` check (fails closed), image-only uploads with random names.
* WhatsApp 24-hour window: free-form messages are used only within 24h of the customer's last message. Outside it the notifier sends one approved **utility template** you create in Meta Business Manager (name in `WA_UPDATE_TEMPLATE`), body: `{{1}}` only (e.g. body text: `Update from our book store: {{1}}`). Without it, late updates are not delivered (logged as a warning).

## 4. Using your existing personal number – read before doing it
* Registering a number on the Cloud API normally **disconnects it from the WhatsApp app on your phone**. This project never migrates or unregisters anything.
* Meta's *coexistence* feature (keep using the **WhatsApp Business app** and the Cloud API on one number) requires the number to be on the **WhatsApp Business app** (not the regular WhatsApp Messenger app), onboarding through Meta's Embedded Signup flow, and is limited by country/eligibility. Check Meta's current "Coexistence" docs and your eligibility in WhatsApp Manager before relying on it. If your number is on regular WhatsApp, you would first need to switch it to the Business app (chats can be carried over by Meta's documented migration) – decide this deliberately.
* Safest path: finish testing on Meta's test number; then either use a **separate SIM** for the business, or onboard your number only after confirming coexistence eligibility.
* Business verification and display-name approval by Meta may be needed to message at scale.

## 5. Deploy
**Database:** MongoDB Atlas free (M0) cluster → create DB user → Network Access allow your host (Render outbound IPs, or 0.0.0.0/0 with a strong password) → `MONGODB_URI`. Free tier has no automatic backups: schedule `mongodump` weekly or upgrade; store dumps off-site.
**API (Render):** use `render.yaml` or create a Web Service: build `npm install && npm run build:shared && npm run build -w @ayu/api`, start `node apps/api/dist/index.js`, set the env vars from `.env.example`. Uploaded QR/covers/screenshots live on disk – on Render you need a **persistent disk** (paid) or they vanish on redeploy (alternative: swap `utils/upload.ts` for S3/Cloudinary). Run the seed once from the Render shell: `npm run seed:prod -w @ayu/api`.
**Admin (Vercel):** import the repo, root directory `apps/admin`, env `NEXT_PUBLIC_API_URL=https://api.veil-agent.online`.
**Domain (veil-agent.online) – suggested:** `admin.veil-agent.online` → Vercel (CNAME as instructed by Vercel), `api.veil-agent.online` → Render custom domain (CNAME). Both get HTTPS automatically. Use sub-domains of the same site so the login cookie works: `COOKIE_DOMAIN=.veil-agent.online`, `ADMIN_ORIGIN=https://admin.veil-agent.online`. DNS is not configured by this project.
**WhatsApp:** set the webhook to `https://api.veil-agent.online/webhooks/whatsapp`.

## 6. Accounts / credentials you must create yourself
MongoDB Atlas · Meta developer + Meta Business account (WhatsApp product, permanent System User token, app secret, approved utility template, later business verification) · Render · Vercel · DNS access for veil-agent.online · your UPI ID and QR image (entered in the dashboard, never in code).

## 7. Known limitations
Not installed/built/tested here (see top). Quantity edits in the cart are "remove and re-add". Delivery charge is flat with optional free-delivery threshold. One WhatsApp utility template is used for all out-of-window messages. Product images need a persistent disk or external storage in production. No automatic UPI verification by design. Meta's API/coexistence rules change – verify against current docs.
