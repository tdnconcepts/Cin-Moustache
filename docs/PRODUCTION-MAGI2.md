# Real films with Magi-2 (fal.ai)

Magi-2 (`sand-ai/magi-2/reference-to-video` on fal.ai) generates the paid film. It was chosen on 2026-12-12; see
`DECISIONS.md` and `RD-VIDEO-BENCHMARK.md`. The free preview stays simulated: Magi-2 makes video only.

## Turn it on

Add to `.env.local`, then restart the site:

```
FAL_KEY=...                       # already present for the lab
VIDEO_GENERATION_PROVIDER=magi2   # film = Magi-2; the preview keeps GENERATION_PROVIDER (mock)
ALLOW_PAID_GENERATION=true        # the double lock: without it, Magi-2 is refused
GENERATION_BUDGET_USD=10          # hard cap on everything the site sends to fal (0 = nothing can leave)
# PAID_GENERATION_SCOPE=all       # optional; see below
```

To turn it off, remove `VIDEO_GENERATION_PROVIDER` or set `ALLOW_PAID_GENERATION=false`.

## Who can trigger a real film

Payment is still simulated, so anyone who reaches the site could "pay" and start a real $2 film.

- **By default (`PAID_GENERATION_SCOPE` unset = `local`):** only orders paid from this PC, at `localhost` and not
  through the tunnel, go to Magi-2. Every other order gets the simulated film. The decision is stored on the order
  (`orders.real_generation`), so retries follow it.
- **`PAID_GENERATION_SCOPE=all`:** every order goes to Magi-2. Use it only with a low budget cap, or once real
  payment exists.

## Budget cap

- Before each request, the provider reserves its cost (seconds × $0.10) in the `fal_jobs` table, inside a
  transaction.
- If the reserved total would pass `GENERATION_BUDGET_USD`, the request is refused (`generation_budget_reached`).
  - For a customer order, the film is marked failed, and the customer can retry later without paying again.
  - The admin test page shows the remaining budget.
- A request that fal rejects on input (4xx) releases its reservation. Everything else stays counted, conservatively.
- The cap counts only the site's own spending. The lab ledger (`lab/bench/ledger.json`) is separate, but both use
  the same fal balance.

## Admin test page

Go to **Admin → Production → Essais de film**. It is reachable from this PC only, like the whole admin. A test needs:

- 1 to 10 photos of the animal.
- An optional adventure: its scene prompt, length and reference video are reused.
- An optional real video of the animal (use case B: keep the video, change only the action).
- Free text and a length (4–30 s).

Results play on the same page. Files are stored in `data/private/tests/<id>/`. Photos are re-encoded without
metadata. Videos are re-encoded to H.264 at 720 px, silent, without metadata, cut at 30 s.

## Adventure settings (Admin → Studio → an adventure → "Film")

| Field | Meaning |
| --- | --- |
| `durationSeconds` | Film length sent to Magi-2. It is clamped to 4–30 s. |
| `scenePrompt` | What happens, the setting and the camera, preferably in English. Don't describe the animal: its identity comes from the customer's photos. |
| `referenceVideoUrl` | Optional. Turns the adventure into a "video template": Magi-2 follows that clip's staging and swaps in the customer's animal (use case C). Accepts `/api/media/<id>.mp4` (uploaded) or `/media/templates/...mp4`. |

The customer's free text (the "sur mesure" adventure) is appended to the scene prompt.

## What is sent to fal

- **Customer photos:** at most 10, re-encoded to 1536 px JPEG and sent as data URIs.
- **Reference video:** uploaded to fal storage with a 24 h expiry.
- **Retention:** every call carries `X-Fal-Store-IO: 0`.
- **Result:** downloaded once into `data/private/generated/`, then served only through the token-checked routes.

## Known limits

- **Speed:** about 7–13 min per clip. The order page shows a time-based progress bar.
- **Content filter:** fal's filter can refuse a request (`content_refused`), not deterministically. The customer can
  retry up to the attempt limit.
- **4K:** Magi-2 tops out at 1080p. The 4K option is still only recorded, not produced.
- **Privacy page:** before any real customer, `legal.privacy` in `messages/fr.json` must name fal.ai as a processor
  of the photos. It is still a placeholder.
