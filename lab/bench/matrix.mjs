/**
 * Matrice du benchmark vidéo R&D — fal.ai uniquement (décision du 2026-12-11 : ni Kie.ai ni Magnific).
 * Trois cas d'usage, pensés séparément :
 *   A — Photo → aventure : le MÊME chat (2 photos) dans des aventures spectaculaires. Priorité : fidélité.
 *   B — Édition de la vidéo personnelle (prioritaire) : garder exactement le chat, la cuisine, la lumière, le cadrage
 *       et la caméra du téléphone ; ne changer QUE l'action. Rendu « vidéo de téléphone authentique ».
 *   C — Template : remplacer le chat du clip ski par le chat de référence, mise en scène conservée.
 *
 * Diversité voulue : un modèle différent par test autant que possible, plutôt que plusieurs prises du même.
 * Prix relevés le 2026-12-11 sur les pages llms.txt de fal (voir docs/RD-VIDEO-BENCHMARK.md). Les promotions
 * temporaires (FLUX 3.1, HappyWan) ne sont PAS déduites : estimation prudente. 5 s, sans audio.
 * Vidéo du client : 480p d'origine (VID_5S_480), 720p (VID_5S_720) seulement si le modèle l'exige.
 */

const CAT =
  "The cat is exactly the cat from the reference photos: a Somali-type long-haired cat with a ticked ruddy-brown coat, darker dorsal stripe, " +
  "large tufted ears, green-yellow eyes, white chin and chest, and a very bushy tail with a dark tip. Keep the same face, fur texture, colours, " +
  "markings and proportions. It stays a real cat with natural anatomy and four paws.";
const REAL = "Photorealistic, natural fur detail, smooth natural motion, no text, no watermark.";
const NEG = "extra legs, extra tails, deformed paws, morphing, human hands, cartoon, text, watermark, different cat, different coat colour";
const KEEP =
  "Keep this exact video: the same cat, the same kitchen, the same objects, the same lighting, the same framing and the same handheld phone camera movement. " +
  "Only change what the cat does. It must look like real, unedited smartphone footage filmed at home, not a cinematic or generated scene.";

export const ACTIONS = {
  backflip: "the cat crouches, jumps and does a full backflip in the air, then lands perfectly on its four paws and keeps walking",
  danse: "the cat stands up on its hind legs and dances for a few seconds, swaying and moving its front paws to a rhythm, then drops back on four paws",
  saut: "the cat suddenly leaps spectacularly onto the wooden side table in one big acrobatic jump and lands gracefully",
  drole: "the cat stops, stands up on its hind legs, looks at the camera and waves one front paw as if saying hello, then walks away as if nothing happened",
};
const ADV = {
  ski: "The cat skis down a sunny alpine slope wearing a small red knitted hat, carving turns in fresh powder, snow spraying, camera tracking alongside.",
  surf: "The cat rides a yellow surfboard on a turquoise wave, balancing confidently, water spraying, camera following from the side.",
  danse: "The cat dances on its hind legs on a concert stage under colourful spotlights, wearing a small black fedora, confetti falling, cheering crowd silhouettes.",
};

const sec = (perSec, s = 5) => +(perSec * s).toFixed(3);
const T = (o) => ({ provider: "fal", inputs: [], ...o, costUsd: +Number(o.costUsd).toFixed(3) });

