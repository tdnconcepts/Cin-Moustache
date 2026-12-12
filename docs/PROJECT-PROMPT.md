# MyPetMovie — complete project brief (prompt for an AI assistant or a new collaborator)

> Paste this whole document at the start of a new session. It describes the product, the rules, the code, what is
> done, what is in progress and what comes next. State as of 11 December 2026.

---

## 1. Who you are working for and how to talk to them

- The owner is French, a non-developer product person who works with one colleague. **Reply in French**, in plain
  language, with no jargon and no unnecessary detail. Say clearly what was done, what was not, and what you need from them.
- The project lives on the owner's Windows 11 PC: `C:\Users\PC\Documents\MYANIMALS`. It is not a git repository.
- The owner sometimes asks for things in English; the product itself is French-first.

## 2. The product

**MyPetMovie** is a French consumer website. Users upload photos of their pet, choose an "adventure" (skiing,
dancing, superhero, space, firefighter, DJ… 16 in the catalogue), get a **free personalised preview image**, pay,
and receive a **20-second vertical (9:16) film** starring their pet, which they can download and share.

- Target audience includes people aged 45+ who have never used an AI tool.
- Guest orders, no account; each order has a secret link.
- **We sell an emotional experience, never "an AI tool"**: no technical AI wording in the customer UI.
- Brand vocabulary is cinema (posters, tickets, "Avant-première"), warm colours: cream `#fbf3e4`, ink/aubergine
  `#2a1b33`, apricot accent `#f2793a`, night `#1e1329`. Fonts: Fraunces (headings), Figtree (text). See `docs/DESIGN.md`.

## 3. Non-negotiable rules (from the owner)

1. **No spending without explicit approval**: no paid AI generation API, no paid service (payment, e-mail,
   hosting, credits). Mock/simulated providers are the default and a "double lock" (`ALLOW_PAID_GENERATION=true`
   plus provider choice) prevents accidental paid calls (`src/server/providers/generation.ts`).
2. **Never present simulated output as a real personalised generation.** Keep labels such as "Simulation",
   "Visuel provisoire", "Illustration", "Images d'illustration", "prix de test".
