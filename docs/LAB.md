# Production lab: personalised 20 s pet films

Status on 2026-12-08: **lab built, baseline recorded, comparative tests not yet run.** The owner's Chrome could not
be reached from this session (the extension is signed in to a different claude.ai account), so the inventory of
free Magnific models and the new generations are still to do. Nothing has been spent, and no paid service has been
enabled.

The lab is separate from the site. It lives in `lab/`, does not import anything from `src/`, and does not touch the
site database.

## Goal

Find the most reliable, automatable and economical way to turn a customer's pet photos into a 20 s vertical
"adventure" film. The target is **under €2.50 per finalised order**, including images, video, regenerations, the free
previews of people who do not buy, and editing.

## What is in `lab/`

| Path | What it holds |
|---|---|
| `config/models.json` | Models that can be tested: kind, method, inputs, Magnific free status (`verified` / `unverified`), API price and its source URL |
| `config/cost-model.json` | Cost assumptions: shots per film, attempts per kept shot, preview conversion rate, exchange rate, target |
| `references/animals/<id>/` | Reference animals: photos and `meta.json`, which holds the description injected into prompts as `{animal}` |
| `recipes/<adventure>.json` | One recipe per adventure: structure (intro, shots, outro), per-shot image and motion prompts, wardrobe, style, identity clause, negative prompt, motion-reference clip, music, sound cues |
| `runs/R000N/` | One folder per generation attempt: `run.json` and the output file |
| `compare/` | Side-by-side sheets and videos |
| `films/` | Assembled 20 s films, watermarked "LABO · TEST INTERNE · PAS UN FILM CLIENT" |
| `report.html` | Browsable report of every run, comparison and film |
| `lab.mjs` | Command-line tool (all commands below) |

### A run record (`runs/R000N/run.json`)

Each run records:
- recipe, shot, method (A, B or C), step (`image`, `video` or `motion`), model and platform (`magnific-ui`, `api` or `local`);
- inputs: reference animal, parent run, motion-reference clip;
- the exact prompt and negative prompt (composed from the recipe), and all parameters;
- credits shown in the UI (0 = "Credit-free");
- timing: created, finished, elapsed, and time spent waiting in the Relax queue. Relax waits are not representative of API latency.
- theoretical API cost, at the tested resolution and at production resolution, with sources;
- outputs, with resolution and duration;
- evaluations and notes.

### Commands

```bash
node lab/lab.mjs new --recipe ski --shot s1 --step image --model nano-banana-2.1 --params '{"resolution":"1K","count":1}' --credits 0
#  → prints the run id, the composed prompt and negative to paste into Magnific, and the theoretical API cost
node lab/lab.mjs attach R0007 ~/Downloads/image.png --waited 40        # or a URL from Magnific's player
node lab/lab.mjs new --recipe ski --shot s1 --step video --model kling-2.5 --input R0007 --params '{"resolution":"720p","seconds":5}' --credits 0
node lab/lab.mjs fail R0008 --reason "six legs"                         # failed attempts count as regenerations
node lab/lab.mjs score R0008 --fidelity 4 --motion 3 --realism 4 --defects "paw morph; hat drifts" --by owner
node lab/lab.mjs compare R0008 R0011 R0014 --out ski-s1-video-models    # same reference and prompt, several models
node lab/lab.mjs assemble --recipe ski --shots R0008,R0010,R0012 --name Caramel
node lab/lab.mjs cost --conversion 0.10
node lab/lab.mjs report                                                  # then open lab/report.html
```

## Methods studied

### A. Personalised image, then image-to-video (current baseline)
1. An image-edit model (Nano Banana, Seedream…) takes the pet photo(s) and the shot prompt and draws the pet in costume
   in the scene.
2. An image-to-video model (Kling, Seedance…) animates that image for 5 s.

**Strengths:**
- It is the method behind the site's 16 example clips (Nano Banana 2.1, then Kling 2.5 720p), and it already works for a ginger cat.
- Identity is fixed by the still image. The video model mainly has to preserve it.
- It is the cheapest method that is fully available through API (see costs).
- The still image doubles as the **free preview** offered on the site.

**Risks:**
- Identity drifts during motion: the face changes, markings move, paws morph.
- A single 5 s shot is not a 20 s film, so several shots are needed (method C).
- Each shot needs its own image, and the pet must stay consistent between them.

### B. Existing videos as motion references, with the animal replaced
Models found that accept a reference video:

