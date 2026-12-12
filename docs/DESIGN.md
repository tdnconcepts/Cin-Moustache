# Design system

## Brand idea
A warm family brand that borrows the vocabulary of **cinema**, not of technology: posters, tickets,
clapperboards, "Scène 1", "Moteur… Action !", "Avant-première". The pet is the star; the site is the cinema.
Nothing should look like an AI SaaS dashboard: no gradients-as-decoration, no glass panels, no robot/sparkle-AI
iconography, no technical settings.

## Signature elements
- **The ticket** (`.ticket`): notched card used for anything *offered* — the free preview coupon on the
  homepage, the hero label, the offer box on the preview page. It is the one memorable shape; do not use it for
  ordinary cards.
- **The poster** (`.poster`): every visual is a 9:16 rounded poster with a deep shadow, sometimes tilted.
- **The clapper stripe**: dark diagonal-striped header, now only on the 404 "Scène" card.
- **Sprockets** (`.sprockets`): a row of film perforations as a quiet divider (footer).
- **Night mode for showtime**: video progress and the finished film are on the dark "cinema" background;
  everything before payment is on warm cream.

## Colour tokens (`src/app/globals.css`)

| Token | Hex | Use |
| --- | --- | --- |
| `cream` / `cream-deep` / `paper` | `#fbf3e4` / `#f3e5cd` / `#fffaf1` | Page, wells, cards |
| `ink` / `ink-soft` | `#2a1b33` / `#5d4b68` | Text (aubergine, not black) |
| `apricot` / `apricot-deep` / `apricot-soft` | `#f2793a` / `#c9521a` / `#fbdcc4` | The only accent: primary action, heading accent, selection |
| `night` / `night-soft` | `#1e1329` / `#33223f` | Cinema sections |
| `success` / `danger` | `#2f7d57` / `#b3261e` | States |

Contrast rules: primary buttons are **ink text on apricot** (white on apricot fails AA). Small orange text uses
`apricot-deep`. On night backgrounds use cream and plain `apricot`.

## Typography
- **Fraunces** (variable, soft axis) for headings — a friendly poster serif; italic for emphasis words.
- **Figtree** for everything else.
- Base size 17 px, body copy 1.05–1.2 rem, generous line height. Headings use `text-wrap: balance`.

## Components
`.btn` (`-primary`, `-ghost`, `-light`, `-lg`) · `.chip` (filters and segmented choices, `aria-pressed`) ·
`.field` · `.card` · `.eyebrow` (home hero only) · `.tag-sim` (the single style for every "Simulation / Visuel provisoire / prix
de test" label) · `.scroll-row` (snap carousel) · `Icon` (in-house stroke icon set) · `VideoPoster` ·
`PhotoToFilm` · `FlowShell` (stepper + sticky action bar).

## UX rules
- Mobile first; every tap target ≥ 44 px; one primary action per screen, in a sticky bottom bar during the flow.
- Plain French, *vouvoiement*, no jargon. Never mention models, prompts or "IA" settings to customers.
- Always say what is free and what is paid, before asking for anything.
- Video: nothing downloads before interaction (`preload="none"`), one video plays at a time, only the hero
  auto-plays (muted, when visible, never with reduced-motion).
- Motion is subtle (rise, reveal, sheen) and disabled under `prefers-reduced-motion`. Nothing decorative loops.
- Accessibility: visible focus ring (ink on light, cream on night), skip link, labelled controls, `aria-live` for
  progress and errors, real `<details>` for the FAQ, no drag gesture anywhere.

## Placeholder art
Since December 2026 the public posters are photoreal illustration images tagged "Illustration" (see DECISIONS.md, "Illustration posters"); the drawn art below remains the base of the simulated preview and the mock clips.

Two drawn mascots (Caramel the cat, Biscotte the dog) star in every placeholder poster so the "same pet, new
adventure" idea reads even before real films exist. They are scaffolding, to be replaced by photorealistic
examples; do not ship them as final brand art.

## Identity pass (December 2026)

A refinement of the v1 look, not a restyle: same palette, same fonts, same components.
Before/after evidence lives in `docs/identity/` (`before-after.png`, `logo-sheet.png`, `before/`, `after/`;
`backup/` holds the pre-pass sources as `.bak` files and can be deleted once the pass is accepted).

- **Logo.** Unchanged. `logo-sheet.png` shows it holds from 16 px to 180 px on cream and night. On an apricot
  background use the inverted version (ink ticket, apricot paw). Tab icons use a slightly bolder "small" drawing
  (`markSmall` in `scripts/generate-brand.mjs`): ticket edge to edge, bigger paw.
- **Brand files.** `src/app/favicon.ico`, `icon.svg`, `apple-icon.png` come from `npm run brand`;
  `src/app/opengraph-image.png` comes from `npm run brand:og` (needs the dev server, because it borrows the site
  fonts). The share image is brand-only on purpose: no animal or poster until real example films exist.
- **Heading accent.** One treatment everywhere: words wrapped in `*asterisks*` in `messages/*.json` are rendered by
  `<Accent>` as italic + colour (`apricot` on light, `gold` on night, `ink` on apricot). At most one accent per
  heading. The gold underline stays exclusive to the home hero.
- **Phone hero.** Title, then posters, then button, then lead text, so the star poster is visible on the first
  screen. Desktop layout is unchanged.
- **Motion.** `.reveal` (scroll-driven fade/rise, CSS only, skipped where unsupported or with reduced motion),
  `.lift` (poster hover, mouse only), `.sheen` (progress bar while a job is running) and twinkling stars on the two
  waiting screens. Nothing loops near text the visitor is reading.
- **404.** `src/app/not-found.tsx`: clapperboard "Scène 404", two exits (create a film, home).

## Simplification pass (December 2026)

Goal: remove the "generated" look and make the flow more guided. This pass supersedes the identity pass where they
differ. Before/after captures are in `docs/simplify/` (`backup/` holds the pre-pass sources as `.bak`).

- **One accent.** Lavender and gold are gone, with the twinkling stars, the floating posters and the gold underline.
  Apricot is the only vivid colour; notes use `cream-deep`, selected states use ink.
- **Boxes only for things you can tap.** Cards remain for adventures, choices and the checkout form. Steps, benefits
  and trust points are plain text with spacing. The ticket shape is used twice: hero label and price.
- **Eyebrow labels** only in the home hero. The clapper stripe left the step list (not clickable) and stays on 404.
- **Home page in six sections**: hero, steps + photo/film pair, adventures (8, then "voir les N"), price + trust,
  FAQ, final call. Anchors `#comment`, `#aventures`, `#questions` are unchanged.
- **One question per screen in step 1**: "who is it" (name, species), then "their photos", per animal, with an
  explicit "Retour" on every screen after the first. Name and species are saved on "Continuer" (no debounce).
  "Retour" from a just-added animal with no photo removes it. Draft resume opens the first animal without photos.
- **Photo tips** are three in-house SVG vignettes above the upload button (`PhotoTips` in `CreateWizard.tsx`).
- **Preview screen**: the pay button lives in the sticky bottom bar, so it is visible without scrolling; the
  "Simulation" tag sits on the image and "prix de test" next to the button.
- **Side-by-side instead of a slider**: `PhotoToFilm` replaces the draggable before/after.
