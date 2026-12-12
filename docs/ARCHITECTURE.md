# Architecture

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js 16 (App Router, React 19, TypeScript, Turbopack) | One deployable app: pages + API. Cache Components enabled. |
| Styling | Tailwind CSS 4 + design tokens in `globals.css` | See `DESIGN.md`. |
| Database | SQLite through Node's built-in `node:sqlite` | Zero native dependency. File `data/mypetmovie.db`. |
| Images | `sharp` | Re-encoding of uploads, mock preview montage. |
| Tests | Vitest (unit) + Playwright (browser, desktop + phone) | |
| i18n | Home-made dictionary (`messages/fr.json`, `src/i18n`) | No dependency; see below. |

No paid dependency. No account system. No external network call at runtime, except the optional real film
provider (Magi-2 on fal.ai, off by default; see `PRODUCTION-MAGI2.md`).

## Folder map

```
content/templates.seed.json   Initial catalogue (used once, to seed the database)
messages/fr.json              Every customer-facing text
public/media/                 Catalogue media (placeholders today) — see its README
scripts/                      setup, placeholder generator, screenshot helper
data/                         PRIVATE runtime data (git-ignored): database, uploads, generated results, admin media
src/
  app/
    (site)/                   Public pages with header/footer: home, shared film, legal pages
    creer/                    Creation flow, steps 1–2
    commande/[token]/         Order page (preview, progress, film) + paiement/ (checkout)
    admin/                    Internal dashboard (password protected)
    api/                      Route handlers (orders, catalog, films, media, admin)
  components/                 UI — flow/ (customer journey), admin/, shared pieces
  i18n/                       Locale config + translation helpers
  lib/                        Code shared by browser and server (types, API client, compatibility rule)
  server/                     ALL business logic (server-only)
    db.ts                     Schema, seeding, transactions
    orders.ts                 Order lifecycle (the heart of the app)
    templates.ts settings.ts  Catalogue and admin-editable settings (prices, simulation, categories)
    storage.ts                File storage by key + range-aware file serving
    secrets.ts admin.ts       Tokens, signing, encryption; admin auth, stats, lists
    providers/                generation.ts, payment.ts, email.ts — interfaces + mock implementations
tests/  e2e/                  Unit tests / browser tests
```

## Order lifecycle

```
draft ──start preview──▶ preview_pending ──▶ preview_ready ──pay──▶ video_pending ──▶ video_ready
                               │                                        │
                               ▼                                        ▼
                         preview_failed ──retry──┘               video_failed ──retry (no new payment)──┘
```

- A draft is created on the customer's first real action and holds 1–3 animals, each with 1–6 photos.
- **One free preview per order**: starting the preview locks animals, photos and adventure. Trying another
  adventure means a new order.
- Paying stores the e-mail, records the payment, starts the video job and sends the confirmation e-mail
  containing the secure link. When the film is ready a second e-mail is sent (exactly once).
- After delivery: free watermark removal, optional paid 4K upgrade, public share link.

`syncOrder()` in `orders.ts` advances an order by polling its current job. Today it runs whenever the order
is read (customer page polling every 1.5 s, or the admin). In production a worker or a provider webhook
should call the same function — nothing else changes.

## Guest access and privacy

- Access token: 256 random bits in the URL (`/commande/<token>`). Only its SHA-256 hash is stored.
- An AES-GCM encrypted copy is kept from payment onwards so the "film ready" e-mail can contain the link.
- Order pages send `Referrer-Policy: no-referrer` and are `noindex`.
- Uploads are decoded and **re-encoded** to JPEG (strips EXIF/GPS and anything that is not an image), capped at
  15 MB / 2048 px, stored under random names in `data/uploads/<orderId>/`, and served only by
  `/api/orders/<token>/photos/<id>`.
- Sharing uses a separate random `share_id` (`/film/<shareId>`): it exposes the video only — never photos,
  e-mail or the order.