| Model | What it does | API price (USD) |
|---|---|---|
| **Kling Motion Control** (2.6, 3.0) | Transfers the motion of a reference video onto a character image. **Correction (2026-12-11):** the background comes from the image, not from the video, so it is motion guidance (family I2V), not replacement. See `docs/RD-VIDEO-BENCHMARK.md`. | 2.6: $0.07/s at 720p, $0.112/s at 1080p; 3.0: $0.126/s at 720p |
| **Wan 2.2 Animate Replace** | Replaces the character in a reference video with the one in an image | $0.08 per 16 frames at 720p, about $0.12 per real second at 24 fps |
| **Kling O1 / 3.0 Omni** with a reference video | Edits a video using reference images | $0.126/s at 720p |

**Why it is attractive:** each adventure would have one "master" clip per shot, generated and approved once. Every
order would then reuse the same choreography, which makes the result predictable, consistent between orders and
easy to quality-check.

**Risks:**
- The provider pages present these models for people ("portraits, full-body characters") and do not mention animals. Quadruped anatomy is the main unknown.
- A cat master clip will not suit a dachshund or a Great Dane, so masters are probably needed per species and body size.
- These models cost more per second than plain image-to-video.
- Their availability as free generations in Magnific is unverified.

**Test plan:** use the existing Kling clips (`assets/examples-src/*.mp4`, all of the same ginger cat) as master
clips, and the recipe's `motionReference` field per shot. Replace the cat with (a) the same cat, as a sanity check,
(b) a different cat, and (c) a dog.

