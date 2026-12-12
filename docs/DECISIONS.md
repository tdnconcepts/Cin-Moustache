# Decisions

Short record of choices made in the first build, so they can be challenged knowingly.

1. **Single Next.js app** (pages + API) rather than separate front/back. Simplest to run on one PC and to
   deploy; the decoupling the brief asks for is achieved in code (`src/server/providers`, `src/server/orders`)
   rather than in infrastructure.
2. **SQLite via `node:sqlite`**. No native compilation on Windows, no service to install. Node still flags the
   module as experimental (a console warning). All SQL is confined to `src/server/*`; moving to Postgres for
   multi-instance cloud hosting is a contained job.
3. **Guest orders with a capability link**, no accounts. A future customer library can attach orders to an
   account by e-mail without changing the order model.
4. **One free preview per order, then the order locks.** Keeps the free tier bounded once generation has a
   real cost. A per-e-mail/device limit will be needed too (see roadmap).
5. **Job state derived from timestamps, synced on read.** No in-memory timers or background process, so
   "close the site and come back" works even across restarts. Trade-off: the "film ready" e-mail is sent when
   something next reads the order; a worker fixes this in production.
6. **Mock preview = local montage of the customer's photos + big "SIMULATION" stamp.** It proves the upload
   pipeline end to end without pretending to be a generation.
7. **Placeholder media are drawn locally** (SVG → sharp → ffmpeg). No stock or generated assets were bought or
   downloaded. They are deliberately illustrated, and labelled, so nobody mistakes them for product output.
8. **Home-made i18n** instead of a library: ~40 lines, no version risk with the new Next.js. URLs are French
   and unprefixed for now.
9. **Admin is a single password-protected page**, French only, text not in the dictionary. Internal tool.
10. **Sharing uses a separate public id** so a shared film can never leak photos or the order.
11. **Watermark and 4K are flags in mock mode.** The watermark is an overlay in the player; the downloaded mock
    file is the same clip. Real watermarking/upscaling belongs to the generation pipeline.
12. **Checkout card fields are read-only test values.** Nobody should type a real card into a prototype.
13. **Test prices** 9,90 € (film) and 4,90 € (4K) are placeholders chosen only to exercise the UI.
14. **Cache Components kept on** (the Next.js 16 default) rather than disabled, to stay on the framework's
    forward path; it dictates the Suspense/"use cache" patterns described in `ARCHITECTURE.md`.
15. **Catch-all API routes** for orders and admin keep the route table readable in one file each.

## Launch safeguards (December 2026)

- **Preview cap keyed on device + address, not e-mail.** No e-mail is known before checkout, and asking for one
  before the free preview would change the funnel; that remains the owner's call.
- **Limits are checked, then counted only on success**, so a refused or invalid preview request never uses up a
  visitor's allowance.
- **Unpaid previews are purged with drafts.** They hold the same private photos; the preview screen tells the
  visitor how long they are kept.
- **A paid film that failed cannot be erased by the customer**, because retrying needs the photos. They can erase
  the photos once the film is delivered.
- **Generation rows survive order deletion** (without files) so provider cost reporting is not rewritten by purges.
- **No test bypass for limits.** Tests reset counters through the authenticated admin API instead.

## Animal counter (December 2026)

The owner asked for a counter on the home page; a simulated one that climbs by itself was ruled out (it would be a
fabricated customer count). The counter is real: `settings.animal_count` only increases when a preview from a
**non-simulated** generation becomes ready, exactly once per order, and no screen can edit it. It is cumulative
(purges and customer deletions do not lower it) and hidden on the home page below `limits.counterMinAnimals`.
The owner then chose to show it from the start (default threshold 0, with a dedicated "0 for now" sentence).
In mock mode it stays at 0. The client component only animates up to the exact value.

## Illustration posters (December 2026)
- The catalogue and the home "photo → film" pair now use photoreal **illustration images** (`example.webp`,
  `before-example.webp`), made with the owner's own image tool on credit-free generations, with the owner's approval.
  Sources live in `assets/examples-src/<slug>.png`; `npm run examples` (`scripts/import-examples.mjs`) converts them.
- They are **not** output of our pipeline and not customer films, so they carry an "Illustration" tag (same
  `NEXT_PUBLIC_PLACEHOLDER_MEDIA` gate as "Visuel provisoire") and a note under the proof block and the catalogue.
  Remove the tag only when the images come from the real generation pipeline.
- The drawn `poster.webp` stays on disk: the mock preview is composed on it, so a simulated preview can never be
  mistaken for a photoreal result. `applyIllustrations()` in `db.ts` switches each template's `poster_url` once
  (tracked in the `illustrations` setting), so an admin's later choice is never overwritten.