- Admin: password from `ADMIN_PASSWORD`, HMAC-signed HttpOnly SameSite=Strict cookie (12 h), login throttling.
  Every `/api/admin/*` route re-checks the cookie. In production the app refuses to run with the dev password
  or without `SESSION_SECRET`.

## Generation interface (`src/server/providers/generation.ts`)

```ts
interface GenerationProvider {
  id: string; simulated: boolean; paid: boolean;
  estimateCostCents(req): number;
  submit(req): Promise<{ providerJobId, estimatedCostCents }>;   // returns immediately
  poll(providerJobId): Promise<{ status, progress, resultFile?, errorCode?, actualCostCents? }>;
}
```

`GenerationRequest` carries the job kind (`preview_image` | `video`), the template slug and scene prompt, the
optional customer prompt, the animals with their reference photo storage keys, and output specs
(9:16, 20 s, 1080p or 4K).

The **mock provider** behaves like a remote service: it keeps its own table (`mock_provider_jobs`) and derives
status/progress from timestamps, so jobs survive restarts and reloads. It supports configurable latency,
random failure rate, "force next failure", and fictional cost figures. Its preview is a local montage of the
customer's photos on the adventure poster stamped "SIMULATION"; its video is the placeholder clip.

### Real film provider: Magi-2
`providers/fal.ts` implements `Magi2Provider` (id `magi2`, video only), with its own state and spend table, `fal_jobs`.

- **Routing:** the preview uses `GENERATION_PROVIDER`, the film uses `VIDEO_GENERATION_PROVIDER`
  (`configuredProviderId(kind)`).
- **Who gets a real film:** a paid provider is used for an order only if `orders.real_generation = 1`, meaning it was
  paid from this PC or `PAID_GENERATION_SCOPE=all`. Otherwise the order falls back to mock.
- **Budget:** `GENERATION_BUDGET_USD` caps total spending.
- **Request fields:** `GenerationRequest` also carries an optional reference video (`referenceVideo`,
  `referenceVideoMode`), taken from the adventure's `production.referenceVideoUrl` or from an admin test.
- **Admin tests:** `POST /api/admin/production/magi/test` (Admin → Production).

Full guide: `PRODUCTION-MAGI2.md`.

### Adding a real provider
1. Implement `GenerationProvider` (e.g. `SeedanceProvider`) with `paid = true`, `simulated = false`.
   Read reference photos with `storage.path(key)`; write results with `storage.write("private/generated/...")`.
2. Register it in `REGISTRY`.
3. Set `GENERATION_PROVIDER=<id>` **and** `ALLOW_PAID_GENERATION=true`, plus its API key, in the environment.
4. Move polling to a worker/webhook that calls `syncOrder()`.

Payment (`payment.ts`) and e-mail (`email.ts`) follow the same pattern; the Stripe plan is described at the top
of `payment.ts`.

## Data model (SQLite)

`templates` (catalogue, translations as JSON per locale, media URLs, species, min/max animals, production JSON,
draft/published) · `orders` · `animals` · `photos` · `generation_jobs` (provider, status, progress, attempt,
estimated/actual cost, error, result) · `mock_provider_jobs` · `payments` · `emails` (outbox) · `settings`
(pricing, mock settings, categories). The schema is created on first start (`db.ts`); there is no migration
tool yet — during prototyping, delete `data/` to reset.

## HTTP API

Customer (token in the path is the credential) — full list at the top of
`src/app/api/orders/[token]/[[...path]]/route.ts`:
`POST /api/orders`, `GET /api/orders/:token`, animals/photos CRUD, `PUT …/adventure`, `POST …/preview`,
`POST …/retry`, `POST …/pay`, `POST …/upgrade`, `POST …/options`, `POST …/erase`, `GET …/preview`, `GET …/video[?download=1]`,
`GET …/emails` (simulation only).

Public: `GET /api/catalog`, `GET /api/films/:shareId`, `GET /api/media/:name`.

