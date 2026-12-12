# Video R&D benchmark: two product pipelines (fal.ai / Kie.ai)

Status on 2026-12-11: **plan and harness ready. Nothing has been spent and nothing has been uploaded.** Every run
needs the owner's approval of the budget and of the uploads (see "What leaves the computer").

We benchmark **three use cases**, kept separate in the matrix, the result folders and the conclusions
(owner's clarification of 2026-12-11; A and B are the priorities):

| | **A. Photo → adventure** | **B. Editing a personal video** (priority) | **C. Personalising a template** |
|---|---|---|---|
| Input | The 2 photos of the cat | The owner's phone video of the cat in the kitchen | A template clip (stand-in cat) and the photos |
| Keep | The cat's identity (face, ticked coat, colours, markings, proportions) | **Everything**: the same cat, kitchen, light, framing and handheld camera motion. It must still look like the original phone footage, never a cinematic scene regenerated from scratch. | The staging of the template (set, camera, choreography) |
| Change | The whole scene: ski, surf, dance… | **Only the action**: backflip, dancing on its hind legs, spectacular jump, something unexpected and funny | The animal (stand-in → the customer's cat) |
| Main criterion | Fidelity of the cat | Faithfulness to the original video, plus a credible action | Template preserved, plus fidelity |

Magnific is not used here. Calls go through the real APIs (fal.ai, Kie.ai) behind a spending lock.

## 1. Inputs (inspected)

| File | What it is | Consequence |
|---|---|---|
| `assets/input/img/IMG_7063.jpg` | 2160×2880, face/front of the cat sitting on a stool | Best identity reference (face, eyes, ears, chest) → `REF_FACE` |
| `assets/input/img/IMG_7067.jpg` | 2160×2880, the same cat standing, side/back, full body and tail | Body, dorsal stripe, tail → `REF_BODY` |
| `assets/input/video/IMG_7070.mov` | 17.2 s, **480×854**, 30 fps, handheld phone, **the same cat** walking in the kitchen | Below the 720 px minimum of Kling O1/O3 edit → upscaled locally to 720×1280. The low source resolution will limit what "background preserved" can mean. |

**The cat:** a Somali/Abyssinian type with long, **ticked** ruddy-brown fur, a darker dorsal stripe, large tufted ears,
green-yellow eyes, a white chin and chest, and a very bushy tail. This is a **hard identity case**: models tend to turn
ticked fur into a generic tabby or ginger coat. It is a good stress test.

**Consequence:**
- In use case **B**, the same cat and kitchen are kept and only the action changes. The video is sent at its 480p original resolution, upscaled only when a model requires it.
- In use case **C**, the cat is put into a template clip of another cat. The site's ski clip, a ginger cat generated earlier for the illustrations, is reused only as a local input.

**To ask the owner:** if the original phone video exists at full resolution (1080p or 4K), it would make the
background-preservation tests much more meaningful than an upscaled 480p file.

Local preparation (free, nothing uploaded): `node lab/bench/bench.mjs prepare` writes to `lab/bench/inputs/`:
- reference photos at 1536 px, metadata removed;
- the video as 5 s and 10 s extracts at 720×1280, 30 fps, without sound;
- the first frame of the video;
- the ski template at 720×1292 and its first frame;
- the demo cat.

## 2. Models found (prices read on the providers' pages, 2026-12-11)

### Image to video / reference to video (use case A)
| Model (provider · endpoint) | Inputs | Price | Notes |
|---|---|---|---|
| Kling 3.0 Standard i2v (fal `fal-ai/kling-video/v3/standard/image-to-video`) | start image, optional end image, **elements** (photos of the subject), 3–15 s | $0.084/s audio off ($0.126 on) | Audio is on by default: turn it off |
| Kling 3.0 Pro i2v (fal) | same | $0.112/s audio off | |
| Kling O1 reference-to-video (fal `…/o1/reference-to-video`) | up to 7 reference images/elements, no start frame, 3–10 s | $0.112/s | |
| Vidu Q2 reference-to-video (fal) | up to 7 reference images, 1–8 s | $0.30 per 720p video; 1080p $0.20 + $0.10/s | Price wording is ambiguous; confirm on the invoice |
| Kling 4.0 reference-to-video (Kie `kling-4.0/reference-to-video`) | up to 10 images, 5 videos, 7 elements, 3–30 s | 720p $0.1425/s without video, $0.085/s with video (output billed ×2) | Not on fal |
| Kling 3.0 Omni / O3 i2v (Kie) | 1 or 2 frames, elements | 720p $0.0755/s silent | |
| Seedance 2.0 / 2.0 Fast (Kie `bytedance/seedance-2`, `-fast`) | first/last frame OR up to 9 reference images + 3 reference videos, 4–15 s | 2.0: 720p $0.205/s. Fast: 480p $0.059/s, 720p $0.124/s (with video input from $0.034/s) | fal bills per token (≈ $1.5 for 5 s at 720p), so Kie is cheaper |
| Hailuo 2.3 Standard i2v (fal) | start image, 6 or 10 s, 768p | $0.28 per 6 s | |
| Kling 2.6 Motion Control (fal) | character image + motion video | $0.07/s | **Background comes from the image, not the video.** Built for human bodies ("realistic style character… body proportions"). One probe only. |

### Prepared image (image editing, used for the "prepared image" approach of use case A)
| Model | Price | Inputs |
|---|---|---|
| Nano Banana Pro edit (fal) | $0.15 / image (Kie: $0.09) | up to 14 references in total |
| Nano Banana 2 edit (fal) | $0.08 (Kie: $0.04) | 0.5K–4K |
| Nano Banana edit (fal) | $0.0398 (Kie: $0.02) | |
| Seedream 4.5 edit (fal) | $0.04 (Kie: $0.0325) | up to 10 images, 2K–4K |
| Seedream 4 edit (fal) | $0.03 (Kie: $0.025) | up to 10 images |
| Flux Kontext Pro (fal) | $0.04 | a single image (not enough for identity from 2 photos) |

### Video edit / video to video (use cases B and C)
| Model | What it does | Input limits | Price |
|---|---|---|---|
| **Wan 2.2 Animate Replace** (Kie `wan/2-2-animate-replace`, fal `fal-ai/wan/v2.2-14b/animate/replace`) | Replaces the subject of a video with the character in one image, "preserving the scene's lighting and colour tone". **Kie's FAQ explicitly mentions animals.** | Kie: ≤ 30 s, 10 MB files; 1 image | Kie 720p $0.0625/s (480p $0.03); fal $0.08 per 16 frames at 720p (≈ $0.15/s at 30 fps), so **Kie is much cheaper** |
| **Kling 3.0 Omni / O3 transformation** (Kie `kling-3.0-omni/transformation`; fal `…/o3/pro/video-to-video/edit`) | Edits a video in natural language with up to 4 reference images ("Replace animal with @Element1" appears in fal's examples) | 3–15 s, ≥ 720 px, ≤ 200 MB | Kie 720p $0.1135/s; fal $0.168/s |
| Kling O1 edit (fal `…/o1/video-to-video/edit`) | Same idea, previous generation | 3–10 s, ≥ 720 px | $0.168/s |
| **Happy Horse 1.0 edit** (Alibaba, fal `alibaba/happy-horse/video-edit`) | Local or global natural-language edit, up to 5 reference images, keeps aspect ratio and duration | 3–60 s (first 15 s), short side ≥ 320 px | 720p **$0.28 per second** (input + output); 1080p $0.56/s |
| Wan 3.0 video (Kie `wan/3-0-video`) | Generation with reference videos ("to edit or extend a clip, pass it… as Video1") | ≤ 5 videos, 15 s in total | 720p $0.08/s × (input + output) |
| Kling 4.0 with video (Kie) | References and video | output billed ×2 | 720p $0.085/s |
| Seedance 2.0 with reference video (Kie) | Regenerates "in the style of" the video, does not edit it | ≤ 15 s of video in total | from $0.034/s (Fast, 480p); input billing to be confirmed |

Not available or not suitable:
- Runway Aleph, Luma Modify and Decart Lucy were not found on fal, and Aleph is not listed on Kie's pricing page.
- Recast Pro (fal) explicitly replaces "people".
- Kling Motion Control does not keep the video's background.
- The Veo 3.1 endpoints on fal were announced as deprecated on 17 November 2026.

## 3. Test matrix (`lab/bench/matrix.mjs`)

All tests are 5 s with audio off unless noted. P1 means tier 1 (first spend, then analysis); P2 means tier 2.
★ marks a high-end model used as a **quality reference**, to measure what the economical models lose.

**B rule:** the owner's **480p original** is sent as is; it is upscaled to 720p only for models that require it
(Kling O1/O3 on fal). Every B prompt asks to keep the exact video ("same cat, same kitchen, same objects, same
lighting, same framing, same handheld camera movement… must look like real, unedited smartphone footage") and to
change only the action. Several actions are spread across models so that each model is tested on more than one action:

| Action | Description |
|---|---|
| backflip | Full backflip, landing on four paws |
| danse | Dancing on its hind legs |
| saut | Spectacular leap onto the side table |
| drôle | The cat stands up, waves at the camera, then walks away as if nothing happened |

### A. Photo → adventure
| ID | P | Approach | Model | Cost | Learn |
|---|---|---|---|---|---|
| A-P1-ski / A-P2-ski | 1 | Prepared image | Nano Banana Pro / Seedream 4.5 (fal) | $0.15 / $0.04 | Expensive versus cheap image model on fidelity |
| A-P1-surf | 1 | Prepared image | Nano Banana Pro | $0.15 | Start image for A-I2 |
| A-I1-ski | 1 | Prepared image → video | Kling 3.0 Standard (fal) | $0.42 | Does motion degrade identity? |
| A-I2-surf | 1 | Prepared image + elements → video | Kling 3.0 Standard + the 2 photos as elements | $0.42 | Do elements reinforce identity? |
| A-R1-danse | 1 | References + detailed prompt | Vidu Q2 (fal) | $0.30 | Identity without an image step, cheapest |
| A-R2-ski | 1 | References + detailed prompt | Kling O1 reference (fal) | $0.56 | Compared with A-I1: same adventure, no prepared image |
| A-PREMIUM-ski ★ | 1 | References | Kling 4.0, **1080p** (Kie) | $1.06 | Quality reference |
| A-R3-surf | 2 | References | Seedance 2.0 Fast (Kie) | $0.62 | |
| A-I3-danse | 2 | Prepared image → video | Hailuo 2.3, 6 s (fal) | $0.28 | |
| A-M1-backflip | 2 | Start and end frames | Kling 3.0 Standard (+1 image) | $0.57 | Reliable acrobatics? |
| A-M2-ski | 2 | Motion video | Kling 2.6 Motion Control | $0.35 | One probe (human-oriented model) |

### B. Editing a personal video (priority)
| ID | P | Model | Video sent | Action | Cost |
|---|---|---|---|---|---|
| B-E1 | 1 | Kling 3.0 Omni (O3) transformation (Kie) | 480p | backflip | $0.57 |
| B-E2 | 1 | Kling O3 transformation (Kie) | 480p | danse | $0.57 |
| B-E3 | 1 | Wan 3.0 video edit, 480p (Kie; input and output billed) | 480p | saut | $0.40 |
| B-E4 | 1 | Wan 3.0 video edit, 480p | 480p | drôle | $0.40 |
| B-E5 | 1 | Happy Horse 1.0 edit (Alibaba, fal) | 480p (short side ≥ 320 px accepted) | backflip | $1.40 |
| B-E6 | 1 | Seedance 2.0 Fast with reference video (Kie). This is a re-creation, not a true edit, kept for comparison. | 480p | danse | ≈ $0.34 |
| B-PREMIUM ★ | 1 | Kling O3 **Pro** edit (fal) | 720p (required) | backflip | $0.84 |
| B-F1 | 1 | Cheap baseline: first frame → Kling 3.0 Standard. The original camera motion is lost. | first frame | backflip | $0.42 |
| B-E7 | 2 | Happy Horse | 480p | saut | $1.40 |
| B-E8 | 2 | Kling O3 transformation | 480p | drôle | $0.57 |
| B-E9 | 2 | Kling 4.0 with video (output billed ×2) | 480p | backflip | $0.85 |
| B-E10 | 2 | Kling O1 edit (fal) | 720p | danse | $0.84 |
| B-F2 | 2 | First frame → Seedance 2.0 Fast, 480p | first frame | danse | $0.29 |

If Kie refuses the 480p video for Kling O3 (no minimum is stated on its page), the test is rerun with the 720p
version. Kie does not charge failed generations.

### C. Personalising a template (large-scale production)
| ID | P | Model | Cost | Learn |
|---|---|---|---|---|
| C-R1-ski | 1 | Wan 2.2 Animate Replace (Kie) | $0.31 | Cheapest template personalisation; background preserved by design |
| C-R2-ski | 1 | Kling O3 transformation (Kie) | $0.57 | Natural-language replacement with 2 references |
| C-B1-ski | 2 | Swap on the first frame (Nano Banana Pro), then Kling 3.0 | $0.57 | Cheap, but the motion is regenerated |
| C-R3-ski | 2 | Happy Horse edit | $1.40 | Higher-end replacement |

## 4. Budget (owner: tier 1 ≈ $7–10, analysis, then at most $30 in total)

| Tier | A | B | C | Total |
|---|---|---|---|---|
| 1, first spend | $3.10 | $4.94 | $0.88 | **$8.92 ≈ €8.26** |
| 2, after analysis | $1.82 | $3.95 | $1.97 | $7.74 ≈ €7.17 |
| 3, finalists | 3 takes of the best, other actions and adventures, a 1080p check | | | $12 reserve |
| **Cap** | | | | **≈ $28.66 ≈ €26.54** (under $30) |

Workflow for tier 1:
1. Run the image tests (A-P*).
2. Pick the best still: `node lab/bench/bench.mjs use-still A-P1-ski STILL_SKI`.
3. Run the video tests.
4. Open `lab/bench/report.html` to watch and compare.

The first paid call is the cheapest one (`A-P2-ski`, $0.04), to validate the client code. Estimates come from the
published prices: the ledger records each estimate before sending, and the real bill must be checked on the provider
dashboards.

## 5. What leaves the computer (needs the owner's OK)

| Data | Sent to | Retention announced |
|---|---|---|
| The 2 photos of the cat (taken at home), metadata removed | fal (in the request) and Kie (upload server) | fal: request payloads kept 90 days by default (can be disabled with `X-Fal-Store-IO: 0`), results 1 h; Kie: uploaded files deleted after 24 h, results kept 14 days |
| 5 s and 10 s extracts of the kitchen video | Kie, fal | same |
| Ski template clip, demo cat | Kie, fal | same |

Nothing is hosted through the public tunnel or `public/`.

## 6. Harness (`lab/bench/`)

| File | Role |
|---|---|
| `matrix.mjs` | The tests: use case (A/B/C), tier, approach, endpoint, exact request body ("@NAME" = file sent), cost, what we learn |
| `bench.mjs` | `list`, `plan`, `prepare` (local, free), `dry-run`, `run --execute` (locked), `use-still`, `ssim` (faithfulness to the source video), `report` |
| `report.html` | **Comparison page**: original video and photos, every take grouped by use case, prompt and parameters, generation time and cost; select several takes to play them side by side with **synchronised playback** (play/pause, scrubber, 0.25–1× speed); 1–5 scores and notes per take, saved in the browser and exportable as JSON |
| `providers.mjs` | Minimal REST clients: fal queue API, Kie `createTask` / `recordInfo` / file upload |
| `inputs/`, `results/<A\|B\|C>/<test>/take-N/` | Prepared inputs; outputs with `request.json` (no data, no key), `meta.json` (time, estimated cost), `output.mp4` |

How it is locked:
- **Keys:** `FAL_KEY` and `KIE_API_KEY` go in `.env.local` only. That file is git-ignored, and the names without values are in `.env.example`. Keys are never printed or written.
- **Spending lock:** `--execute`, plus `RD_ALLOW_SPEND=true`, plus a positive `RD_BUDGET_USD`, plus the ledger.
- **Provider-agnostic:** a test is a provider plus an endpoint plus a request body. Adding a provider is one object with `upload`, `submit`, `wait` and `outputUrl`. The production pipeline (`GenerationProvider` in the site) will reuse the conclusions, not this script.
- **Not yet exercised:** the client code has never run against the real APIs, because no key was provided. The two-step test (C-B1) is run step by step for now.

## 7. Evaluation

Each take is scored 1–5:

| Family | Criteria |
|---|---|
| A | Cat fidelity · motion quality · realism · temporal consistency · fun/sellable · cost · ease of automation |
| B | **Faithfulness to the original video** (same cat, kitchen, light, framing, handheld camera; "phone footage" feel) · credibility of the new action · fidelity of the cat. Measured with `bench.mjs ssim` (SSIM/PSNR against the source), which drops where the action changes but should stay high elsewhere. |
| C | Scene preserved (measured with `bench.mjs ssim`, SSIM/PSNR against the source; the cat changes by construction, so a high score means background and framing are kept) · identity of the new cat · credibility of the changed action · personalised feel · template reusability · cost |

Fidelity and motion are judged by the owner and the colleague. One take is only screening: finalists get 3 takes.

## 8. Template logic (product hypothesis to validate)

A **template** is a strong 5–10 s clip with a fixed set, camera and action, played by a "stand-in" cat, then
personalised per customer:

1. **Replacement** (C-R1/R2/R3) on the template. This is the most reproducible approach: same set, same camera, same choreography, so the cost and the quality are predictable.
2. **Swap on the first frame and animation** (C-B1). This is cheaper and more robust to body differences, but the motion is regenerated, so it is less identical from one customer to the next.
3. **Pure photo → adventure (A)** for adventures that don't need a fixed set.

Templates likely need a stand-in **per body type**: long-haired cat, short-haired cat, small dog, large dog. A
Somali pasted onto a ginger cat's motion is plausible; a Great Dane on a cat's motion is not.

Expected per-model fit (to be confirmed by the tests):

| Model | Expected fit |
|---|---|
| Wan 2.2 Animate Replace | Templates, low cost. Background preserved by design (it only replaces the subject). Animals mentioned. |
| Kling O3 transformation | Templates and action changes. Flexible (natural language), mid-price. |
| Happy Horse edit | Good on paper, but expensive (input + output billed). |
| Kling O1 reference, Vidu Q2, Kling 4.0, Seedance | Cat fidelity without a start image (use case A). |
| Kling 3.0 i2v + elements | Fidelity from a prepared image. |

## 9. Sources (read 2026-12-11)

**fal model pages:**
- https://fal.ai/models/fal-ai/kling-video/v3/standard/image-to-video/llms.txt
- https://fal.ai/models/fal-ai/kling-video/v3/pro/image-to-video/llms.txt
- https://fal.ai/models/fal-ai/kling-video/o1/reference-to-video/llms.txt
- https://fal.ai/models/fal-ai/kling-video/o1/video-to-video/edit/llms.txt
- https://fal.ai/models/fal-ai/kling-video/o3/pro/video-to-video/edit/llms.txt
- https://fal.ai/models/fal-ai/kling-video/v2.6/standard/motion-control/llms.txt
- https://fal.ai/models/fal-ai/wan/v2.2-14b/animate/replace/llms.txt
- https://fal.ai/models/bytedance/seedance-2.0/reference-to-video/llms.txt
- https://fal.ai/models/fal-ai/vidu/q2/reference-to-video
- https://fal.ai/models/fal-ai/minimax/hailuo-2.3/standard/image-to-video/llms.txt
- https://fal.ai/models/alibaba/happy-horse/video-edit/llms.txt
- https://fal.ai/models/fal-ai/nano-banana-pro/edit/llms.txt
- https://fal.ai/models/fal-ai/nano-banana-2/edit/llms.txt
- https://fal.ai/models/fal-ai/bytedance/seedream/v4.5/edit/llms.txt

**fal article and docs:**
- https://fal.ai/learn/tools/best-video-to-video-apis-2026
- https://fal.ai/docs/api-reference/inference-api/queue/submit.md

**Kie pages and docs:**
- https://kie.ai/pricing
- https://kie.ai/kling-o3
- https://kie.ai/kling-4-0
- https://kie.ai/wan-animate
- https://kie.ai/seedance-2-0
- https://kie.ai/wan3.0-video
- https://docs.kie.ai/market/quickstart.md
- https://docs.kie.ai/file-upload-api/quickstart.md

## 10. Results, tier 1 (2026-12-11, fal.ai only)

Spent (estimates from published prices): **about $4.94**. Check the real amount on the fal dashboard.
- 3 images and 11 videos were produced.
- 4 requests were **refused at submission** (HTTP 422). These are normally not billed, and the cause was in our request:
  - **Kling O3 Std edit, O3 Pro edit and O1 edit:** Kling refuses videos sent inline (data URI) with "Failed to load video". Fixed: videos now go through fal's temporary storage (expiry requested after 24 h), which was checked with a free upload.
  - **Recast Pro:** the prompt must name every reference image (`@Image2` was missing). Fixed in the matrix.
  - Re-running these 4 tests once ($2.70 estimated) **awaits the owner's OK**: the owner asked for no automatic re-runs.

The notes below are **preliminary** (Claude, from frames sampled at 1.2 fps). Motion must be judged by the team in `lab/bench/report.html`.

### A. Photo → adventure
| Test | Model | First read |
|---|---|---|
| A-P1/P2/P3 | Nano Banana Pro, Seedream 4.5, Nano Banana 2 (images) | All three keep the Somali look: ticked coat, green-yellow eyes, white chin, bushy dark-tipped tail. Seedream (the cheapest, $0.04) gives the clearest face. |
| A-I1-ski | Seedream still → Kling 3.0 Std | **Best of A so far.** Identity held through the motion; real skiing with snow spray. |
| A-R2-ski | Kling O3 Std, references only | The cat turns darker and Abyssinian-like (darker face). Identity is weaker than with a prepared still. |
| A-PREMIUM-surf | Kling O3 Pro, references only | Beautiful wave, but the cat is tiny and far away, so identity is hard to judge. The prompt should ask for a closer shot. |
| A-I2-surf | Nano Banana 2 still → Seedance 2.0 Mini 480p | Stable and faithful to the still, but little motion; the coat reads more as a generic tabby. |
| A-R1-danse | Vidu Q2, references only | Fun dance, but the cat becomes fluffier and paler (Maine Coon-like): loose identity. |

**Early lesson for A:** a **prepared still, then image-to-video** keeps the cat better than references alone.

### B. Editing the personal video (keep everything, change the action)
| Test | Model | First read |
|---|---|---|
| B-E3-saut | Wan 3.0 (alibaba/wan-3.0/reference-to-video), 480p | **The most convincing.** Same kitchen, same cat, phone look; the cat really jumps onto the side table and the camera follows. |
| B-E4-drole | HappyWan edit, 480p | Very faithful to the original. The cat briefly stands up on its hind legs, then the original walk resumes. The action is weak but credible. |
| B-E5-danse | FLUX 3.1 reference, 720p | Almost identical to the original (good preservation); the dance is barely sketched. |
| B-E6-backflip | Grok Imagine edit, 480p | Colours shift to orange and the cat dissolves into a blur during the "backflip". Not usable. |
| B-F1-danse | First frame → Seedance 2.0 Mini 480p | The cat stands on its hind legs for the whole clip and the kitchen is kept, but the original camera motion is lost. A credible cheap option. |

**Early lesson for B:** **Wan 3.0** changes the action while keeping the video. HappyWan and FLUX preserve the video very well but change the action too little. The Kling edits (O3 Std / Pro and O1) are still to be tested.

### C. Template
| Test | Model | First read |
|---|---|---|
| C-R1-ski | Wan 2.2 Animate Replace, 480p | Set and motion kept, but the cat is darker and blurry with some deformation at the end: mediocre. Note that the model is due for removal on 2027-01-04. |

### Re-runs (owner's OK, 2026-12-11)
- **C-R2-ski, Recast Pro 480p, take 2: success, and the best result of use case C.** The Somali cat replaces the ginger cat with the right coat, eyes, ears and bushy tail. The hat, skis, slope, lifts and camera of the template are kept. Generation took 8 min; estimated cost $0.60. Recast Pro is the lead candidate for templates.
- **Kling O3 Std edit, O3 Pro edit and O1 edit (B-E1, B-PREMIUM, B-E2), take 2:** "Failed to load video" again, even with the video on fal's own storage (the URL answers 200). The data URI was therefore not the cause.
  - Suspects: the video file itself (H.264 High, 720×1280, 30 fps, no audio track, upscaled from 480p), or an unstated constraint of the Kling endpoints.
  - These are refused before generation, so normally not billed. They are recorded at $0 in the ledger: to be checked on the fal dashboard.
  - No further attempt without the owner's OK. A free way to check: test the file against the fal playground of the same endpoint, or try a re-encoded variant (e.g. 1080×1920, 24 fps, with a silent audio track).

Estimated spend after the re-runs: **$5.54** (ledger), for 3 images and 12 videos.

## 11. Wan 3.0 and Magi-2 round (2026-12-11)

After tier 1, the owner kept only Wan 3.0 and asked to add Magi-2. All tests at 480p for Wan, because of the $9 cap.

Total estimated spend: **$8.54** (ledger, conservative). The failed Magi-2 request is counted at $0.50 until the fal dashboard shows otherwise.

| Test | Model | Generation time | First read (Claude, from frames) |
|---|---|---|---|
| W-B1-backflip | Wan 3.0, 480p | 4 min 51 s | Same kitchen, same cat, phone look. The cat makes a big twisting leap in the air and lands; it reads as an acrobatic jump rather than a clean backflip. |
| W-B2-danse | Wan 3.0, 480p | 2 min 54 s | **Very convincing.** The cat stands on its hind legs for most of the clip and raises a paw, then walks on as in the original. Kitchen and camera kept. |
| W-B3-drole | Wan 3.0, 480p | 2 min 53 s | The cat stands up and looks at the camera, then resumes the original walk. Credible and funny. |
| M-B1-backflip | Magi-2, 1080p | 13 min 28 s | Very close to the original and sharp (1080p), but the action barely changes (a small hop). Not better than Wan for use case B. |
| W-A1-ski | Wan 3.0, 720p, from the 2 photos | 2 min 38 s | Recognisable Somali cat (ticked coat, bushy tail, red hat), real skiing. One possible scale jump of the cat mid-clip, to check when playing. |
| M-A1-ski | Magi-2, from the 2 photos | — | **Refused**: "content_policy_violation" (fal's content checker), likely a false positive on the home photos. Not retried. |

**Conclusion so far:**
- **Wan 3.0 is the best candidate for use case B:** it changes the action while preserving the original phone video, at about $0.50 per 5 s clip at 480p.
- **Use case A:** Wan 3.0 from the 2 photos rivals the "Seedream still → Kling 3.0" pipeline. The team should compare `W-A1-ski` with `A-I1-ski` side by side.

**Owner's verdict (2026-12-11, after watching the videos): Magi-2 is the best.** This overrides Claude's frame-based
first read, because motion and authenticity can only be judged in playback.

Magi-2 facts relevant to production (fal `sand-ai/magi-2/reference-to-video`):
- **Price:** $0.10 per second at 1080p, so $0.50 per 5 s or about $2 for a 20 s film. Reference images and videos are not billed.
- **Inputs:** up to 10 reference images and 5 reference videos (2–30 s each), durations of 4–30 s, native 1080p output.
- **Latency:** about 13 min for 5 s in this test. Too slow for an instant preview, fine for a paid film delivered later.
- **Moderation:** one false positive on the home photos (M-A1-ski). Neutral crops of the cat may be needed.

## 12. Magi-2 series (2026-12-11; owner's cap raised to $13)

Ledger: **$12.04**. Failures are counted conservatively; check the fal dashboard.

| Test | Result |
|---|---|
| MG-A1-ski (cropped photos, 5 s) | Refused again by fal's content checker, after 17 min. Possibly billed. |
| MG-B1-danse | 504 "Downstream service unavailable" (provider outage). Not retried. |
| MG-B2-drole | Generated, but almost identical to the original: the gesture is not performed. |
| MG-B3-saut | **Success.** The cat leaps onto the side table, the camera follows, the kitchen is kept. |
| MG-A2-surf | **Success.** Recognisable cat on the board, 1080p. |
| MG-A3-ski-10s | **Success** (7 min). 10 s with a story: push-off, turns, a proud stop facing the camera. Somali look and green-yellow eyes kept. The same ski prompt was refused at 5 s twice, so moderation is not deterministic. |