3. **No fabricated reviews, customer counts or testimonials**, and no first-person "customer voice" marketing hooks.
4. **No real payments, no public deployment, no chargeable external service** without the owner's approval.
5. Pricing is not final: all prices are configurable and displayed as test prices.
6. Customer photos are private: stored under `data/`, re-encoded, served only through token-checked routes, never from `public/`.
7. Admin is protected and separate from the customer site.
8. Original characters, costumes and music only; no existing franchise; commercially usable assets only.
9. **Magnific** (Freepik's AI platform) may be used **only through the owner's own Chrome** (Claude in Chrome
   extension), **only for credit-free generations** (e.g. Kling 2.5 at 720p in Relax mode, Google Nano Banana 2.1 at
   1K in Relax mode, both labelled "Credit-free"). Never spend credits, never use the Magnific MCP connector, and
   don't keep proposing paid options. All Magnific audio models cost credits.
10. Downloading files needs the owner's OK (state name, source, size). Don't install new npm packages without asking.

## 4. Tech stack and conventions

- **Next.js 16 App Router** with **Cache Components** enabled. It differs from older Next.js: read
  `node_modules/next/dist/docs/` before using an unfamiliar API (see `AGENTS.md`). Request- or DB-dependent UI must
  be inside `<Suspense>` or in client components calling the API; the public catalogue is cached with tag `catalog`.
- React 19, TypeScript, Tailwind CSS 4 (tokens in `src/app/globals.css` `@theme`).
- SQLite through Node's built-in `node:sqlite` — `data/mypetmovie.db`. Schema is created/extended at start-up
  (additive only; `ADDED_COLUMNS` in `src/server/db.ts`). No migration tool.
- `sharp` for images, `ffmpeg`/`ffprobe` (in PATH) for video, Playwright for tests and for rendering ads.
- Business logic in `src/server/*` (server-only); shared types in `src/lib`. Errors: `throw new AppError(code)`;
  the UI translates `errors.<code>`.
- **All customer-facing text lives in `messages/fr.json`** (the internal admin is the only exception).
- UI and code comments in **French**; documentation in **English**.
- Read first: `CLAUDE.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DESIGN.md`,
  `docs/ROADMAP.md`, `docs/LAB.md`.

### Verify before saying "done"
`npm run typecheck && npm run lint && npm test && npm run test:e2e`, plus `npm run build` after touching routing or
server components. Look at `e2e/.screens/*.png` for visual changes. The e2e suite can target a server with
`E2E_BASE_URL` (a private `next dev -p 3001` is typical; use a separate `DATA_DIR`, e.g. `data-e2e/`, to avoid
polluting the live database).

## 5. What exists today

### 5.1 Customer site (complete, simulated end to end)
- Home page (hero with 3 posters + a "Votre animal" polaroid of a demo cat), catalogue of 16 adventures with photoreal
  **illustration images and 5 s clips** (made free in Magnific, tagged "Illustration"), creation wizard (1–3 animals,
  1–6 photos each), free preview, checkout (mock payment), progress page, film page, share page `/film/<shareId>`,
  legal page placeholders.
- Order lifecycle: `draft → preview_pending → preview_ready → (pay) → video_pending → video_ready`, with failure and
  retry states. `syncOrder()` in `src/server/orders.ts` polls the provider job.
- Safeguards: rate limits (orders, uploads, previews per device/address), retry caps, purge of unpaid creations,
  customer self-deletion. See `docs/ARCHITECTURE.md`.
- Providers: `generation.ts` (mock + interface `GenerationProvider`), `payment.ts` (mock; Stripe plan in comments),
  `email.ts` (mock outbox).
- Tests: Vitest unit tests (`tests/`) and Playwright e2e (`e2e/`, desktop + phone).

### 5.2 Marketing videos (done)
- `marketing/facebook/build.mjs`: 17 s motion-design ad (3 steps, adventure carousel, end card).
- `marketing/facebook/build-viral.mjs`: 15 s full-screen montage cut on the beat, the "Votre animal" polaroid, end card.
- Both render HTML frames with Playwright + ffmpeg, export 9:16 and 4:5, always show "Images d'illustration".
- Music: "Happy Ukulele" by BombinSound (Pixabay licence, no Content ID, no credit required), see
  `marketing/facebook/MUSIC-LICENSE.md`. Sound effects are synthesised locally by `marketing/facebook/audio.mjs`
  (modes: default soundtrack, `SCENE=viral`, `SCENE=cues` driven by a JSON list).

### 5.3 Production lab (CLI version, done; being moved into the admin)
- `lab/` folder: `lab.mjs` CLI (new run, attach output, score, compare side by side, assemble a 20 s test film,
  cost model, HTML report), recipes for 3 adventures (ski, danse, super-heros), one reference animal (a generated
  ginger cat), 6 baseline runs (Nano Banana 2.1 image → Kling 2.5 720p video).
- `docs/LAB.md`: research on methods (A: personalised image → image-to-video; B: reference video with
  motion transfer / character replacement; C: several short shots assembled), API price benchmark with sources,
  cost per finalised order (target **< €2.50**, very sensitive to the free-preview → purchase conversion rate),
  evaluation grid (fidelity / motion / realism 1–5 + defect tags), recommendations.
- Key numbers (theoretical, API prices Dec 2026): Kling 2.5 1080p ≈ $0.07/s, 720p ≈ $0.042/s; Nano Banana ≈ $0.039–0.08
  per image; Seedream 4 edit ≈ $0.03; Kling Motion Control 2.6 ≈ $0.07/s (720p); Wan 2.2 Animate Replace ≈ $0.12 per
  real second (720p). Stripe ≈ 1.5 % + €0.25 per standard EEA card (Apple/Google Pay at card rate). VAT 20 %.
- The owner and a colleague will run the real (free) generation tests by hand in Magnific.

### 5.4 "Centre de contrôle" — internal workspace at `/admin` (IN PROGRESS)
The owner asked for a full internal tool for two people. Built so far (foundation):
- **Individual accounts** (`src/server/auth.ts`): scrypt passwords, server-side sessions (cookie `mpm_admin`, only a
  hash stored), first-run screen to create the owner account with the installation password `ADMIN_PASSWORD`; the
  shared password no longer logs in in production once an account exists (still works in development for tests).
  Owner can add members (temporary password shown once), reset, suspend. **Audit log** (`audit_log`) of who did what,
  **comments** on any object.
- **Admin reachable only from this PC by default** (blocks tunnel/proxy requests); remote access requires
  `ADMIN_REMOTE_ACCESS=true` and optionally `ADMIN_ALLOWED_HOSTS` — never enable without the owner's approval
  (plan: tunnel with an access-control layer such as Cloudflare Access, then the env flags).
- New tables (`src/server/schema-workspace.ts`): users, sessions, audit_log, comments, recipes, recipe_versions,
  template_versions, lab_* (references, photos, runs, outputs, scores, films), tasks, productions,
  marketing_assets, marketing_renders, funnel_events. Per-section extra schema files: `src/server/schema/*.ts`.
- API split by section: `src/app/api/admin/[...path]/route.ts` dispatches to `src/server/admin-api/{core,team,lab,
  studio,production,finance,marketing,commerce}.ts` (`core` keeps the historical endpoints and response shapes).
- Shared modules: `src/lib/recipe.ts` (flexible recipe = ordered segments, generated or edit, any count/duration —
  do NOT hardcode "3 shots of 5 s"), `src/lib/costing.ts` (cost engine, unit economics, break-even),
  `src/server/models-config.ts` (model catalogue `content/models.catalog.json`, finance assumptions
  `content/finance.defaults.json`, editable overrides in `settings`), `src/server/recipes.ts` (versions, optimistic
  locking, validation draft → review → validated by the other person, promote to an adventure's production config),
  `src/server/tasks.ts` (persistent task queue with atomic lease, retry/backoff, blocked state, resume after crash;
  worker started in `src/instrumentation.ts`, handlers registered via `src/server/task-handlers.ts`),
  `src/server/media/assemble.ts` (async ffmpeg film assembly: clips, intro photo, cards, music + SFX, always-on
  "SIMULATION"/"LABO" stamp, optional watermark).
- UI: `src/components/admin/ControlCenter.tsx` (sidebar, state in the URL so links can be shared), `ui.tsx` (kit:
  cards, stats, tables, tabs, modal, drop zone, stars, comments, activity, toasts), `.cc-*` CSS classes in
  `globals.css`. Sections done: **Tableau de bord**, **Commandes** (list, detail, comments, history, outbox),
  **Équipe** (members, journal, my account), **Paramètres** (prices, simulation, safeguards, access status).
- Unit tests: `tests/auth.test.ts` (8 passing).

**Not built yet (stubs only)** — this was being done by parallel sub-agents when the previous session ended, and
none of their work was saved:
1. **Laboratoire IA** in the UI: import `lab/` data into the DB (idempotent), real-animal references with photo
   upload, fast "new run" flow (composed prompt + copy buttons for Magnific, theoretical cost, timer), drag-and-drop
   import of images/videos (single and batch), scoring by both people, defect tags, comments, "best generation" per
   segment, side-by-side comparison with **synchronised video playback**, test-film assembly, "turn into a production
   recipe", session checklist for the evening tests.
2. **Studio d'aventures**: create/edit/duplicate/test/preview/publish adventures without code; structured recipe
   editor (segments, prompts, models/providers, references, music/SFX, edit instructions, species and animal count),
   estimated vs measured costs, version history with restore, validation and publication workflow. The current
   Studio is a transitional port of the old editor (raw production JSON).
3. **Production**: multi-segment simulated pipeline (one task per shot, assembly, delivery), per-shot retry, cancel,
   resume, spend caps and emergency stop, error classification, simulated provider `pipeline-sim` bridging to the
   unchanged order flow (default stays `mock`), UI for queue and productions.
4. **Finances**: editable assumptions with sources, unit-economics waterfall, simulator, per-adventure and per-model
   profitability, conversion sensitivity, and a strict separation **théorique / mesuré au labo / réel / simulé (fictif)**.
5. **Marketing Factory**: turn the two ad scripts into one renderer with formats (montage, avant-après, compilation,
   aventure, étapes), hook variants in batch, 9:16 + 4:5 exports, asset library with source/licence, history of
   productions and of manual posts (TikTok/Instagram/Facebook).
6. **Commercial readiness (prepare, never activate)**: Stripe via REST behind a double lock (`ALLOW_REAL_PAYMENTS`),
   Apple Pay / Google Pay notes, transactional e-mail templates with admin preview, first-party funnel tracking,
   `sitemap.ts`/`robots.ts` that forbid indexing unless `SITE_INDEXABLE=true`, i18n plan, readiness checklist,
   `docs/COMMERCE.md`.
7. Then: update `e2e/admin.spec.ts` and `e2e/global-setup.ts` for the new login and navigation, write
   `docs/WORKSPACE.md` (control centre, accounts, remote-access architecture), update `ARCHITECTURE.md`/`DECISIONS.md`,
   run the full verification, rebuild, restart the shared server.

A full brief for each of these sections was written as agent instructions; the contracts above are the reference.

## 6. Running things on the owner's PC

- Shared server (production build): `set -a && . ./.env.share.local && set +a && npm run build`, then `npm start`
  (port 3000). The current build dates from 8 December and does **not** include the control centre yet.
- Temporary public link: `cloudflared tunnel --no-autoupdate --url http://localhost:3000`
  (`C:\Program Files (x86)\cloudflared\cloudflared.exe`). Each restart gives a new random `*.trycloudflare.com` URL
  (the random words are chosen by Cloudflare). It only works while the PC and the session run.
- Test server: `DATA_DIR=data-e2e npx next dev -p 3001` (`data-e2e/` is a copy of the database, git-ignored).
- **Never** modify `data/` by hand. A backup was taken: `data/backups/mypetmovie-2026-12-08-avant-centre-de-controle.db`.
- Development installation password: `mypetmovie-dev` (dev only; production refuses it).

## 7. Decisions still owed by the owner
Final prices and refund policy; generation provider(s) and budget per film after the lab tests; whether to enable
remote admin access for the colleague; legal texts (CGV, privacy, cookies); hosting and domain; real payment and
e-mail providers; real example films to replace the illustrations.

## 8. What to do next (suggested order)
1. Finish the control centre sections in the order that serves the evening tests: **Laboratoire**, then **Studio**,
   then Production, Finances, Marketing Factory, commercial readiness.
2. Integrate, test (unit + e2e + build), document, restart the shared server, give the owner the new link.
3. After the owner's tests, recalibrate costs with measured data and propose the production pipeline (still
   behind the spending lock until approved).