Admin (cookie): `POST login|logout`, `GET overview`, `GET orders`, `GET orders/:id`, `POST orders/:id/retry`,
`GET jobs[?failed]`, `POST jobs/test`, `GET|POST templates`, `PUT|DELETE templates/:id`, `POST media`,
`GET|PUT settings`, `POST maintenance/reset-limits|purge`, `GET emails`.

Errors are `{ "error": "<code>" }`; codes are translated in `messages/fr.json → errors`.

## Rendering and caching

Cache Components is on. The homepage is prerendered; its catalogue and prices come from
`loadPublicCatalog()` (`"use cache"`, tag `catalog`), which the admin API invalidates on every template, price
or category change. Flow pages are static shells whose client components talk to the API. Pages that read the
URL token or cookies are wrapped in `<Suspense>`.

## Internationalisation

All customer text is in `messages/fr.json`; template titles/descriptions are stored per locale in the database.
To add a language: add it to `src/i18n/config.ts`, create `messages/<locale>.json`, register it in
`src/i18n/index.ts`, add translations to templates in the admin. Locale-prefixed URLs (`/en/...`) are not built
yet — see `ROADMAP.md`.

## Environment

See `.env.example`. Development falls back to safe defaults; production requires `APP_URL`, `ADMIN_PASSWORD`,
`SESSION_SECRET` and a persistent `DATA_DIR`.

## Launch safeguards (`src/server/limits.ts`, `orders.ts`, `settings.ts`)

All values live in the `limits` setting (admin → *Prix & simulation* → *Garde-fous*); the defaults in
`DEFAULT_LIMITS` are provisional and await the owner's decision.

| Safeguard | Default | Where |
| --- | --- | --- |
| Orders started per address per hour | 30 | `POST /api/orders` |
| Photos uploaded per address per hour | 120 | `POST …/animals/:id/photos` (also rejects on `Content-Length` before reading the body) |
| Free previews per device per day | 3 | `POST …/preview` (checked before, counted only if the preview really starts) |
| Free previews per address per day | 20 | same |
| Generation attempts per preview / film | 3 | `retryGeneration`; admin retry passes `force` |
| Retention of unpaid creations | 7 days without activity | `purgeUnpaid` |

- **Counters** are fixed windows in the `rate_limits` table, keyed by an HMAC of the address or device id (no raw
  address is stored). The device id is a signed, random, HttpOnly cookie (`mpm_device`) set when an order is created;
  it is strictly functional. There is deliberately **no bypass**: the e2e suite resets counters through the admin API
  (`e2e/global-setup.ts`), the same button the owner has.
- **Address** comes from `X-Forwarded-For` / `X-Real-IP` (`clientAddress`), so production needs a trusted front
  proxy that overwrites that header. Like `exclusive()`, the design assumes one server.
- **Retry cap.** When a paid film has failed the maximum number of times the customer can no longer retry; the order
  is flagged *À traiter* in the admin order list and the customer gets the `failedFinal` e-mail.
- **Failure e-mail.** Every transition to `video_failed` goes through `failVideo()`, which sends one e-mail per
  failed attempt (guarded by `orders.failure_email_attempt`). Preview failures send nothing: no address is known yet.
  Status only advances when someone views the order (customer page or admin), so the e-mail leaves at that moment
  until a worker exists.
- **Purge.** `purgeUnpaid` deletes every order with no `paid_at` whose `updated_at` is older than the retention
  period — drafts and unpaid previews alike — under the per-order lock. It runs at most hourly, piggy-backed on order
  creation (`maybePurge`), and on demand from the admin. Paid orders are never purged.
- **Customer deletion** (`POST /api/orders/:token/erase`, policy in `erasePolicy`): unpaid and idle → the whole
  order; film delivered → photos and preview image only, the film stays; generation running or paid film failed →
  refused (the photos are needed to finish). Deleting an order removes its files, animals, photos, payments and
  e-mails; `generation_jobs` rows are kept without their file so cost totals stay correct.
- **Schema changes** without a migration tool: new columns are listed in `ADDED_COLUMNS` (`db.ts`) and added on
  start-up if missing.
