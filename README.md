# MyPetMovie

> « Votre animal. La star de son propre film. »

Consumer website where people upload photos of their pet, pick an adventure, get a **free
personalized preview image**, then buy a **20-second cinematic vertical film** starring their own animal.

This repository is the first working prototype: the complete customer journey, an admin area and a
provider-independent backend. **Everything external is simulated** — no AI generation, no payment and
no e-mail leaves your machine, and nothing here can cost money.

## Start it (Windows, macOS or Linux)

Requirements: Node.js 24 (built and tested with 24.13; the built-in SQLite module needs a recent Node).
ffmpeg is only needed to regenerate placeholder clips.

```bash
npm install
npm run setup     # creates .env.local, generates placeholder media if missing
npm run dev       # http://localhost:3000
```

| Where | What |
| --- | --- |
| http://localhost:3000 | Homepage |
| http://localhost:3000/creer | Creation flow (upload → adventure → free preview → checkout → film) |
| http://localhost:3000/admin | Admin dashboard — dev password: `mypetmovie-dev` (see `.env.local`) |

Try the whole journey: upload any pet photos, choose an adventure, wait for the simulated preview
(~7 s), pay with the fake card, wait for the simulated film (~22 s), then download/share it.
In the admin, *Prix & simulation* lets you change prices, speed up or slow down the simulation and
force the next generation to fail to see the retry screens.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / run it |
| `npm test` | Unit tests (Vitest): order lifecycle, providers, security helpers |
| `npm run test:e2e` | Browser tests (Playwright) on desktop + phone; screenshots in `e2e/.screens/` |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm run media` | Regenerate placeholder posters and clips |

First Playwright run: `npx playwright install chromium`. The browser tests run against the local dev
server and write test orders into `data/`; stop the server and delete `data/` to start from a clean database.

`npm start` (production mode) refuses to run the admin with the development password or without
`SESSION_SECRET`: set real values in the environment first.

## What is simulated

| Service | Today | Later |
| --- | --- | --- |
| Image/video generation | `mock` provider: local montage + placeholder clip, clearly labelled "Simulation" | Seedance, Kling… behind the same interface |
| Payment | `mock` provider: no card data, nothing charged | Stripe (Apple Pay, Google Pay, cards) |
| E-mail | `mock` provider: stored in an outbox visible in the admin | Resend, Brevo, SES… |
| Prices | **Test prices** (9,90 € film, 4,90 € 4K), editable in the admin | Final pricing |
| Example media | Drawn placeholders, labelled "Visuel provisoire" | Real generated films |

A paid generation provider cannot be used by accident: it must be registered in code, selected with
`GENERATION_PROVIDER`, **and** unlocked with `ALLOW_PAID_GENERATION=true`.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — stack, folders, data model, order lifecycle, APIs, how to add a real provider
- [docs/DESIGN.md](docs/DESIGN.md) — brand, colours, typography, components, UX rules
- [docs/DECISIONS.md](docs/DECISIONS.md) — the choices made and why
- [docs/ROADMAP.md](docs/ROADMAP.md) — what remains before a commercial launch
- [public/media/README.md](public/media/README.md) — replacing placeholder media with real films