- While a template shows an illustration poster, its drawn default clip (`preview.mp4`) is hidden from the public
  catalogue (`toTemplateView`); a clip uploaded in the admin shows again. The customer's film `<video>` no longer
  uses the template poster, so the illustration cat never fronts someone's own film.
- **Illustration clips** (same rules): `assets/examples-src/<slug>.mp4` (5 s, animated from the illustration poster
  with credit-free generations in the owner's image tool) → `npm run examples` → `public/media/templates/<slug>/example.mp4`
  (540x960, muted). `applyIllustrationClips()` in `db.ts` switches each template's `video_url` once (setting
  `illustration-clips`); a clip chosen in the admin is never overwritten. They play under the same "Illustration" tag.

## Facebook ad (marketing/facebook)
- `node marketing/facebook/build.mjs` renders a 17 s motion-design ad (9:16 + 4:5): every frame is HTML (site fonts and
  colours) captured by Playwright, assembled by ffmpeg. Adventure shots use `clips/<slug>.mp4`, else the still image.
- Sound: `audio.mjs` synthesises an original soundtrack (pop loop + sound effects timed to the edit), so no licence
  is needed. The owner preferred real music: `music.mp3` is a free Pixabay track (details and licence in
  `marketing/facebook/MUSIC-LICENSE.md`) chosen because it is **not** Content ID registered, so paid ads are not
  flagged. When `music.mp3` exists, only the sound effects come from `audio.mjs` (`STEM=sfx`) and are mixed on top.
  The mix is normalised to -14 LUFS. Delete `music.mp3` to go back to the fully synthesised soundtrack.
- `build-viral.mjs` is the second cut (15 s): full-screen example clips cut on the beat of `music.mp3` (the track is
  ~150 BPM; it starts at 24.38 s so its break covers the hook and the drums come back on the first clip), with the
  "Votre animal" photo flying into a polaroid that stays top-left, then the same end card. Its sound effects come from
  `audio.mjs` with `SCENE=viral`. Outputs `out/mypetmovie-viral-9x16.mp4` and `-4x5.mp4`.
- The ad shows illustration footage with a visible "Images d'illustration" line. It must not run before the real
  generation exists (no paid service or public deployment without the owner's approval).

## Production lab (`lab/`, December 2026)
- The search for the real generation pipeline happens in a standalone `lab/` folder, not in the site: the owner asked
  for the site to stay untouched. It has its own JSON records (one `runs/R000N/run.json` per attempt) so runs are
  readable and diffable without a database.
- Every run stores prompt, parameters, inputs, timings, credits shown and the **theoretical API cost** with its source,
  so free Magnific tests can be priced as if they ran through an API.
- Only models showing "Credit-free" in the owner's Magnific UI are used (see the `magnific-free-only` rule); nothing
  is paid until the owner approves a budget. Lab films are watermarked "LABO · TEST INTERNE".
- Film format studied: 2 s intro with the customer's photo + three 5 s AI shots + 3 s end card = 20 s, so only 15 s
  is generated. Details, costs and recommendations: `docs/LAB.md`.

## Video model: Magi-2 (2026-12-12)
- After the fal.ai benchmark (`docs/RD-VIDEO-BENCHMARK.md`), the owner chose **Magi-2**
  (fal `sand-ai/magi-2/reference-to-video`) as the model for the paid film, for both use cases
  A (adventure from the customer's photos) and B (editing the customer's own video).
- Why: the owner judged it the best result after watching the clips. It keeps the cat recognisable, outputs native
  1080p, and costs $0.10 per output second (about $2 for 20 s). Reference photos and videos are not billed, unlike
  Wan 3.0, which also bills the input video.
- Known limits:
  - About 7–13 min per clip, so it is not suited to the instant free preview.
  - fal's content checker gave non-deterministic false positives on home photos.
  - Some actions are not performed (the "geste drôle" came out almost identical to the original).
  - A 20 s single clip is not tested yet.
  - Wan 3.0 is the fallback candidate (faster, cheaper at 480p).
- Wired into the site on 2026-12-12 (`docs/PRODUCTION-MAGI2.md`), for the film only. The preview stays simulated.
  It is off until `.env.local` sets `VIDEO_GENERATION_PROVIDER=magi2`, `ALLOW_PAID_GENERATION=true` and a
  `GENERATION_BUDGET_USD` cap.
- While payment is simulated, only orders paid from the owner's PC get a real film (`PAID_GENERATION_SCOPE=local`).
  Otherwise anyone on the tunnel could spend the fal balance with a fake payment.
- No customer-facing length picker was added: a choice of length changes the price and the copy, which are the
  owner's decisions. Length is set per adventure in the Studio and freely on the admin test page.