### C. Several short shots assembled automatically
- 20 s = 2 s animated intro (the customer's photo, "Votre animal / Avec {name}") + **three AI shots of 5 s** + 3 s end card.
- Only 15 s of the film is generated. The intro and outro are free motion design.
- This also lets every film open with the customer's real photo, which shows the transformation.
- `lab.mjs assemble` already builds this from three video runs, with the recipe's music and sound cues (`marketing/facebook/audio.mjs`, new `SCENE=cues` mode).
- Method C is not an alternative to A or B: it is the assembly layer for both.

**Consistency between shots** is the open question:
- Each shot's image must show the same pet with the same costume. Use the same reference photos and wardrobe clause, and possibly the first approved shot image as an extra reference for the next ones.
- One generated 15 s clip with several "cuts" in the prompt would remove the problem. Seedance 2.0 Mini accepts 4–15 s, but costs more per second.

### D. Reused audio and edit recipes
- Music, sound effects and edit rules are per recipe (`audio` and `structure` in each recipe).
- They cost nothing per order: the sound effects are synthesised locally, and the music is a licensed track per mood.
- For now the three recipes reuse the Pixabay ad track as a placeholder (see `marketing/facebook/MUSIC-LICENSE.md`). One commercially usable track per mood (`upbeat-alpine`, `funk-pop-original`, `heroic-orchestral`) still has to be chosen.
- The beat grid of each track can drive cut points, as in `marketing/facebook/build-viral.mjs`.

### E. Local generation versus API
- **Local (this PC):**
  - The machine has an RTX 3070 Ti with 8 GB of VRAM.
  - Wan 2.2 TI2V-5B is the only serious open video model that is said to fit in 8 GB, with ComfyUI memory offloading. Reports conflict: some 8 GB users could not run the 5B model at all.
  - No benchmark was found for this card. Expect several minutes per 5 s clip and quality below Kling.
  - Installing it means downloading ComfyUI and 10–20 GB of weights, which needs the owner's approval.
  - Verdict: research and pre-visualisation only. Not a production path. One GPU cannot serve orders, and a cloud GPU erases most of the saving.
- **Local assembly is free and already done** (ffmpeg and Playwright), so editing costs nothing per order.
- **API:** every model above has a public per-second or per-image price.
  - The Magnific/Freepik API exposes Kling 2.5 Pro (720p and 1080p endpoints) and Kling 2.6 Motion Control, but its docs give no per-call price (credit-based, linked to a separate credits page). This has to be checked with the owner's account before comparing it with Kling's official API or fal.

## Free models in Magnific (owner's subscription)

| Model | Use | Free status |
|---|---|---|
| Google Nano Banana 2.1, 1K, Relax | image | **verified**: "Credit-free generations" (per session notes: settings used for the site's illustration images) |
| Kling 2.5, 720p, 5 s, Relax | image-to-video | **verified**: "Credit-free video generations at this resolution"; 1080p costs credits |
| Magnific audio models (Seed Audio, Lyria, ElevenLabs Music) | music and SFX | **not free** (540, 80 and 600 credits) |
| Every other image and video model, including any motion-control or reference-video tool | — | **unverified**: to be checked in the UI for the "Credit-free" or "∞" label before use |

The rule for the lab is that only models showing the credit-free label in the owner's Chrome are used.

## Cost per finalised order

`node lab/lab.mjs cost` computes, for every video model and resolution crossed with every image model:

```
preview  = preview.images × preview.attempts × imagePrice ÷ conversionRate
images   = shots × attempts.shotImage × imagePrice          (method B: one costume image per film)
video    = shots × secondsPerShot × attempts.shotVideo × videoPricePerSecond
total    = (preview + images + video + assembly + storage) × eurPerUsd
```

Default assumptions:
- 3 shots of 5 s;
- 1.5 image attempts and 1.4 video attempts per kept shot;
- 1.3 preview attempts;
- **15 % of previews become orders**;
- 1 USD = €0.926.

All of these are to be recalibrated with lab data.

Results on 2026-12-08, in EUR per finalised order. The preview conversion rate has not been measured yet, so the
table shows three rates. "Within target" is a scenario, not a finding.

| Combination | 15 % | 10 % | 5 % |
|---|---|---|---|
| Kling 2.5, 720p + Seedream 4 Edit | 1.20 | 1.32 | 1.68 |
| Kling 2.5, 720p + Nano Banana (2.5 Flash) | 1.31 | 1.47 | 1.94 |
| Kling 2.5, 720p + Nano Banana 2.1 (today's free pair, priced at API rates) | 1.81 | 2.13 | **3.09** |
| Kling 2.5, 1080p + Seedream 4 Edit | 1.75 | 1.87 | 2.23 |
| Kling 2.5, 1080p + Nano Banana (2.5 Flash) | 1.86 | 2.01 | 2.48 |
| Kling 2.5, 1080p + Nano Banana 2.1 | 2.36 | **2.68** | **3.64** |
| Wan 2.2 Animate Replace, 480p + Seedream 4 (method B) | 1.47 | 1.59 | 1.95 |
| Kling 2.6 Motion Control, 720p + Nano Banana (method B) | 1.75 | 1.90 | 2.37 |
| Kling 2.6 Motion Control, 1080p + Nano Banana (method B) | 2.56 | — | — |
| Seedance 2.0 Mini, 480p (720p from 3.39) | 1.79–2.40 | — | — |
| Kling 4.0, 720p | from 3.44 | — | — |

Bold = above €2.50. Local Wan 2.2 rows are marked `R` (research only) in the tool's output and are left out here.
The Nano Banana 2.1 price ($0.08) is the aggregator price for "Nano Banana 2". That it applies to Magnific's 2.1 is an
assumption.

**What moves the number most:**
- **Preview conversion.** At a 15 % conversion rate, the previews cost €0.24 to €0.64 per order, depending on the image model. At 5 % that triples, and the premium image model alone pushes the order above target. The cheapest fix is to reuse the preview image as the first shot's image and cap preview regenerations.
- **Resolution.** 1080p adds about €0.55 per order on Kling 2.5. Generating at 720p and upscaling locally (free) should be tested.
- **Retries.** Each extra 0.1 video attempt adds about €0.10 at 1080p.

## Evaluation grid

Each criterion is scored 1–5, per run, with `lab.mjs score`. The owner's scores are authoritative. Claude's scores are labelled
`preliminary`, because they are judged on still frames only.

**Fidelity** to the original animal:
- 5: instantly recognisable, markings right;
- 4: small marking differences;
- 3: same colour and type, but "a" cat rather than "this" cat;
- 2: wrong markings or proportions;
- 1: a different animal.

**Motion:**
- 5: natural and physically plausible;
- 3: some floatiness or sliding;
- 1: morphing or broken anatomy.

**Photorealism:**
- 5: could pass for filmed footage;
- 3: clearly CGI-like;
- 1: cartoonish or uncanny.

**Defect tags** (free text, separated by `;`):
- extra or missing limbs, paw morph, face drift, marking drift, costume drift;
- background warp, text or logo artefacts, physics break;
- identity mismatch between shots.

## Reference set

Today there is one reference: `chat-roux-01`, a generated ginger tabby. It is the easiest possible case and is not a
real animal. To measure fidelity properly, the lab needs four or five real animals with 3–5 photos each, covering:
- a black cat (detail in dark fur);
- a bi- or tri-colour cat (marking placement);
- a patched dog, for example a border collie;
- a small long dog;
- a white fluffy dog;
- a rabbit.

These must be photos the owner is allowed to use, such as their own or friends' pets with permission. **Never customer
uploads from `data/`.**

## Results so far

The baseline is the existing site visuals, recorded as runs R0001–R0006 (method A, Nano Banana 2.1, then Kling 2.5
720p, all free). Their prompts and generation times were not recorded at the time.
- **Fidelity on still frames** (preliminary): the ginger tabby with white chest and paws is kept in all three adventures, and the costumes are right.
- **Ski:** on still frames the cat stands on what reads as a snowboard or short skis (R0002: preliminary score fidelity 4, realism 4; motion not scored).
- **Motion is not scored for any run:** it cannot be judged from stills. The owner should score it by watching the clips (`lab/compare/baseline-kling25.mp4`).
- The assembly test `lab/films/ski-maquette-R0002.mp4` reuses one clip for all three shots, as a mock-up of the 20 s format.

## Known gaps

- **Multi-animal orders.** The site accepts 1–3 animals per order. The recipes, the identity clause and the cost model assume one animal. Two or three animals mean more references per image, a harder fidelity problem and probably more retries.
- **Baseline prompts.** The prompts typed into Magnific for the site visuals were not found in the session history, so the baseline runs have no prompt.
- **API latency.** Not measured. Relax-mode waits are not representative.

## Recommendations (provisional, before comparative tests)

1. **Production candidate: method A + C.**
   - One personalised image per shot, then image-to-video, three shots assembled with a free intro and outro.
   - Kling 2.5 (or 2.6, same price) at 1080p with a cheap image model (Nano Banana 2.5 Flash or Seedream 4) stays under €2.50 even at 5 % conversion (€2.23–2.48). With Nano Banana 2.1 it only fits if more than about 12 % of previews convert.
2. **Run method B as a parallel experiment.**
   - Use master clips and replacement or motion control. If quadrupeds work, it gives the most repeatable films at a similar cost: Wan Animate Replace at 480p is €1.47, Kling 2.6 Motion Control at 720p is €1.75.
   - This is the main thing to prove or rule out.
3. **Contain the preview cost.**
   - The preview image should be shot 1's image.
   - Limit free regenerations.
   - Consider a cheaper image model (Seedream 4 Edit at $0.03) for previews if its fidelity holds.
4. **Test 720p plus local upscaling against native 1080p** before paying for 1080p.
5. **Keep editing local** (ffmpeg and Playwright): it is free, deterministic and already written.

## Next steps

1. **Fix the Chrome connection.** Then list every Magnific image and video model and record which show the credit-free label (update `magnificFree` in `lab/config/models.json`).
2. **Free test matrix in Magnific,** same reference and prompts:
   - each recipe, each of its 3 shots: image with every free image model, then Kling 2.5 720p on the best image;
   - any free motion-reference tool, using the master clips;
   - expected volume: about 30 free generations.
3. **Owner scores** every run. Then assemble one full film per adventure and recalibrate `attempts` in `cost-model.json`.
4. **Real reference animals** from the owner (see "Reference set"), then rerun the best pipeline on them.
5. **Proposed paid micro-budget, on the owner's approval only:**
   - about €10 of API usage to test what is not free: 1080p, Kling Motion Control and Wan Animate Replace on animals;
   - measure real API latency;
   - then decide the production pipeline and wire it behind `GenerationProvider` in `src/server/providers/generation.ts`, keeping the double lock.

## Sources (checked 2026-12-08)

**Video model prices:**
- Kling official API prices: https://kling.ai/document-api/pricing/base/video.md
- fal Kling 2.5 Turbo Standard: https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/standard/image-to-video/llms.txt
- fal Kling 2.6 Pro: https://fal.ai/models/fal-ai/kling-video/v2.6/pro/image-to-video
- fal Kling Motion Control: https://fal.ai/kling-motion-control
- fal Wan 2.2 Animate Replace: https://fal.ai/models/fal-ai/wan/v2.2-14b/animate/replace/llms.txt
- fal Seedance 2.0 Mini: https://fal.ai/models/bytedance/seedance-2.0/mini/image-to-video/llms.txt

**Image model prices** (aggregators, to be confirmed):
- https://fal.ai/learn/tools/nano-banana-vs-seedream
- https://prodia.com/pricing
- https://anotherwrapper.com/tools/llm-pricing/image-models/gemini-25-flash-image-nano-banana

**Magnific API:**
- https://docs.magnific.com/api-reference/image-to-video/kling-v2.5-pro/overview
- https://docs.magnific.com/pricing

**Local generation:**
- https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B
- https://docs.comfy.org/tutorials/video/wan/wan2_2

**Exchange rate:**
- https://www.poundsterlinglive.com/data/currencies/eur-pairs/EURUSD-exchange-rate