export const TESTS = [
  // ══════════════════════════ A — PHOTO → AVENTURE ══════════════════════════
  T({ id: "A-P2-ski", family: "A", tier: 1, approach: "image préparée", endpoint: "fal-ai/bytedance/seedream/v4.5/edit",
    goal: "Le chat sur des skis (image 9:16) — Seedream 4.5 (test d'intégration, le moins cher)", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `Vertical 9:16 photo. The cat stands on small skis on a sunny alpine slope wearing a small red knitted hat. ${CAT} ${REAL}`, image_urls: ["@REF_FACE", "@REF_BODY"], image_size: { width: 1920, height: 3413 }, num_images: 1 },
    costUsd: 0.04, learn: "Validation de l'intégration ; fidélité d'un modèle d'image bon marché." }),
  T({ id: "A-P1-ski", family: "A", tier: 1, approach: "image préparée", endpoint: "fal-ai/nano-banana-pro/edit",
    goal: "Même image — Nano Banana Pro", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `Vertical 9:16 photo. The cat stands on small skis on a sunny alpine slope wearing a small red knitted hat. ${CAT} ${REAL}`, image_urls: ["@REF_FACE", "@REF_BODY"], resolution: "1K", aspect_ratio: "9:16", num_images: 1 },
    costUsd: 0.15, learn: "Modèle d'image cher contre bon marché sur le pelage tiqueté." }),
  T({ id: "A-P3-surf", family: "A", tier: 1, approach: "image préparée", endpoint: "fal-ai/nano-banana-2/edit",
    goal: "Le chat sur une planche de surf (image 9:16) — Nano Banana 2", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `Vertical 9:16 photo. The cat stands on a yellow surfboard riding a turquoise wave. ${CAT} ${REAL}`, image_urls: ["@REF_FACE", "@REF_BODY"], resolution: "1K", aspect_ratio: "9:16", num_images: 1 },
    costUsd: 0.08, learn: "Troisième modèle d'image ; base du test A-I2." }),
  T({ id: "A-I1-ski", family: "A", tier: 1, approach: "image préparée → vidéo", endpoint: "fal-ai/kling-video/v3/standard/image-to-video",
    goal: "Ski — Kling 3.0 Standard depuis la meilleure image de ski", inputs: ["STILL_SKI"],
    input: { prompt: `${ADV.ski} ${CAT} ${REAL}`, start_image_url: "@STILL_SKI", duration: "5", generate_audio: false, negative_prompt: NEG },
    costUsd: sec(0.084), learn: "Le mouvement dégrade-t-il l'identité fixée par l'image ?" }),
  T({ id: "A-I2-surf", family: "A", tier: 1, approach: "image préparée → vidéo", endpoint: "bytedance/seedance-2.0/mini/image-to-video",
    goal: "Surf — Seedance 2.0 Mini (480p) depuis l'image de surf", inputs: ["STILL_SURF"],
    input: { prompt: `${ADV.surf} ${CAT} ${REAL}`, image_url: "@STILL_SURF", resolution: "480p", duration: "5", aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.36, learn: "Modèle ByteDance économique : fidélité et mouvement contre Kling." }),
  T({ id: "A-R1-danse", family: "A", tier: 1, approach: "références + prompt détaillé", endpoint: "fal-ai/vidu/q2/reference-to-video",
    goal: "Danse sur scène — Vidu Q2 à partir des 2 photos", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `${ADV.danse} ${CAT} ${REAL}`, reference_image_urls: ["@REF_FACE", "@REF_BODY"], duration: 5, resolution: "720p", aspect_ratio: "9:16" },
    costUsd: 0.3, learn: "Identité reconstruite sans image de départ, modèle de référence le moins cher." }),
  T({ id: "A-R2-ski", family: "A", tier: 1, approach: "références + prompt détaillé", endpoint: "fal-ai/kling-video/o3/standard/reference-to-video",
    goal: "Ski — Kling O3 Standard à partir des 2 photos (comparable à A-I1)", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `${ADV.ski} The cat is exactly @Image1 and @Image2. ${CAT} ${REAL}`, image_urls: ["@REF_FACE", "@REF_BODY"], duration: "5", aspect_ratio: "9:16", generate_audio: false },
    costUsd: sec(0.084), learn: "Image préparée ou références directes : laquelle garde le mieux le chat ?" }),
  T({ id: "A-PREMIUM-surf", family: "A", tier: 1, premium: true, approach: "références — référence haut de gamme", endpoint: "fal-ai/kling-video/o3/pro/reference-to-video",
    goal: "Surf — Kling O3 Pro à partir des 2 photos (référence qualitative)", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `${ADV.surf} The cat is exactly @Image1 and @Image2. ${CAT} ${REAL}`, image_urls: ["@REF_FACE", "@REF_BODY"], duration: "5", aspect_ratio: "9:16", generate_audio: false },
    costUsd: sec(0.112), learn: "Ce que l'on perd avec les modèles économiques." }),
  // palier 2 (après analyse)
  T({ id: "A-PREMIUM2-danse", family: "A", tier: 2, premium: true, approach: "image préparée → vidéo, haut de gamme", endpoint: "bytedance/seedance-2.0/image-to-video",
    goal: "Danse — Seedance 2.0 (720p) depuis une image préparée", inputs: ["STILL_DANSE"],
    input: { prompt: `${ADV.danse} ${CAT} ${REAL}`, image_url: "@STILL_DANSE", resolution: "720p", duration: "5", aspect_ratio: "9:16", generate_audio: false },
    costUsd: 1.52, learn: "Seedance 2.0 complet comme seconde référence haut de gamme." }),
  T({ id: "A-I3-backflip", family: "A", tier: 2, approach: "image + images de début et de fin", endpoint: "fal-ai/kling-video/v3/pro/image-to-video",
    goal: "Backflip à ski guidé par une image de début et de fin — Kling 3.0 Pro", inputs: ["STILL_SKI", "STILL_SKI_LANDED"],
    input: { prompt: `The cat jumps off a snow kicker, does a backflip on its skis and lands. ${CAT} ${REAL}`, start_image_url: "@STILL_SKI", end_image_url: "@STILL_SKI_LANDED", duration: "5", generate_audio: false, negative_prompt: NEG },
    costUsd: sec(0.112) + 0.15, learn: "Figure acrobatique fiable avec début et fin imposés ?" }),

  // ══════════════════════ B — ÉDITION DE LA VIDÉO PERSONNELLE (prioritaire) ══════════════════════
  T({ id: "B-E1-backflip", family: "B", tier: 1, approach: "édition vidéo (Kling O3)", endpoint: "fal-ai/kling-video/o3/standard/video-to-video/edit", action: "backflip",
    goal: "Backflip — Kling O3 Standard edit (exige ≥ 720 px → vidéo agrandie)", inputs: ["VID_5S_720", "REF_FACE"],
    input: { prompt: `@Video1: ${KEEP} Change: ${ACTIONS.backflip}. The cat looks exactly like @Image1.`, video_url: "@VID_5S_720", image_urls: ["@REF_FACE"], keep_audio: false },
    costUsd: sec(0.126), learn: "Une vraie édition Kling peut-elle changer l'action en gardant le reste ?" }),
  T({ id: "B-E2-danse", family: "B", tier: 1, approach: "édition vidéo (Kling O1)", endpoint: "fal-ai/kling-video/o1/standard/video-to-video/edit", action: "danse",
    goal: "Danse — Kling O1 Standard edit (génération précédente, ≥ 720 px)", inputs: ["VID_5S_720", "REF_FACE"],
    input: { prompt: `${KEEP} Change: ${ACTIONS.danse}. The cat looks exactly like @Image1.`, video_url: "@VID_5S_720", image_urls: ["@REF_FACE"], keep_audio: false },
    costUsd: sec(0.126), learn: "O1 garde la structure du mouvement : arrive-t-il quand même à changer l'action ?" }),
  T({ id: "B-E3-saut", family: "B", tier: 1, approach: "génération à partir de la vidéo (Wan 3.0)", endpoint: "alibaba/wan-3.0/reference-to-video", action: "saut",
    goal: "Saut sur la table — Wan 3.0 avec la vidéo en référence, 480p (entrée + sortie facturées)", inputs: ["VID_5S_480", "REF_FACE"],
    input: { prompt: `Video 1 is a real smartphone clip of the cat in Image 1. Reproduce Video 1 exactly (same cat, kitchen, lighting, framing, handheld camera), except: ${ACTIONS.saut}.`, reference_video_urls: ["@VID_5S_480"], reference_image_urls: ["@REF_FACE"], duration: 5, resolution: "480p", aspect_ratio: "9:16", audio: false },
    costUsd: 0.05 * 10, learn: "Le dernier Wan conserve-t-il la vidéo d'origine en changeant l'action ?" }),
  T({ id: "B-E4-drole", family: "B", tier: 1, approach: "édition vidéo (HappyWan)", endpoint: "alibaba/happy-wan/edit-video", action: "drole",
    goal: "Geste drôle — HappyWan edit, 480p (source + sortie facturées ; promotion non déduite)", inputs: ["VID_5S_480", "REF_FACE"],
    input: { prompt: `${KEEP} Change: ${ACTIONS.drole}.`, video_url: "@VID_5S_480", reference_image_urls: ["@REF_FACE"], resolution: "480p", audio: false },
    costUsd: 0.05 * 10, learn: "Éditeur vidéo récent d'Alibaba (sorti le 2026-12-07) sur un changement d'action." }),
  T({ id: "B-E5-danse", family: "B", tier: 1, approach: "génération à partir de la vidéo (FLUX 3.1)", endpoint: "blackforestlabs/flux-3.1/reference-to-video", action: "danse",
    goal: "Danse — FLUX 3.1 référence avec la vidéo (édition par référence, 720p ; promotion non déduite)", inputs: ["VID_5S_480", "REF_FACE"],
    input: { prompt: `Edit the reference video. ${KEEP} Change: ${ACTIONS.danse}.`, video_urls: ["@VID_5S_480"], image_urls: ["@REF_FACE"], duration: 5, resolution: "720p", aspect_ratio: "9:16" },
    costUsd: sec(0.13), learn: "Modèle Black Forest Labs : fidélité à la vidéo source." }),
  T({ id: "B-E6-backflip", family: "B", tier: 1, approach: "édition vidéo (Grok Imagine)", endpoint: "xai/grok-imagine-video/edit-video", action: "backflip",
    goal: "Backflip — Grok Imagine edit, 480p (très bon marché ; présenté surtout pour la retouche de style)", inputs: ["VID_5S_480"],
    input: { prompt: `${KEEP} Change: ${ACTIONS.backflip}.`, video_url: "@VID_5S_480", resolution: "480p" },
    costUsd: 0.05 * 5 + 0.01 * 5, learn: "Un éditeur à très bas prix sait-il changer une action ?" }),
  T({ id: "B-PREMIUM-backflip", family: "B", tier: 1, premium: true, approach: "édition vidéo haut de gamme", endpoint: "fal-ai/kling-video/o3/pro/video-to-video/edit", action: "backflip",
    goal: "Backflip — Kling O3 Pro edit (référence qualitative ; même action que B-E1 pour comparer Standard/Pro)", inputs: ["VID_5S_720", "REF_FACE"],
    input: { prompt: `@Video1: ${KEEP} Change: ${ACTIONS.backflip}. The cat looks exactly like @Image1.`, video_url: "@VID_5S_720", image_urls: ["@REF_FACE"], keep_audio: false },
    costUsd: sec(0.168), learn: "Plafond de qualité actuel en édition vidéo." }),
  T({ id: "B-F1-danse", family: "B", tier: 1, approach: "première image → vidéo (référence bon marché)", endpoint: "bytedance/seedance-2.0/mini/image-to-video", action: "danse",
    goal: "Danse depuis la première image de la vidéo — Seedance 2.0 Mini 480p (la caméra d'origine est perdue)", inputs: ["VID_FIRST_FRAME_480"],
    input: { prompt: `Handheld smartphone video filmed at home, same kitchen, same light. ${ACTIONS.danse}. ${REAL}`, image_url: "@VID_FIRST_FRAME_480", resolution: "480p", duration: "5", aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.36, learn: "Sans vraie édition, le rendu « vidéo maison » tient-il ? Coût plancher." }),
  // palier 2
  T({ id: "B-E7-saut", family: "B", tier: 2, approach: "génération à partir de la vidéo (Seedance 2.0)", endpoint: "bytedance/seedance-2.0/reference-to-video", action: "saut",
    goal: "Saut — Seedance 2.0 référence avec la vidéo, 480p (tokens d'entrée et de sortie facturés)", inputs: ["VID_5S_480", "REF_FACE", "REF_BODY"],
    input: { prompt: `Recreate the reference video exactly (same cat, kitchen, light, handheld camera), except: ${ACTIONS.saut}. Smartphone footage look.`, video_urls: ["@VID_5S_480"], image_urls: ["@REF_FACE", "@REF_BODY"], resolution: "480p", duration: "5", aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.83, learn: "Re-création par référence plutôt qu'édition : à comparer." }),

  // ══════════════════════════ C — TEMPLATE ══════════════════════════
  T({ id: "C-R1-ski", family: "C", tier: 1, approach: "remplacement de l'animal (Wan Animate)", endpoint: "fal-ai/wan/v2.2-14b/animate/replace",
    goal: "Template ski (chat roux) → votre chat — Wan 2.2 Animate Replace 480p (retrait annoncé le 2027-01-04)", inputs: ["TPL_SKI", "REF_BODY"],
    input: { video_url: "@TPL_SKI", image_url: "@REF_BODY", resolution: "480p" },
    costUsd: 0.04 * (5 * 24) / 16, learn: "Remplacement le moins cher ; décor conservé par construction." }),
  T({ id: "C-R2-ski", family: "C", tier: 1, approach: "remplacement de l'animal (Recast Pro)", endpoint: "fal-ai/recast-pro",
    goal: "Template ski → votre chat — Recast Pro 480p (mouvement, caméra et son conservés ; animaux acceptés)", inputs: ["TPL_SKI", "REF_FACE", "REF_BODY"],
    input: { prompt: `Replace the ginger cat with the cat shown in @Image1 and @Image2. ${CAT}`, video_url: "@TPL_SKI", reference_image_urls: ["@REF_FACE", "@REF_BODY"], resolution: "480p" },
    costUsd: sec(0.12), learn: "Remplaceur « dédié » contre Wan : fidélité au chat de référence." }),
  T({ id: "C-R3-ski", family: "C", tier: 2, approach: "remplacement de l'animal (Kling O3)", endpoint: "fal-ai/kling-video/o3/standard/video-to-video/edit",
    goal: "Template ski → votre chat — Kling O3 Standard edit", inputs: ["TPL_SKI", "REF_FACE", "REF_BODY"],
    input: { prompt: `@Video1: replace the ginger cat with the cat in @Image1 and @Image2. Keep exactly the same background, camera movement, lighting, hat, skis and motion. ${CAT}`, video_url: "@TPL_SKI", image_urls: ["@REF_FACE", "@REF_BODY"], keep_audio: false },
    costUsd: sec(0.126), learn: "Remplacement en langage naturel." }),
  // ══════════════ Palier « Wan 3.0 » (2026-12-11) : seul modèle jugé bon par l'équipe au palier 1 ══════════════
  ...[
    ["W-B1-backflip", "backflip", "480p"],
    ["W-B2-danse", "danse", "480p"],
    ["W-B3-drole", "drole", "480p"],
  ].map(([id, action, res]) => T({ id, family: "B", tier: 4, approach: "Wan 3.0 — édition de la vidéo personnelle", endpoint: "alibaba/wan-3.0/reference-to-video", action,
    goal: `${action} — Wan 3.0, sortie ${res} (même méthode que B-E3, le meilleur résultat du palier 1)`, inputs: ["VID_5S_480", "REF_FACE"],
    input: { prompt: `Video 1 is a real smartphone clip of the cat in Image 1. Reproduce Video 1 exactly (same cat, kitchen, lighting, framing, handheld camera), except: ${ACTIONS[action]}.`, reference_video_urls: ["@VID_5S_480"], reference_image_urls: ["@REF_FACE"], duration: 5, resolution: res, aspect_ratio: "9:16", audio: false },
    costUsd: (res === "720p" ? 0.1 : 0.05) * 10, learn: "Wan 3.0 réussit-il d'autres actions ? Gain du 720p sur le 480p ?" })),
  T({ id: "W-A1-ski", family: "A", tier: 4, approach: "Wan 3.0 — références (2 photos)", endpoint: "alibaba/wan-3.0/reference-to-video",
    goal: "Ski — Wan 3.0 à partir des 2 photos, 720p", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `The cat from Image 1 and Image 2 skis down a sunny alpine slope wearing a small red knitted hat, carving turns in fresh powder, snow spraying, camera tracking alongside. ${CAT} ${REAL}`, reference_image_urls: ["@REF_FACE", "@REF_BODY"], duration: 5, resolution: "720p", aspect_ratio: "9:16", audio: false },
    costUsd: 0.1 * 5, learn: "Wan 3.0 garde-t-il le chat sans image préparée ?" }),
  T({ id: "W-A2-surf", family: "A", tier: 4, approach: "Wan 3.0 — image préparée + photos", endpoint: "alibaba/wan-3.0/reference-to-video",
    goal: "Surf — Wan 3.0 avec l'image préparée et les 2 photos, 720p", inputs: ["STILL_SURF", "REF_FACE", "REF_BODY"],
    input: { prompt: `Animate Image 1: the cat (the same cat as in Image 2 and Image 3) rides the yellow surfboard on the turquoise wave, balancing, water spraying, camera following from the side. ${CAT} ${REAL}`, reference_image_urls: ["@STILL_SURF", "@REF_FACE", "@REF_BODY"], duration: 5, resolution: "720p", aspect_ratio: "9:16", audio: false },
    costUsd: 0.1 * 5, learn: "Image préparée + Wan 3.0 : la meilleure combinaison pour A ?" }),
  // Magi-2 (Sand AI) : références images ET vidéo, sortie 1080p, références non facturées ($0.10/s)
  T({ id: "M-B1-backflip", family: "B", tier: 4, approach: "Magi-2 — vidéo + photo en référence", endpoint: "sand-ai/magi-2/reference-to-video", action: "backflip",
    goal: "Backflip — Magi-2 avec votre vidéo et la photo du visage en référence (1080p)", inputs: ["VID_5S_480", "REF_FACE"],
    input: { prompt: `The reference video is a real smartphone clip of the cat shown in the reference image. Reproduce the reference video exactly (same cat, same kitchen, same lighting, same framing, same handheld phone camera movement), except: ${ACTIONS.backflip}. It must look like real, unedited smartphone footage.`, reference_video_urls: ["@VID_5S_480"], reference_image_urls: ["@REF_FACE"], duration: 5, aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.1 * 5, learn: "Magi-2 conserve-t-il la vidéo d'origine en changeant l'action ?" }),
  T({ id: "M-A1-ski", family: "A", tier: 4, approach: "Magi-2 — références (2 photos)", endpoint: "sand-ai/magi-2/reference-to-video",
    goal: "Ski — Magi-2 à partir des 2 photos (1080p)", inputs: ["REF_FACE", "REF_BODY"],
    input: { prompt: `The cat from the two reference images skis down a sunny alpine slope wearing a small red knitted hat, carving turns in fresh powder, snow spraying, camera tracking alongside. ${CAT} ${REAL}`, reference_image_urls: ["@REF_FACE", "@REF_BODY"], duration: 5, aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.1 * 5, learn: "Fidélité du chat avec Magi-2, comparée à Wan 3.0 (W-A1) sur la même aventure." }),
  // ══════════════ Série Magi-2 (2026-12-11) : modèle préféré de l'équipe ══════════════
  ...[["MG-B1-danse", "danse"], ["MG-B2-drole", "drole"], ["MG-B3-saut", "saut"]].map(([id, action]) => T({
    id, family: "B", tier: 5, approach: "Magi-2 — vidéo + photo en référence", endpoint: "sand-ai/magi-2/reference-to-video", action,
    goal: `${action} — Magi-2 (1080p) avec votre vidéo et la photo du visage`, inputs: ["VID_5S_480", "REF_FACE_CROP"],
    input: { prompt: `The reference video is a real smartphone clip of the cat shown in the reference image. Reproduce the reference video exactly (same cat, same kitchen, same lighting, same framing, same handheld phone camera movement), except: ${ACTIONS[action]}. It must look like real, unedited smartphone footage.`, reference_video_urls: ["@VID_5S_480"], reference_image_urls: ["@REF_FACE_CROP"], duration: 5, aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.5, learn: "Magi-2 sur d'autres actions (comparaison directe avec Wan 3.0)." })),
  T({ id: "MG-A1-ski", family: "A", tier: 5, approach: "Magi-2 — références (photos recadrées)", endpoint: "sand-ai/magi-2/reference-to-video",
    goal: "Ski — Magi-2 à partir des 2 photos recadrées sur le chat (1080p)", inputs: ["REF_FACE_CROP", "REF_BODY_CROP"],
    input: { prompt: `The cat from the two reference images skis down a sunny alpine slope wearing a small red knitted hat, carving turns in fresh powder, snow spraying, camera tracking alongside. ${CAT} ${REAL}`, reference_image_urls: ["@REF_FACE_CROP", "@REF_BODY_CROP"], duration: 5, aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.5, learn: "Les photos recadrées évitent-elles le faux positif du filtre ? Fidélité du chat." }),
  T({ id: "MG-A2-surf", family: "A", tier: 5, approach: "Magi-2 — image préparée + photos", endpoint: "sand-ai/magi-2/reference-to-video",
    goal: "Surf — Magi-2 avec l'image préparée et les photos recadrées (1080p)", inputs: ["STILL_SURF", "REF_FACE_CROP", "REF_BODY_CROP"],
    input: { prompt: `The cat (the same cat in all reference images) rides the yellow surfboard on the turquoise wave as in the first reference image, balancing, water spraying, camera following from the side. ${CAT} ${REAL}`, reference_image_urls: ["@STILL_SURF", "@REF_FACE_CROP", "@REF_BODY_CROP"], duration: 5, aspect_ratio: "9:16", generate_audio: false },
    costUsd: 0.5, learn: "Une image préparée en référence aide-t-elle Magi-2 ?" }),
  T({ id: "MG-A3-ski-10s", family: "A", tier: 5, approach: "Magi-2 — clip long (10 s)", endpoint: "sand-ai/magi-2/reference-to-video",
    goal: "Ski 10 s — Magi-2 à partir des photos recadrées (tient-il la durée ?)", inputs: ["REF_FACE_CROP", "REF_BODY_CROP"],
    input: { prompt: `The cat from the two reference images skis down a sunny alpine slope wearing a small red knitted hat: it pushes off, carves several turns in fresh powder with snow spraying, then stops proudly and looks at the camera. Camera tracking alongside. ${CAT} ${REAL}`, reference_image_urls: ["@REF_FACE_CROP", "@REF_BODY_CROP"], duration: 10, aspect_ratio: "9:16", generate_audio: false },
    costUsd: 1.0, learn: "Cohérence du chat et du mouvement sur 10 s (vers un film de 20 s)." }),
];

export const TIER3_RESERVE_USD = 10;
export const FAMILY_LABEL = {
  A: "A — Photo → aventure (même chat)",
  B: "B — Édition de la vidéo personnelle (garder tout, changer l'action)",
  C: "C — Personnalisation d'un template (remplacer l'animal)",
};
