# MyPetMovie — notes for future development sessions

@AGENTS.md

Read `docs/ARCHITECTURE.md` first; `docs/DECISIONS.md` explains why things are the way they are.

## Product in one paragraph
French-first consumer site (target includes 45+ people who never used an AI tool): upload pet photos →
choose an adventure → free personalized preview image → pay → 20 s vertical film → download/share.
Guest orders, no account. We sell an emotional experience, never "an AI tool": no technical AI wording in the UI.

## Hard rules
- **No paid external service** (generation, payment, e-mail, hosting) without the owner's explicit approval.
  Mock providers are the default; keep the double lock in `src/server/providers/generation.ts`.
- **Never present mock output as a real personalized generation.** Keep the "Simulation" / "Visuel provisoire" /
  "prix de test" labels until the real thing exists.
- **No fabricated reviews, customer counts or testimonials.**
- No customer-facing text in components: everything goes in `messages/fr.json` (admin UI is the one exception).
- Customer photos are private: only ever served through token-checked routes, never from `public/`.
- Original characters/costumes/music only — no existing franchise in templates or prompts.

## Conventions
- Next.js 16 App Router with **Cache Components** on: request-dependent or DB-dependent UI must sit under
  `<Suspense>` or in client components that call the API; public catalogue data is cached with the `catalog` tag.
- Business logic lives in `src/server/*` (never imported by client components; shared types in `src/lib`).
- Errors: throw `AppError(code)`; the UI translates `errors.<code>`.
- UI and code comments are in French; docs are in English.
- Design tokens live in `src/app/globals.css` (`@theme`); follow `docs/DESIGN.md`.

## Verify before saying "done"
`npm run typecheck && npm run lint && npm test && npm run test:e2e` (dev server may already be running on :3000),
and `npm run build` after touching routing or server components. Look at `e2e/.screens/*.png` for visual changes.
