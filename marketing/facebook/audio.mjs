/**
 * Bande-son originale de la pub : musique pop entraînante + bruitages calés sur le montage.
 * Tout est synthétisé ici (aucun échantillon, aucun service) : libre de droits, utilisable commercialement.
 *
 *   node marketing/facebook/audio.mjs [sortie.wav] [durée]
 *
 * Les temps des bruitages suivent le scénario de build.mjs (à garder synchronisés).
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? path.join(HERE, "out", "soundtrack.wav");
const DUR = Number(process.argv[3] ?? 17);
const SR = 44100;
const N = Math.round(DUR * SR);
const L = new Float32Array(N), R = new Float32Array(N);

// Bruit pseudo-aléatoire reproductible (même bande-son à chaque rendu).
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
// STEM=kick|clap|… : ne rendre qu'une famille de sons (pour régler le mixage)
const ONLY = process.env.STEM;
let CAT = "";
// Réglage du mixage (mesuré instrument par instrument avec STEM=… et ebur128)
const MIX = { kick: 0.85, clap: 0.44, hat: 2.9, pluck: 5.2, bass: 2.0, pad: 2.0, sfx: 1.5 };
const add = (i, v, pan = 0) => {
  if (i < 0 || i >= N || (ONLY && ONLY !== CAT)) return;
  v *= MIX[CAT] ?? 1;
  L[i] += v * Math.min(1, 1 - pan);
  R[i] += v * Math.min(1, 1 + pan);
};

// ───────── instruments ─────────
function kick(t, gain = 1) {
  CAT = "kick";
  const s = Math.round(t * SR), len = 0.32 * SR;
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const x = i / SR;
    const f = 48 + 110 * Math.exp(-x * 28);
    ph += (2 * Math.PI * f) / SR;
    add(s + i, Math.sin(ph) * Math.exp(-x * 9) * 0.9 * gain);
  }
}
function clap(t, gain = 1) {
  CAT = "clap";
  const s = Math.round(t * SR), len = 0.18 * SR;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const x = i / SR;
    // trois petites attaques rapprochées, comme des mains
    const env = Math.exp(-x * 22) + 0.6 * (x > 0.012 ? Math.exp(-(x - 0.012) * 26) : 0) + 0.4 * (x > 0.024 ? Math.exp(-(x - 0.024) * 30) : 0);
    const n = rnd();
    const hp = n - prev; prev = n;
    add(s + i, hp * env * 0.22 * gain, -0.1);
    add(s + i, hp * env * 0.22 * gain, 0.1);
  }
}
function hat(t, gain = 1, pan = 0.35) {
  CAT = "hat";
  const s = Math.round(t * SR), len = 0.05 * SR;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const n = rnd(), hp = n - prev; prev = n;
    add(s + i, hp * Math.exp(-(i / SR) * 70) * 0.09 * gain, pan);
  }
}
// Corde pincée (Karplus-Strong) : son « pluck » clair
function pluck(t, note, gain = 1, pan = 0, decay = 0.995) {
  CAT = "pluck";
  const s = Math.round(t * SR), f = midi(note), p = Math.max(2, Math.round(SR / f));
  const buf = new Float32Array(p).map(() => rnd());
  const len = Math.round(0.6 * SR);
  for (let i = 0; i < len; i++) {
    const j = i % p, k = (i + 1) % p;
    const v = buf[j];
    buf[j] = decay * 0.5 * (buf[j] + buf[k]);
    add(s + i, v * 0.13 * gain * Math.exp(-(i / SR) * 3), pan);
  }
}
function bass(t, note, len = 0.22, gain = 1) {
  CAT = "bass";
  const s = Math.round(t * SR), f = midi(note), n = Math.round(len * SR);
  let y = 0;
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const saw = 2 * ((f * x) % 1) - 1;
    y += 0.12 * (saw - y); // filtre passe-bas simple
    const env = Math.min(1, x * 200) * Math.exp(-x * 4) * (i > n - 300 ? (n - i) / 300 : 1);
    add(s + i, (y * 0.5 + Math.sin(2 * Math.PI * f * x) * 0.35) * env * 0.55 * gain);
  }
}
function pad(t, notes, len, gain = 1) {
  CAT = "pad";
  const s = Math.round(t * SR), n = Math.round(len * SR);
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const env = Math.min(1, x / 0.08) * Math.min(1, (len - x) / 0.25);
    let v = 0;
    for (const [k, m] of notes.entries()) {
      const f = midi(m);
      v += Math.sin(2 * Math.PI * f * x + k) + 0.25 * Math.sin(4 * Math.PI * f * 1.003 * x);
    }
    add(s + i, (v / notes.length) * env * 0.05 * gain, -0.2);
    add(s + i, (v / notes.length) * env * 0.05 * gain, 0.2);
  }
}

// ───────── bruitages ─────────
function bandNoise(t, len, f0, f1, gain, q = 2.2, pan = 0, shape = (p) => Math.sin(Math.PI * p)) {
  CAT = "sfx";
  const s = Math.round(t * SR), n = Math.round(len * SR);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const f = f0 * Math.pow(f1 / f0, p);
    const w = (2 * Math.PI * f) / SR, a = Math.sin(w) / (2 * q);
    const b0 = a, b2 = -a, a0 = 1 + a, a1 = -2 * Math.cos(w), a2 = 1 - a;
    const x = rnd();
    const y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    add(s + i, y * shape(p) * gain, pan * (2 * p - 1));
  }
}
const whoosh = (t, len = 0.4, up = true, gain = 1) => bandNoise(t - len * 0.55, len, up ? 350 : 2600, up ? 2600 : 350, 0.9 * gain, 2.2, 0.6, (p) => Math.pow(Math.sin(Math.PI * p), 1.6));
function pop(t, pitch = 1, gain = 1) {
  CAT = "sfx";
  const s = Math.round(t * SR), n = 0.09 * SR;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    ph += (2 * Math.PI * (520 + 900 * (1 - Math.exp(-x * 60))) * pitch) / SR;
    add(s + i, Math.sin(ph) * Math.exp(-x * 45) * 0.35 * gain);
  }
}
function ding(t, gain = 1) {
  CAT = "sfx";
  const s = Math.round(t * SR), n = 1.1 * SR;
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const v = Math.sin(2 * Math.PI * 1568 * x) * Math.exp(-x * 4) + 0.5 * Math.sin(2 * Math.PI * 2349 * x) * Math.exp(-x * 6) + 0.3 * Math.sin(2 * Math.PI * 3136 * x) * Math.exp(-x * 9);
    add(s + i, v * 0.11 * gain, 0.15);
  }
}
function shutter(t) {
  bandNoise(t, 0.035, 3000, 2500, 1.6, 1.2);
  bandNoise(t + 0.07, 0.045, 2200, 1800, 1.3, 1.2);
}
function thud(t, gain = 1) {
  CAT = "sfx";
  const s = Math.round(t * SR), n = 0.15 * SR;
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    add(s + i, Math.sin(2 * Math.PI * (90 + 60 * Math.exp(-x * 40)) * x) * Math.exp(-x * 30) * 0.5 * gain);
  }
  bandNoise(t, 0.06, 900, 500, 0.5 * gain, 1.5);
}

// SCENE=viral : bruitages de la version « montage plein écran » (build-viral.mjs), sans musique.
// SCENE=cues : bruitages décrits par la variable CUES (JSON [{ "t": 1.2, "type": "whoosh" }, …]) — utilisé par lab/lab.mjs.
if (process.env.SCENE === "cues") {
  const SFX = { whoosh: (t) => whoosh(t, 0.4, true, 0.9), thud: (t) => thud(t, 1.2), pop: (t) => pop(t, 1.1), ding: (t) => ding(t, 0.9), shutter: (t) => shutter(t) };
  for (const c of JSON.parse(process.env.CUES ?? "[]")) SFX[c.type]?.(c.t);
} else if (process.env.SCENE === "viral") {
  const D = 1.24, B = 0.4006; // reprise de la musique, durée d'un temps
  shutter(0.05); pop(0.12, 1); pop(0.6, 1.3);                       // photo + accroche
  bandNoise(0.35, 0.9, 300, 6000, 0.55, 3, 0, (p) => p * p);         // montée vers la reprise
  thud(D, 1.4); whoosh(D + 0.2, 0.4, false, 0.8);                    // impact, la photo file dans son coin
  for (let k = 2; k < 14; k += 2) whoosh(D + k * B + 0.04, 0.22, true, 0.45); // coupes du début
  const hero = D + 21 * B;
  whoosh(hero + 0.05, 0.35, true, 0.9); ding(hero + 2 * B, 0.8);     // plan final
  const end = D + 25 * B;
  whoosh(end + 0.2, 0.6, true, 1.2); pop(end + 0.35, 0.9, 0.8); pop(end + 0.55, 1.1, 0.7); ding(end + 0.75, 0.9); pop(end + 0.95, 1.3, 0.6);
} else {
// ───────── musique : 118 BPM, Do majeur, Do–Sol–La m–Fa ─────────
const BPM = 118, BEAT = 60 / BPM, BAR = 4 * BEAT;
const CHORDS = [
  { root: 36, tones: [60, 64, 67, 72] },
  { root: 43, tones: [59, 62, 67, 71] },
  { root: 45, tones: [60, 64, 69, 72] },
  { root: 41, tones: [60, 65, 69, 72] },
];
const STOP = 15.25; // la batterie s'arrête au moment du cercle final ; l'accord final résonne
const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 1, 3, 2];
const duck = (t) => { // « pompe » : la musique respire autour de chaque grosse caisse
  const b = (t % BEAT) / BEAT;
  return t < BEAT * 2 || t > STOP ? 1 : 0.55 + 0.45 * Math.min(1, b * 3);
};
for (let bar = 0; bar * BAR < DUR; bar++) {
  const t0 = bar * BAR, c = CHORDS[bar % 4];
  if (t0 < STOP) pad(t0, c.tones.map((m) => m - 12), Math.min(BAR, STOP - t0 + 0.2), t0 < BEAT * 2 ? 0.8 : 1);
  for (let k = 0; k < 16; k++) {
    const t = t0 + k * (BEAT / 4);
    if (t >= STOP || t >= DUR) break;
    const note = c.tones[ARP[k]] + (k % 8 === 7 ? 12 : 0);
    pluck(t, note, (k % 4 === 0 ? 1 : 0.75) * duck(t), k % 2 ? 0.35 : -0.35);
  }
  for (let b = 0; b < 4; b++) {
    const t = t0 + b * BEAT;
    if (t >= STOP) break;
    const intro = t < BEAT * 2; // deux temps d'intro, sans batterie
    if (!intro) kick(t);
    if (!intro && (b === 1 || b === 3)) clap(t);
    if (!intro) { hat(t + BEAT / 2, 1, 0.35); hat(t + BEAT / 4, 0.45, -0.35); hat(t + (3 * BEAT) / 4, 0.45, -0.35); }
    if (!intro) { bass(t + BEAT / 2, c.root, 0.2); bass(t, c.root, 0.18, 0.7); }
  }
}
// Accord final
pad(STOP, [48, 55, 60, 64, 67, 72], DUR - STOP, 2.2);
[60, 64, 67, 72, 76].forEach((m, i) => pluck(STOP + 0.35 + i * 0.07, m, 1.3, i % 2 ? 0.4 : -0.4, 0.998));
kick(STOP + 0.35, 1.1);
bass(STOP + 0.35, 36, 1.4, 1.1);

// ───────── bruitages calés sur build.mjs ─────────
pop(0.15, 1); pop(0.45, 1.25);              // « Votre animal. » / « La star du film. »
whoosh(0.7, 0.45, false, 0.7); thud(0.98, 0.9); // le polaroïd tombe
pop(2.6, 1.1); shutter(3.12);              // ① Envoyez ses photos / clic d'envoi
whoosh(4.35, 0.45, true, 0.9);             // le polaroïd se range, le film monte
pop(4.85, 1.2);                            // ② Choisissez son aventure
[5.3, 6.4, 7.5, 8.6, 9.7].forEach((t) => whoosh(t + 0.2, 0.32, true, 0.65)); // glissements
whoosh(11.05, 0.45, true, 0.9); pop(10.9, 1.35); // ③ Recevez son film
pop(13.8, 1.1); ding(13.8, 1); pop(14.0, 1.4); // Aperçu offert
whoosh(15.45, 0.7, true, 1.3);             // cercle final
pop(15.6, 0.9, 0.8); pop(15.8, 1.1, 0.7); ding(16.0, 0.8); pop(16.2, 1.3, 0.6);
}

// ───────── mixage et écriture ─────────
let peak = 0;
for (let i = 0; i < N; i++) {
  // légère saturation douce, puis fondu de fin
  const fade = Math.min(1, (N - i) / (0.4 * SR));
  L[i] = Math.tanh(L[i] * 1.2) * fade;
  R[i] = Math.tanh(R[i] * 1.2) * fade;
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const norm = ONLY ? 1 : 0.89 / peak;
const data = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * norm)) * 32767), i * 4);
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * norm)) * 32767), i * 4 + 2);
}
const head = Buffer.alloc(44);
head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8);
head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
head.write("data", 36); head.writeUInt32LE(data.length, 40);
writeFileSync(OUT, Buffer.concat([head, data]));
console.log(`bande-son : ${OUT} (${DUR} s)`);
