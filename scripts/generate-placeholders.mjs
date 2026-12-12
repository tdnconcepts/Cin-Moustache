/**
 * Génère les médias provisoires (affiches + clips verticaux) de chaque aventure,
 * 100 % en local : SVG dessinés ici -> sharp -> ffmpeg. Aucun service payant.
 *
 *   node scripts/generate-placeholders.mjs            # tout
 *   node scripts/generate-placeholders.mjs roi-des-pistes   # une seule scène
 *   node scripts/generate-placeholders.mjs --posters  # affiches uniquement (rapide)
 *
 * Sortie : public/media/templates/<slug>/{poster.webp,preview.mp4,film.mp4}
 *          public/media/home/{before.webp}
 * Ces fichiers sont destinés à être remplacés par les vrais films (même nom de fichier).
 */
import sharp from "sharp";
import { spawn } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "media");
const W = 720;
const H = 1280;
const FPS = 24;
const LOOP_SECONDS = 5;
const FRAMES = FPS * LOOP_SECONDS;
const TAU = Math.PI * 2;

// ---------- petits utilitaires ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const f = (n) => Number(n.toFixed(1));
const wave = (t, phase = 0) => Math.sin(TAU * (t + phase));

function bg(top, bottom, mid) {
  return `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/>${
    mid ? `<stop offset="0.55" stop-color="${mid}"/>` : ""
  }<stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#sky)"/>`;
}

/** Particules qui bouclent parfaitement : chaque particule parcourt un nombre entier de cycles. */
function particles(t, { n, seed, color, rMin = 2, rMax = 6, dir = 1, opacity = 0.9, yMin = 0, yMax = H, drift = 30, shape = "circle", colors }) {
  const r = rng(seed);
  let out = "";
  for (let i = 0; i < n; i++) {
    const x0 = r() * W;
    const y0 = r() * (yMax - yMin);
    const rad = rMin + r() * (rMax - rMin);
    const cycles = 1 + Math.floor(r() * 2);
    const ph = r();
    const span = yMax - yMin;
    const y = yMin + ((((y0 + dir * t * cycles * span) % span) + span) % span);
    const x = x0 + drift * wave(t, ph);
    const c = colors ? colors[i % colors.length] : color;
    if (shape === "rect") {
      const rot = f(360 * (t * cycles + ph));
      out += `<rect x="${f(x)}" y="${f(y)}" width="${f(rad * 2)}" height="${f(rad)}" fill="${c}" opacity="${opacity}" transform="rotate(${rot} ${f(x)} ${f(y)})"/>`;
    } else {
      out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${c}" opacity="${opacity}"/>`;
    }
  }
  return out;
}

function twinkles(t, { n, seed, color = "#fff", yMax = H * 0.7, rMax = 4 }) {
  const r = rng(seed);
  let out = "";
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const y = r() * yMax;
    const rad = 1 + r() * rMax;
    const o = 0.35 + 0.6 * (0.5 + 0.5 * wave(t * (1 + Math.floor(r() * 2)), r()));
    out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${color}" opacity="${f(o * 10) / 10}"/>`;
  }
  return out;
}

function sparkle(x, y, s, color = "#fff", o = 1) {
  return `<path d="M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z" fill="${color}" opacity="${o}"/>`;
}

// ---------- les deux vedettes provisoires ----------
const INK = "#2A1B33";

/** Caramel, le chat. Origine = entre les pattes, au sol. */
function cat({ fur = "#E8893C", belly = "#FCE6C8", behind = "", bodyOver = "", headOver = "", headUnder = "", blink = 0 } = {}) {
  const eyeRy = blink > 0.94 ? 2 : 12;
  return `<g>
  ${behind}
  <path d="M70 -50 q95 -10 62 -135" stroke="${fur}" stroke-width="30" fill="none" stroke-linecap="round"/>
  <ellipse cx="0" cy="-92" rx="92" ry="108" fill="${fur}"/>
  <ellipse cx="0" cy="-70" rx="54" ry="76" fill="${belly}"/>
  <ellipse cx="-44" cy="-8" rx="32" ry="18" fill="${belly}"/><ellipse cx="44" cy="-8" rx="32" ry="18" fill="${belly}"/>
  ${bodyOver}
  <g transform="translate(0 -236)">
    ${headUnder}
    <path d="M-92 -22 L-80 -118 L-22 -70Z" fill="${fur}"/><path d="M92 -22 L80 -118 L22 -70Z" fill="${fur}"/>
    <path d="M-78 -48 L-73 -96 L-44 -70Z" fill="#F7B9A6"/><path d="M78 -48 L73 -96 L44 -70Z" fill="#F7B9A6"/>
    <ellipse cx="0" cy="0" rx="100" ry="84" fill="${fur}"/>
    <path d="M-14 -82 L-8 -52 M0 -84 L0 -50 M14 -82 L8 -52" stroke="#C96A22" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="0" cy="30" rx="52" ry="38" fill="${belly}"/>
    <ellipse cx="-38" cy="-4" rx="12" ry="${eyeRy}" fill="${INK}"/><ellipse cx="38" cy="-4" rx="12" ry="${eyeRy}" fill="${INK}"/>
    ${eyeRy > 4 ? `<circle cx="-34" cy="-9" r="4" fill="#fff"/><circle cx="42" cy="-9" r="4" fill="#fff"/>` : ""}
    <path d="M-9 16 L9 16 L0 27Z" fill="#E7836F"/>
    <path d="M0 27 Q-2 42 -18 40 M0 27 Q2 42 18 40" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M-60 22 L-112 12 M-60 34 L-110 40 M60 22 L112 12 M60 34 L110 40" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.85"/>
    ${headOver}
  </g></g>`;
}

/** Biscotte, le chien. */
function dog({ fur = "#F3E2C5", patch = "#9B6A45", behind = "", bodyOver = "", headOver = "", headUnder = "", blink = 0 } = {}) {
  const eyeRy = blink > 0.94 ? 2 : 12;
  return `<g>
  ${behind}
  <path d="M74 -60 q70 -30 60 -110" stroke="${fur}" stroke-width="26" fill="none" stroke-linecap="round"/>
  <ellipse cx="0" cy="-92" rx="92" ry="108" fill="${fur}"/>
  <ellipse cx="34" cy="-120" rx="40" ry="46" fill="${patch}" opacity="0.9"/>
  <ellipse cx="-44" cy="-8" rx="32" ry="18" fill="#fff"/><ellipse cx="44" cy="-8" rx="32" ry="18" fill="#fff"/>
  ${bodyOver}
  <g transform="translate(0 -236)">
    ${headUnder}
    <ellipse cx="0" cy="0" rx="96" ry="86" fill="${fur}"/>
    <ellipse cx="-92" cy="6" rx="30" ry="66" fill="${patch}" transform="rotate(14 -92 6)"/>
    <ellipse cx="92" cy="6" rx="30" ry="66" fill="${patch}" transform="rotate(-14 92 6)"/>
    <ellipse cx="-38" cy="-8" rx="34" ry="36" fill="${patch}"/>
    <ellipse cx="0" cy="34" rx="50" ry="40" fill="#fff"/>
    <ellipse cx="-38" cy="-6" rx="12" ry="${eyeRy}" fill="${INK}"/><ellipse cx="38" cy="-6" rx="12" ry="${eyeRy}" fill="${INK}"/>
    ${eyeRy > 4 ? `<circle cx="-34" cy="-11" r="4" fill="#fff"/><circle cx="42" cy="-11" r="4" fill="#fff"/>` : ""}
    <ellipse cx="0" cy="16" rx="17" ry="12" fill="${INK}"/>
    <path d="M0 28 Q-2 46 -20 44 M0 28 Q2 46 20 44" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M-8 48 q8 22 16 0Z" fill="#EE7F8B"/>
    ${headOver}
  </g></g>`;
}

function place(svg, x, y, scale, t, { bob = 10, tilt = 2, phase = 0 } = {}) {
  const dy = bob * wave(t, phase);
  const rot = tilt * wave(t, phase + 0.25);
  return `<g transform="translate(${f(x)} ${f(y + dy)}) rotate(${f(rot)}) scale(${scale})">${svg}</g>`;
}

// ---------- accessoires (repère tête : centre de la tête) ----------
const acc = {
  goggles: (lens = "#B9A6E8") =>
    `<rect x="-108" y="-28" width="216" height="16" rx="8" fill="${INK}"/><rect x="-74" y="-36" width="148" height="58" rx="26" fill="${INK}"/><rect x="-64" y="-28" width="128" height="42" rx="20" fill="${lens}"/><path d="M-50 -18 q30 -12 60 0" stroke="#fff" stroke-width="5" fill="none" opacity="0.7" stroke-linecap="round"/>`,
  bobble: (c = "#E4572E") =>
    `<path d="M-84 -50 Q0 -150 84 -50 Q0 -78 -84 -50Z" fill="${c}"/><rect x="-90" y="-66" width="180" height="26" rx="13" fill="#fff"/><circle cx="0" cy="-124" r="22" fill="#fff"/>`,
  fedora: () =>
    `<ellipse cx="0" cy="-62" rx="132" ry="20" fill="#141018"/><path d="M-76 -64 Q-80 -150 -30 -146 Q0 -132 30 -146 Q80 -150 76 -64Z" fill="#141018"/><rect x="-76" y="-88" width="152" height="16" fill="#F4C95D"/>`,
  mask: (c = "#2A1B33") =>
    `<path d="M-82 -18 Q-40 -42 0 -18 Q40 -42 82 -18 Q70 22 38 18 Q10 12 0 -2 Q-10 12 -38 18 Q-70 22 -82 -18Z" fill="${c}"/><ellipse cx="-38" cy="-4" rx="13" ry="11" fill="#fff"/><ellipse cx="38" cy="-4" rx="13" ry="11" fill="#fff"/><circle cx="-38" cy="-4" r="7" fill="${INK}"/><circle cx="38" cy="-4" r="7" fill="${INK}"/>`,
  santa: () =>
    `<path d="M-86 -52 Q-30 -170 70 -150 Q120 -130 118 -60 Q70 -110 40 -60Z" fill="#D7372F"/><rect x="-94" y="-70" width="150" height="30" rx="15" fill="#fff"/><circle cx="118" cy="-54" r="22" fill="#fff"/>`,
  fireHelmet: () =>
    `<path d="M-96 -44 Q-90 -150 0 -150 Q90 -150 96 -44Z" fill="#D7372F"/><rect x="-116" y="-58" width="232" height="22" rx="11" fill="#B32620"/><path d="M-10 -150 h20 v100 h-20Z" fill="#B32620"/><path d="M0 -118 l22 14 v26 l-22 16 l-22 -16 v-26Z" fill="#F4C95D"/>`,
  toque: () =>
    `<rect x="-66" y="-104" width="132" height="54" fill="#fff"/><circle cx="-56" cy="-124" r="40" fill="#fff"/><circle cx="0" cy="-146" r="48" fill="#fff"/><circle cx="56" cy="-124" r="40" fill="#fff"/><rect x="-70" y="-66" width="140" height="18" rx="6" fill="#E9E2D6"/>`,
  spaceHelmet: () =>
    `<circle cx="0" cy="-8" r="150" fill="#DCEBFF" opacity="0.22"/><circle cx="0" cy="-8" r="150" fill="none" stroke="#F5F7FB" stroke-width="12"/><path d="M-110 -70 q40 -60 100 -66" stroke="#fff" stroke-width="10" fill="none" opacity="0.6" stroke-linecap="round"/>`,
  raceHelmet: (c = "#E4572E") =>
    `<path d="M-112 30 Q-124 -140 0 -140 Q124 -140 112 30 L80 30 Q86 -30 0 -34 Q-86 -30 -80 30Z" fill="${c}"/><path d="M-10 -140 h20 v106 h-20Z" fill="#fff"/><path d="M-112 30 L-80 30 Q-84 60 -60 84 L-90 84 Q-112 60 -112 30Z" fill="${c}"/><path d="M112 30 L80 30 Q84 60 60 84 L90 84 Q112 60 112 30Z" fill="${c}"/>`,
  headphones: (c = "#B9A6E8") =>
    `<path d="M-104 -6 Q-104 -120 0 -120 Q104 -120 104 -6" stroke="${INK}" stroke-width="16" fill="none"/><rect x="-128" y="-34" width="40" height="76" rx="18" fill="${c}"/><rect x="88" y="-34" width="40" height="76" rx="18" fill="${c}"/>`,
  crown: () =>
    `<path d="M-74 -62 L-86 -140 L-40 -104 L0 -158 L40 -104 L86 -140 L74 -62Z" fill="#F4C95D"/><rect x="-78" y="-76" width="156" height="22" rx="6" fill="#E2A93B"/><circle cx="0" cy="-106" r="10" fill="#D7372F"/><circle cx="-46" cy="-92" r="7" fill="#8C6BD9"/><circle cx="46" cy="-92" r="7" fill="#8C6BD9"/><circle cx="-86" cy="-142" r="9" fill="#F4C95D"/><circle cx="86" cy="-142" r="9" fill="#F4C95D"/><circle cx="0" cy="-160" r="9" fill="#F4C95D"/>`,
  shades: () =>
    `<rect x="-104" y="-22" width="208" height="10" rx="5" fill="#141018"/><path d="M-76 -22 h62 q4 44 -30 46 q-36 -2 -32 -46Z" fill="#141018"/><path d="M14 -22 h62 q4 44 -32 46 q-34 -2 -30 -46Z" fill="#141018"/><path d="M-62 -12 l18 0 M28 -12 l18 0" stroke="#fff" stroke-width="5" opacity="0.5" stroke-linecap="round"/>`,
  cowboy: () =>
    `<path d="M-150 -52 Q-110 -84 -70 -66 Q0 -40 70 -66 Q110 -84 150 -52 Q90 -24 0 -28 Q-90 -24 -150 -52Z" fill="#8A5A34"/><path d="M-68 -62 Q-74 -150 -24 -140 Q0 -126 24 -140 Q74 -150 68 -62 Q0 -44 -68 -62Z" fill="#A06B3F"/><path d="M-68 -78 Q0 -60 68 -78 L68 -64 Q0 -46 -68 -64Z" fill="#5B3A22"/>`,
  party: () =>
    `<path d="M-46 -62 L10 -190 L58 -62Z" fill="#8C6BD9"/><path d="M-30 -98 L42 -98 M-14 -134 L28 -134" stroke="#F4C95D" stroke-width="10"/><circle cx="10" cy="-192" r="16" fill="#F2793A"/>`,
  bowtie: () => `<path d="M0 0 L-44 -26 L-44 26Z M0 0 L44 -26 L44 26Z" fill="#141018"/><circle cx="0" cy="0" r="10" fill="#2A1B33"/>`,
  cape: (c = "#D7372F", t = 0) =>
    `<path d="M-70 -200 Q-${f(190 + 20 * wave(t))} -90 -${f(150 + 26 * wave(t, 0.3))} 40 Q-40 -10 0 -30 Q40 -10 ${f(150 + 26 * wave(t, 0.6))} 40 Q${f(190 + 20 * wave(t, 0.2))} -90 70 -200Z" fill="${c}"/>`,
};

// ---------- décors ----------
const ground = (y, color, extra = "") => `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="${color}"/>${extra}`;
const hill = (y, amp, color) => `<path d="M0 ${y} Q${W * 0.25} ${y - amp} ${W * 0.5} ${y} T${W} ${y} V${H} H0Z" fill="${color}"/>`;

const scenes = {
  "roi-des-pistes": (t) => {
    const blink = (t * 2) % 1;
    return (
      bg("#6FB6E8", "#FDE9D4", "#CBE4F5") +
      `<circle cx="560" cy="250" r="90" fill="#FFF3D6" opacity="0.9"/>` +
      `<path d="M-40 760 L170 420 L260 560 L400 330 L560 600 L640 500 L780 760Z" fill="#8FA9C9"/>` +
      `<path d="M170 420 L215 492 L182 500 L150 470 L128 488Z M400 330 L452 420 L412 432 L386 398 L356 416Z M640 500 L672 548 L642 552 L620 536Z" fill="#fff"/>` +
      hill(800, 60, "#EEF6FC") +
      `<path d="M0 900 L${W} 780 V${H} H0Z" fill="#fff"/>` +
      `<path d="M60 1010 L680 890" stroke="#D8E8F4" stroke-width="10" stroke-linecap="round"/>` +
      particles(t, { n: 60, seed: 11, color: "#fff", rMin: 3, rMax: 7 }) +
      `<g transform="translate(360 1010) rotate(-9)"><rect x="-230" y="-6" width="470" height="18" rx="9" fill="#E4572E"/><rect x="-250" y="24" width="470" height="18" rx="9" fill="#C8431F"/></g>` +
      place(cat({ blink, headOver: acc.bobble() + acc.goggles(), bodyOver: `<path d="M-90 -150 Q0 -120 90 -150 L92 -120 Q0 -90 -92 -120Z" fill="#B9A6E8"/>` }), 360, 1000, 1.25, t, { tilt: 3 }) +
      particles(t, { n: 24, seed: 5, color: "#fff", rMin: 5, rMax: 12, yMin: 940, yMax: 1140, dir: -1, opacity: 0.8 })
    );
  },
  "roi-de-la-danse": (t) => {
    const sw = 40 * wave(t);
    return (
      bg("#1A1026", "#3B1D52", "#2A1640") +
      `<path d="M${120 + sw} -20 L${-60} 1000 L${330} 1000Z" fill="#F4C95D" opacity="0.16"/>` +
      `<path d="M${600 - sw} -20 L${390} 1000 L${780} 1000Z" fill="#B9A6E8" opacity="0.2"/>` +
      `<path d="M360 -20 L140 1040 L580 1040Z" fill="#fff" opacity="0.12"/>` +
      twinkles(t, { n: 46, seed: 3, color: "#F4C95D", yMax: 820 }) +
      ground(1010, "#120A1B", `<ellipse cx="360" cy="1030" rx="300" ry="46" fill="#F4C95D" opacity="0.22"/>`) +
      particles(t, { n: 30, seed: 8, color: "#fff", rMin: 2, rMax: 4, yMin: 1100, yMax: 1280, opacity: 0.25 }) +
      place(
        cat({
          blink: (t * 2) % 1,
          headOver: acc.fedora(),
          bodyOver:
            `<path d="M-92 -92 Q-96 -196 -40 -196 L0 -110 L40 -196 Q96 -196 92 -92 Q90 -10 60 -4 L-60 -4 Q-90 -10 -92 -92Z" fill="#1B1322"/>` +
            twinkles(t, { n: 0, seed: 1 }) +
            [[-60, -140], [-40, -70], [-68, -40], [58, -150], [44, -84], [66, -34], [-20, -30], [22, -40]]
              .map(([x, y], i) => sparkle(x, y, 9 + 3 * wave(t, i / 8), "#F4C95D", f(0.6 + 0.4 * wave(t, i / 8))))
              .join(""),
        }),
        360, 1020, 1.25, t, { bob: 22, tilt: 7 }
      )
    );
  },
  "super-compagnon": (t) =>
    bg("#3A2A6B", "#F7B267", "#E0736B") +
    `<circle cx="360" cy="760" r="210" fill="#FFE2A8" opacity="0.75"/>` +
    [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M360 760 L${f(360 + 900 * Math.cos((i / 8) * TAU + t * TAU / 8))} ${f(760 + 900 * Math.sin((i / 8) * TAU + t * TAU / 8))} L${f(360 + 900 * Math.cos((i / 8) * TAU + 0.2 + t * TAU / 8))} ${f(760 + 900 * Math.sin((i / 8) * TAU + 0.2 + t * TAU / 8))}Z" fill="#fff" opacity="0.07"/>`).join("") +
    `<path d="M0 1280 V860 h70 v-90 h60 v140 h50 v-220 h80 v260 h60 V1280Z M720 1280 V820 h-80 v-110 h-50 v170 h-70 v-80 h-60 v170 h-50 V1280Z" fill="#2A1B45"/>` +
    [[20, 900], [90, 820], [200, 760], [230, 860], [560, 880], [610, 760], [660, 870], [520, 960]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="16" height="22" fill="#FFD98A" opacity="${f(0.5 + 0.4 * wave(t, i / 7))}"/>`).join("") +
    `<rect x="170" y="1040" width="380" height="240" fill="#1B1230"/><rect x="150" y="1020" width="420" height="30" fill="#2F2150"/>` +
    place(cat({ blink: (t * 2) % 1, behind: acc.cape("#D7372F", t), headOver: acc.mask("#2A1B45"), bodyOver: `<circle cx="0" cy="-104" r="34" fill="#F4C95D"/>` + sparkle(0, -104, 22, "#D7372F") }), 360, 1024, 1.2, t, { bob: 8 }),
  "mission-noel": (t) =>
    bg("#141B3C", "#3C4F8F", "#243169") +
    twinkles(t, { n: 50, seed: 21, yMax: 700 }) +
    `<circle cx="560" cy="230" r="80" fill="#FFF6DA"/><circle cx="530" cy="212" r="80" fill="#141B3C" opacity="0.18"/>` +
    `<path d="M0 980 L110 880 L220 980 V1280 H0Z M250 1000 L400 860 L550 1000 V1280 H250Z M520 990 L640 890 L760 990 V1280 H520Z" fill="#2B356B"/>` +
    `<path d="M0 980 L110 880 L220 980 L190 984 L110 912 L30 984Z M250 1000 L400 860 L550 1000 L512 1004 L400 900 L288 1004Z M520 990 L640 890 L760 990 L726 994 L640 922 L554 994Z" fill="#fff"/>` +
    [[80, 1050], [370, 1060], [430, 1060], [620, 1050]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="34" height="44" rx="4" fill="#FFD98A" opacity="${f(0.7 + 0.25 * wave(t, i / 4))}"/>`).join("") +
    place(
      `<path d="M-250 -10 Q-290 -10 -290 -60 M-250 -10 H230 Q290 -10 280 -70" stroke="#F4C95D" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M-210 -150 Q-230 -40 -150 -34 H180 Q250 -40 250 -130 Q170 -100 60 -100 Q-80 -100 -210 -150Z" fill="#B32620"/><path d="M-210 -150 Q-80 -100 60 -100 Q170 -100 250 -130" stroke="#F4C95D" stroke-width="10" fill="none"/><rect x="100" y="-190" width="74" height="74" rx="6" fill="#8C6BD9"/><rect x="130" y="-190" width="14" height="74" fill="#F4C95D"/><rect x="170" y="-164" width="60" height="50" rx="6" fill="#2E9E6B"/><rect x="194" y="-164" width="12" height="50" fill="#fff"/>` +
        `<g transform="translate(-50 -70) scale(0.82)">${cat({ blink: (t * 2) % 1, headOver: acc.santa(), bodyOver: `<rect x="-94" y="-150" width="188" height="30" rx="14" fill="#D7372F"/>` })}</g>` +
        `<path d="M-230 -130 Q-80 -70 60 -76 Q170 -76 250 -110 L250 -60 Q250 -34 190 -34 H-150 Q-222 -40 -230 -130Z" fill="#D7372F"/>`,
      360, 800, 1.2, t, { bob: 22, tilt: 3 }
    ) +
    particles(t, { n: 70, seed: 4, color: "#fff", rMin: 3, rMax: 7, opacity: 0.85 }),
  "pompier-de-choc": (t) =>
    bg("#3D2244", "#F7A35C", "#E46A4E") +
    `<path d="M0 1000 V700 h120 v-120 h130 v420Z M470 1000 V640 h110 v-90 h140 v450Z" fill="#3A2038"/>` +
    [[30, 740], [80, 820], [160, 640], [200, 760], [500, 700], [600, 600], [650, 720], [540, 840]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="26" height="36" fill="#FFD98A" opacity="${f(0.5 + 0.4 * wave(t, i / 8))}"/>`).join("") +
    particles(t, { n: 34, seed: 9, colors: ["#FFD98A", "#F2793A", "#fff"], rMin: 2, rMax: 6, dir: -1, yMax: 900, opacity: 0.8 }) +
    ground(1000, "#3A2038") +
    `<g transform="translate(360 1050)"><rect x="-330" y="-190" width="660" height="170" rx="20" fill="#D7372F"/><rect x="-330" y="-110" width="660" height="18" fill="#F4C95D"/><rect x="180" y="-170" width="120" height="56" rx="8" fill="#BFE2F5"/><circle cx="-200" cy="-10" r="52" fill="#1B1322"/><circle cx="-200" cy="-10" r="22" fill="#B7B0BD"/><circle cx="210" cy="-10" r="52" fill="#1B1322"/><circle cx="210" cy="-10" r="22" fill="#B7B0BD"/><rect x="-310" y="-226" width="420" height="16" rx="6" fill="#B7B0BD"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${-290 + i * 70}" y="-226" width="10" height="36" fill="#B7B0BD"/>`).join("")}<circle cx="290" cy="-204" r="16" fill="#8FD0FF" opacity="${f(0.5 + 0.5 * wave(t * 3))}"/></g>` +
    place(dog({ blink: (t * 2) % 1, headOver: acc.fireHelmet(), bodyOver: `<path d="M-92 -92 Q-96 -190 0 -190 Q96 -190 92 -92 Q90 -10 60 -4 L-60 -4 Q-90 -10 -92 -92Z" fill="#3A2A22"/><rect x="-92" y="-80" width="184" height="18" fill="#F4C95D"/><rect x="-10" y="-190" width="20" height="186" fill="#F4C95D"/>` }), 360, 1130, 1.1, t, { bob: 8 }),
  "star-du-foot": (t) =>
    bg("#10233B", "#1E5B49", "#18405A") +
    [[90, 170], [630, 170]].map(([x, y]) => `<rect x="${x - 8}" y="${y}" width="16" height="420" fill="#28405E"/><rect x="${x - 70}" y="${y - 70}" width="140" height="90" rx="10" fill="#28405E"/>${[0, 1, 2].map((i) => [0, 1].map((j) => `<circle cx="${x - 40 + i * 40}" cy="${y - 46 + j * 40}" r="14" fill="#FFF6DA"/>`).join("")).join("")}<path d="M${x} ${y} L${x - 260} 1000 L${x + 260} 1000Z" fill="#fff" opacity="0.07"/>`).join("") +
    `<rect x="0" y="560" width="${W}" height="200" fill="#1B2F4B"/>` +
    particles(t, { n: 80, seed: 31, colors: ["#F4C95D", "#fff", "#F2793A", "#B9A6E8"], rMin: 2, rMax: 4, yMin: 570, yMax: 750, opacity: 0.7, drift: 6 }) +
    ground(760, "#2E8B57") +
    [0, 1, 2, 3, 4].map((i) => `<rect x="0" y="${760 + i * 110}" width="${W}" height="55" fill="#2A7F50"/>`).join("") +
    `<ellipse cx="360" cy="860" rx="210" ry="56" fill="none" stroke="#fff" stroke-width="8" opacity="0.7"/><rect x="0" y="856" width="${W}" height="8" fill="#fff" opacity="0.7"/>` +
    particles(t, { n: 40, seed: 2, colors: ["#F4C95D", "#fff", "#F2793A", "#B9A6E8"], rMin: 5, rMax: 9, shape: "rect", opacity: 0.9 }) +
    place(cat({ blink: (t * 2) % 1, bodyOver: `<path d="M-92 -92 Q-96 -190 0 -190 Q96 -190 92 -92 Q90 -30 70 -22 L-70 -22 Q-90 -30 -92 -92Z" fill="#F2793A"/><rect x="-16" y="-190" width="32" height="168" fill="#fff"/><text x="0" y="-78" font-family="Arial" font-weight="700" font-size="56" text-anchor="middle" fill="#2A1B33">10</text>` }), 330, 1100, 1.2, t, { bob: 10 }) +
    `<g transform="translate(${f(540 + 14 * wave(t))} ${f(1060 - Math.abs(80 * wave(t / 1, 0.1)))}) rotate(${f(360 * t)})"><circle r="56" fill="#fff"/><path d="M0 -22 L21 -7 L13 18 L-13 18 L-21 -7Z" fill="#2A1B33"/><path d="M0 -56 L0 -22 M53 -17 L21 -7 M33 45 L13 18 M-33 45 L-13 18 M-53 -17 L-21 -7" stroke="#2A1B33" stroke-width="5"/></g>`,
  "grand-chef": (t) =>
    bg("#F6E1C3", "#EBC79C") +
    [0, 1, 2, 3, 4, 5, 6].map((r) => [0, 1, 2, 3, 4, 5].map((c) => `<rect x="${c * 120 + (r % 2) * 60 - 60}" y="${r * 90 + 120}" width="116" height="86" rx="6" fill="#FBEEDB" opacity="0.7"/>`).join("")).join("") +
    `<rect x="60" y="150" width="600" height="16" rx="8" fill="#8A5A34"/>` +
    [[150, 0], [300, 20], [450, -6], [580, 14]].map(([x, d], i) => `<g transform="rotate(${f(3 * wave(t, i / 4))} ${x} 160)"><rect x="${x - 4}" y="160" width="8" height="${70 + d}" fill="#5B3A22"/><circle cx="${x}" cy="${290 + d}" r="${52 - i * 4}" fill="#C8743A"/><circle cx="${x}" cy="${290 + d}" r="${40 - i * 4}" fill="#DE8B4B"/></g>`).join("") +
    ground(1010, "#7A4B2A", `<rect x="0" y="1000" width="${W}" height="34" fill="#F7F1E8"/>`) +
    place(cat({ blink: (t * 2) % 1, headOver: acc.toque(), bodyOver: `<path d="M-92 -92 Q-96 -190 0 -190 Q96 -190 92 -92 Q90 -10 60 -4 L-60 -4 Q-90 -10 -92 -92Z" fill="#fff"/><circle cx="-20" cy="-140" r="7" fill="#2A1B33"/><circle cx="-20" cy="-104" r="7" fill="#2A1B33"/><circle cx="-20" cy="-68" r="7" fill="#2A1B33"/><circle cx="20" cy="-140" r="7" fill="#2A1B33"/><circle cx="20" cy="-104" r="7" fill="#2A1B33"/><circle cx="20" cy="-68" r="7" fill="#2A1B33"/><path d="M-40 -196 L0 -160 L40 -196 L30 -150 L-30 -150Z" fill="#E4572E"/>` }), 300, 1004, 1.2, t, { bob: 8 }) +
    `<g transform="translate(540 ${f(960 + 10 * wave(t))}) rotate(${f(-8 + 6 * wave(t))})"><rect x="-180" y="-8" width="110" height="16" rx="8" fill="#2A1B33"/><path d="M-90 -18 H90 Q84 40 0 40 Q-84 40 -90 -18Z" fill="#3A2A33"/><ellipse cx="0" cy="-18" rx="90" ry="14" fill="#55424D"/></g>` +
    [0, 1, 2].map((i) => `<path d="M${500 + i * 40} ${f(900 - 120 * ((t + i / 3) % 1))} q14 -24 0 -48 q-14 -24 0 -48" stroke="#fff" stroke-width="8" fill="none" opacity="${f(0.7 * (1 - ((t + i / 3) % 1)))}" stroke-linecap="round"/>`).join("") +
    `<g transform="translate(540 ${f(820 - 60 * Math.abs(wave(t)))}) rotate(${f(360 * t)})"><ellipse rx="40" ry="14" fill="#F4C95D"/></g>`,
  "mission-espace": (t) =>
    bg("#0C0A22", "#2B1E5C", "#161238") +
    twinkles(t, { n: 110, seed: 13, yMax: 1000 }) +
    `<g transform="translate(520 300) rotate(-18)"><ellipse rx="190" ry="34" fill="none" stroke="#F4C95D" stroke-width="12" opacity="0.8"/><circle r="110" fill="#F2793A"/><path d="M-104 -30 Q0 -70 104 -30 M-110 14 Q0 -30 110 14 M-92 60 Q0 20 92 60" stroke="#E0602A" stroke-width="14" fill="none"/><path d="M-188 6 A190 34 0 0 0 188 6" fill="none" stroke="#F4C95D" stroke-width="12"/></g>` +
    `<circle cx="130" cy="520" r="34" fill="#B9A6E8"/>` +
    `<path d="M0 1080 Q360 980 720 1080 V1280 H0Z" fill="#8E86A8"/><ellipse cx="130" cy="1140" rx="70" ry="18" fill="#746C8F"/><ellipse cx="600" cy="1180" rx="90" ry="22" fill="#746C8F"/><ellipse cx="400" cy="1240" rx="50" ry="12" fill="#746C8F"/>` +
    `<g transform="translate(590 1050)"><rect x="-4" y="-200" width="8" height="200" fill="#F5F7FB"/><path d="M4 -200 q${f(40 + 8 * wave(t))} 16 80 0 v56 q-40 16 -80 0Z" fill="#F2793A"/></g>` +
    place(cat({ blink: (t * 2) % 1, headOver: acc.spaceHelmet(), bodyOver: `<path d="M-100 -92 Q-104 -200 0 -200 Q104 -200 100 -92 Q98 0 60 4 L-60 4 Q-98 0 -100 -92Z" fill="#F5F7FB"/><rect x="-44" y="-140" width="88" height="60" rx="10" fill="#DDE3EE"/><circle cx="-20" cy="-110" r="10" fill="#F2793A"/><circle cx="14" cy="-110" r="10" fill="#8C6BD9"/><rect x="-100" y="-60" width="200" height="14" fill="#F2793A"/>` }), 330, 1000, 1.15, t, { bob: 34, tilt: 6 }),
  "a-toute-vitesse": (t) => {
    const off = (t * 4 * 240) % 240;
    return (
      bg("#57B8E6", "#F9E7C8", "#BFE3F3") +
      `<rect x="0" y="560" width="${W}" height="150" fill="#3B4A63"/>` +
      particles(t, { n: 90, seed: 6, colors: ["#F4C95D", "#fff", "#F2793A", "#B9A6E8"], rMin: 3, rMax: 5, yMin: 570, yMax: 700, opacity: 0.8, drift: 4 }) +
      [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<rect x="${i * 90}" y="710" width="90" height="34" fill="${i % 2 ? "#fff" : "#D7372F"}"/>`).join("") +
      ground(744, "#4A4458") +
      [0, 1, 2, 3, 4].map((i) => `<rect x="${f(i * 240 - off)}" y="930" width="130" height="14" fill="#fff" opacity="0.8"/>`).join("") +
      [0, 1, 2, 3, 4, 5].map((i) => `<rect x="${f(((i * 150 - t * 3 * W) % (W + 200) + W + 200) % (W + 200) - 200)}" y="${780 + i * 70}" width="180" height="6" rx="3" fill="#fff" opacity="0.35"/>`).join("") +
      `<g transform="translate(${f(360 + 10 * wave(t))} ${f(1120 + 4 * wave(t * 4))})">` +
      `<g transform="translate(-20 -110) scale(0.9)">${cat({ blink: (t * 2) % 1, headOver: acc.raceHelmet() })}</g>` +
      `<path d="M-320 -40 Q-300 -130 -180 -130 H140 Q250 -130 320 -60 V10 H-320Z" fill="#E4572E"/><rect x="-320" y="-56" width="640" height="18" fill="#fff"/><path d="M-330 -150 h90 v24 h-90Z M-296 -130 h20 v70 h-20Z" fill="#2A1B33"/><circle cx="-190" cy="14" r="62" fill="#1B1322"/><circle cx="-190" cy="14" r="26" fill="#F4C95D"/><circle cx="200" cy="14" r="62" fill="#1B1322"/><circle cx="200" cy="14" r="26" fill="#F4C95D"/><circle cx="20" cy="-74" r="40" fill="#fff"/><text x="20" y="-56" font-family="Arial" font-weight="700" font-size="50" text-anchor="middle" fill="#2A1B33">1</text></g>`
    );
  },
  "dj-superstar": (t) =>
    bg("#150B2A", "#3A1458", "#240F42") +
    [0, 1, 2, 3, 4, 5].map((i) => `<path d="M360 -40 L${f(360 + 900 * Math.sin((i - 2.5) * 0.36 + 0.3 * wave(t, i / 6)))} 1000" stroke="${["#B9A6E8", "#F2793A", "#7BE0D6"][i % 3]}" stroke-width="6" opacity="0.5"/>`).join("") +
    twinkles(t, { n: 30, seed: 17, color: "#B9A6E8", yMax: 700 }) +
    Array.from({ length: 16 }, (_, i) => { const h = 60 + 150 * Math.abs(wave(t * 4, i / 16) * wave(t * 2, i / 5)); return `<rect x="${24 + i * 43}" y="${f(820 - h)}" width="30" height="${f(h)}" rx="6" fill="${i % 2 ? "#B9A6E8" : "#F2793A"}" opacity="0.55"/>`; }).join("") +
    place(dog({ blink: (t * 2) % 1, headOver: acc.headphones() + acc.shades(), bodyOver: `<path d="M-92 -92 Q-96 -190 0 -190 Q96 -190 92 -92 Q90 -10 60 -4 L-60 -4 Q-90 -10 -92 -92Z" fill="#1B1322"/>` + sparkle(0, -110, 30, "#F4C95D") }), 360, 1010, 1.2, t, { bob: 20, tilt: 5 }) +
    `<rect x="40" y="1000" width="640" height="280" rx="20" fill="#1B1230"/><rect x="40" y="1000" width="640" height="16" fill="#B9A6E8"/>` +
    [200, 520].map((x) => `<g transform="translate(${x} 1110) rotate(${f(360 * t * 2)})"><circle r="84" fill="#0B0714"/><circle r="60" fill="none" stroke="#3A2A55" stroke-width="4"/><circle r="26" fill="#F2793A"/><rect x="-3" y="-80" width="6" height="30" fill="#fff" opacity="0.6"/></g>`).join("") +
    `<rect x="330" y="1050" width="60" height="130" rx="8" fill="#2F2150"/><rect x="350" y="${f(1090 + 30 * wave(t * 2))}" width="20" height="30" rx="4" fill="#F4C95D"/>`,
  "sa-majeste": (t) =>
    bg("#3B0F2B", "#7A1F3D", "#5A1634") +
    `<path d="M0 0 H${W} V80 Q360 180 0 80Z" fill="#B32620"/>` +
    `<path d="M0 0 Q150 300 40 900 L0 900Z M${W} 0 Q570 300 680 900 L${W} 900Z" fill="#9E1F2E"/><path d="M40 620 q40 20 60 -30 M680 620 q-40 20 -60 -30" stroke="#F4C95D" stroke-width="12" fill="none"/>` +
    `<path d="M210 1000 V420 Q210 300 360 280 Q510 300 510 420 V1000Z" fill="#8C1F35"/><path d="M210 1000 V420 Q210 300 360 280 Q510 300 510 420 V1000" stroke="#F4C95D" stroke-width="18" fill="none"/><circle cx="360" cy="270" r="30" fill="#F4C95D"/>` +
    twinkles(t, { n: 26, seed: 23, color: "#F4C95D", yMax: 900 }) +
    ground(1000, "#2A0D20") + `<path d="M260 1000 L160 1280 H560 L460 1000Z" fill="#B32620"/><path d="M260 1000 L160 1280 M460 1000 L560 1280" stroke="#F4C95D" stroke-width="8"/>` +
    place(cat({ blink: (t * 2) % 1, behind: acc.cape("#B32620", t) + `<path d="M-150 30 Q0 -10 150 30 L156 62 Q0 20 -156 62Z" fill="#fff"/>`, headOver: acc.crown(), bodyOver: `<path d="M-96 -170 Q0 -130 96 -170 L98 -130 Q0 -92 -98 -130Z" fill="#fff"/>` + [-70, -34, 0, 34, 70].map((x) => `<ellipse cx="${x}" cy="${-140 + Math.abs(x) * -0.12}" rx="5" ry="9" fill="#2A1B33"/>`).join("") }), 360, 1010, 1.2, t, { bob: 6, tilt: 1.5 }),
  "surfeur-de-l-extreme": (t) =>
    bg("#3CC4D9", "#FFE9B8", "#A6E6E0") +
    `<circle cx="150" cy="240" r="100" fill="#FFF3C4"/>` +
    `<path d="M0 640 Q200 560 380 600 T720 520 V1280 H0Z" fill="#1FA5B8"/>` +
    `<path d="M${W} 380 Q${f(380 + 20 * wave(t))} 360 ${f(300 + 20 * wave(t))} 640 Q${f(280 + 20 * wave(t))} 820 420 900 Q200 880 0 960 V1280 H${W}Z" fill="#12879B"/>` +
    `<path d="M${W} 380 Q${f(380 + 20 * wave(t))} 360 ${f(300 + 20 * wave(t))} 640 Q${f(340 + 20 * wave(t))} 520 ${f(470 + 10 * wave(t))} 470 Q600 420 ${W} 440Z" fill="#fff" opacity="0.9"/>` +
    particles(t, { n: 40, seed: 14, color: "#fff", rMin: 4, rMax: 10, yMin: 380, yMax: 700, dir: -1, opacity: 0.8 }) +
    `<path d="M0 1060 Q180 ${f(1010 + 16 * wave(t))} 360 1060 T720 1060 V1280 H0Z" fill="#0E6E80"/>` +
    place(`<g transform="rotate(-10)"><path d="M-300 0 Q-320 -34 -200 -40 H220 Q340 -30 300 0 Q200 26 -200 22 Q-300 20 -300 0Z" fill="#F2793A"/><path d="M-280 -10 H290" stroke="#fff" stroke-width="10"/><g transform="translate(0 -36)">${dog({ blink: (t * 2) % 1, headOver: acc.shades(), bodyOver: `<path d="M-70 -30 Q0 -70 70 -30 L76 -4 L-76 -4Z" fill="#8C6BD9"/>` })}</g></g>`, 360, 1050, 1.15, t, { bob: 20, tilt: 5 }) +
    particles(t, { n: 24, seed: 15, color: "#fff", rMin: 4, rMax: 9, yMin: 1040, yMax: 1200, dir: -1, opacity: 0.7 }),
  "bienvenue-au-far-west": (t) =>
    bg("#F2793A", "#FBD8A0", "#F6B26B") +
    `<circle cx="360" cy="640" r="170" fill="#FFE9B8"/>` +
    `<path d="M-20 820 V600 h120 v-90 h110 v130 h90 v180Z M460 820 V640 h80 v-150 h140 v100 h80 v230Z" fill="#B5532E"/>` +
    hill(830, 30, "#D98A4E") + ground(900, "#C6763E") +
    [[110, 900, 1], [620, 940, 0.8]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-22" y="-240" width="44" height="240" rx="22" fill="#3F7D4E"/><path d="M-22 -110 h-50 q-24 0 -24 -24 v-70" stroke="#3F7D4E" stroke-width="36" fill="none" stroke-linecap="round"/><path d="M22 -140 h46 q24 0 24 -24 v-50" stroke="#3F7D4E" stroke-width="36" fill="none" stroke-linecap="round"/></g>`).join("") +
    `<g transform="translate(${f(((t * (W + 240)) % (W + 240)) - 120)} ${f(1180 - 30 * Math.abs(wave(t * 3)))}) rotate(${f(720 * t)})"><circle r="46" fill="none" stroke="#8A5A34" stroke-width="8"/><path d="M-40 -20 L40 20 M-20 40 L20 -40 M-44 10 L44 -10 M-10 -44 L10 44" stroke="#8A5A34" stroke-width="5"/></g>` +
    particles(t, { n: 24, seed: 19, color: "#FBE3C4", rMin: 3, rMax: 8, yMin: 1000, yMax: 1280, opacity: 0.5, dir: -1 }) +
    place(cat({ blink: (t * 2) % 1, headOver: acc.cowboy(), bodyOver: `<path d="M-80 -180 Q0 -140 80 -180 L40 -110 L0 -130 L-40 -110Z" fill="#D7372F"/><path d="M-92 -92 Q-90 -160 -60 -176 L-50 -10 L-64 -4 Q-90 -10 -92 -92Z M92 -92 Q90 -160 60 -176 L50 -10 L64 -4 Q90 -10 92 -92Z" fill="#6B4226"/><path d="M40 -112 l8 16 l18 2 l-13 12 l4 18 l-17 -9 l-17 9 l4 -18 l-13 -12 l18 -2Z" fill="#F4C95D"/>` }), 360, 1080, 1.2, t, { bob: 6 }),
  "joyeux-anniversaire": (t) =>
    bg("#FBD3C4", "#FCEBD2", "#F9DCCB") +
    `<path d="M0 90 Q360 250 720 90" stroke="#2A1B33" stroke-width="4" fill="none"/>` +
    [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const x = 50 + i * 88; const y = 90 + 80 * Math.sin((x / 720) * Math.PI) * 1.0; return `<path d="M${x - 30} ${f(y + 16)} L${x + 30} ${f(y + 16)} L${x} ${f(y + 86 + 6 * wave(t, i / 8))}Z" fill="${["#F2793A", "#8C6BD9", "#F4C95D", "#E7836F"][i % 4]}"/>`; }).join("") +
    [[110, 520, "#8C6BD9", 0], [220, 380, "#F2793A", 0.3], [560, 420, "#F4C95D", 0.6], [640, 560, "#E7836F", 0.15]].map(([x, y, c, p]) => `<g transform="translate(${f(x + 10 * wave(t, p))} ${f(y + 22 * wave(t, p + 0.25))})"><path d="M0 70 q${f(10 * wave(t, p))} 120 -6 300" stroke="#2A1B33" stroke-width="3" fill="none" opacity="0.5"/><ellipse rx="62" ry="76" fill="${c}"/><ellipse cx="-20" cy="-26" rx="14" ry="22" fill="#fff" opacity="0.4"/><path d="M-10 74 L10 74 L0 62Z" fill="${c}"/></g>`).join("") +
    ground(1040, "#F3C9A8") +
    place(cat({ blink: (t * 2) % 1, headOver: acc.party(), bodyOver: `<g transform="translate(0 -182)">${acc.bowtie().replaceAll("#141018", "#8C6BD9")}</g>` }), 250, 1050, 1.15, t, { bob: 12 }) +
    `<g transform="translate(520 1090)"><rect x="-130" y="-120" width="260" height="120" rx="16" fill="#FFF6E8"/><path d="M-130 -100 q26 50 52 0 q26 50 52 0 q26 50 52 0 q26 50 52 0 q26 50 52 0 v-10 q0 -16 -16 -16 h-228 q-16 0 -16 16Z" fill="#E7836F"/><rect x="-90" y="-210" width="180" height="96" rx="14" fill="#FFF6E8"/><path d="M-90 -196 q22 40 45 0 q22 40 45 0 q22 40 45 0 q22 40 45 0 q0 -14 -14 -14 h-152 q-14 0 -14 14Z" fill="#8C6BD9"/>${[-50, 0, 50].map((x, i) => `<rect x="${x - 6}" y="-262" width="12" height="52" rx="4" fill="#F4C95D"/><path d="M${x} -${f(300 + 6 * wave(t * 3, i / 3))} q14 22 0 36 q-14 -14 0 -36Z" fill="#F2793A"/>`).join("")}<rect x="-160" y="-6" width="320" height="16" rx="8" fill="#fff"/></g>` +
    particles(t, { n: 60, seed: 27, colors: ["#F2793A", "#8C6BD9", "#F4C95D", "#E7836F", "#7BC8A4"], rMin: 5, rMax: 9, shape: "rect", opacity: 0.95 }),
  "agents-secrets": (t) =>
    bg("#0B1F2E", "#1C4A5A", "#12303F") +
    `<circle cx="360" cy="560" r="330" fill="#fff" opacity="0.08"/><circle cx="360" cy="560" r="230" fill="#fff" opacity="0.07"/>` +
    `<path d="M0 900 V640 h90 v-70 h80 v120 h70 v210Z M720 900 V600 h-110 v90 h-90 v-50 h-60 v260Z" fill="#0A1822"/>` +
    [[30, 680], [110, 620], [560, 660], [660, 640], [640, 760]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="14" height="20" fill="#FFD98A" opacity="${f(0.4 + 0.4 * wave(t, i / 5))}"/>`).join("") +
    ground(900, "#0A1822") +
    [0, 1, 2, 3].map((i) => `<path d="M-20 ${f(980 + i * 80 + 30 * wave(t, i / 4))} L740 ${f(940 + i * 80 - 30 * wave(t, i / 4))}" stroke="#FF5A5F" stroke-width="5" opacity="0.75"/><path d="M-20 ${f(980 + i * 80 + 30 * wave(t, i / 4))} L740 ${f(940 + i * 80 - 30 * wave(t, i / 4))}" stroke="#FF5A5F" stroke-width="16" opacity="0.15"/>`).join("") +
    place(dog({ blink: (t * 2) % 1, headOver: acc.shades(), bodyOver: `<path d="M-92 -92 Q-96 -190 -30 -194 L0 -120 L30 -194 Q96 -190 92 -92 Q90 -10 60 -4 L-60 -4 Q-90 -10 -92 -92Z" fill="#141018"/><path d="M-30 -194 L0 -120 L30 -194Z" fill="#fff"/><g transform="translate(0 -178)">${acc.bowtie()}</g>` }), 520, 1090, 0.98, t, { bob: 8, phase: 0.3 }) +
    place(cat({ blink: (t * 2 + 0.4) % 1, headOver: acc.shades(), bodyOver: `<path d="M-92 -92 Q-96 -190 -30 -194 L0 -120 L30 -194 Q96 -190 92 -92 Q90 -10 60 -4 L-60 -4 Q-90 -10 -92 -92Z" fill="#141018"/><path d="M-30 -194 L0 -120 L30 -194Z" fill="#fff"/><g transform="translate(0 -178)">${acc.bowtie()}</g>` }), 230, 1130, 1.08, t, { bob: 8 }),
  "sur-mesure": (t) =>
    bg("#CDBDF2", "#FCEBD2", "#EBD9F2") +
    twinkles(t, { n: 30, seed: 41, color: "#fff", yMax: 800, rMax: 6 }) +
    [[150, 300, 1], [560, 420, 0.8], [330, 620, 0.6]].map(([x, y, s], i) => `<g transform="translate(${f(x + 24 * wave(t, i / 3))} ${y}) scale(${s})" fill="#fff" opacity="0.85"><ellipse rx="110" ry="40"/><circle cx="-40" cy="-30" r="44"/><circle cx="30" cy="-44" r="56"/></g>`).join("") +
    [[120, 760], [600, 700], [520, 240], [220, 480], [640, 900]].map(([x, y], i) => sparkle(x, y, 26 + 10 * wave(t, i / 5), "#F4C95D", f(0.6 + 0.4 * wave(t, i / 5)))).join("") +
    hill(1060, 40, "#B9A6E8") +
    place(cat({ blink: (t * 2) % 1, headOver: sparkle(0, -150, 40, "#F4C95D") }), 320, 1070, 1.2, t, { bob: 10 }) +
    `<g transform="translate(500 ${f(900 + 12 * wave(t))}) rotate(${f(24 + 6 * wave(t))})"><rect x="-8" y="-10" width="16" height="230" rx="8" fill="#2A1B33"/>${sparkle(0, -40, 54, "#F2793A")}</g>`,
};

/** Photo « avant » de la démonstration : le même chat, sur son canapé. */
function beforeScene() {
  return (
    `<rect width="${W}" height="${H}" fill="#E9DFD0"/>` +
    `<rect x="0" y="0" width="${W}" height="820" fill="#DDD3C6"/>` +
    `<rect x="90" y="150" width="210" height="270" fill="#F7F1E8"/><rect x="108" y="168" width="174" height="234" fill="#B8C9B4"/><path d="M108 402 L170 300 L220 360 L250 320 L282 402Z" fill="#8FA78A"/>` +
    `<rect x="470" y="230" width="150" height="190" fill="#F7F1E8"/><circle cx="545" cy="325" r="50" fill="#E3C7B0"/>` +
    `<rect x="-30" y="600" width="780" height="520" rx="60" fill="#8E9AA6"/><rect x="-30" y="820" width="780" height="330" rx="50" fill="#A3AEB9"/><rect x="-60" y="700" width="170" height="440" rx="60" fill="#7F8B97"/><rect x="610" y="700" width="170" height="440" rx="60" fill="#7F8B97"/>` +
    `<rect x="130" y="730" width="190" height="150" rx="30" fill="#D9A679" transform="rotate(-8 225 805)"/>` +
    `<rect x="0" y="1140" width="${W}" height="140" fill="#B89F86"/>` +
    `<g transform="translate(390 990) scale(1.2)">${cat({})}</g>`
  );
}

const svgDoc = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg>`;

function run(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: [input ? "pipe" : "ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} a échoué (${code})\n${err.slice(-800)}`))));
    if (input) input(p.stdin);
  });
}

async function renderScene(slug, { postersOnly }) {
  const dir = path.join(OUT, "templates", slug);
  mkdirSync(dir, { recursive: true });
  const scene = scenes[slug];
  await sharp(Buffer.from(svgDoc(scene(0.12)))).webp({ quality: 86 }).toFile(path.join(dir, "poster.webp"));
  if (postersOnly) return;

  const master = path.join(dir, "_loop.mp4");
  await run(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium", master],
    async (stdin) => {
      for (let i = 0; i < FRAMES; i++) {
        const png = await sharp(Buffer.from(svgDoc(scene(i / FRAMES)))).png({ compressionLevel: 1 }).toBuffer();
        if (!stdin.write(png)) await new Promise((r) => stdin.once("drain", r));
      }
      stdin.end();
    }
  );
  // Aperçu léger pour le catalogue (5 s, 432x768, sans son).
  await run("ffmpeg", ["-y", "-loglevel", "error", "-i", master, "-vf", "scale=432:768", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "30", "-preset", "slow", "-movflags", "+faststart", path.join(dir, "preview.mp4")]);
  // « Film » provisoire de 20 s (la boucle répétée 4 fois), 720x1280.
  await run("ffmpeg", ["-y", "-loglevel", "error", "-stream_loop", "3", "-i", master, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-movflags", "+faststart", path.join(dir, "film.mp4")]);
  const { rmSync } = await import("node:fs");
  rmSync(master);
}

async function main() {
  const args = process.argv.slice(2);
  const postersOnly = args.includes("--posters");
  const only = args.filter((a) => !a.startsWith("--"));
  const slugs = Object.keys(scenes).filter((s) => only.length === 0 || only.includes(s));

  mkdirSync(path.join(OUT, "home"), { recursive: true });
  await sharp(Buffer.from(svgDoc(beforeScene()))).webp({ quality: 86 }).toFile(path.join(OUT, "home", "before.webp"));

  const queue = [...slugs];
  const started = Date.now();
  async function worker() {
    for (let slug = queue.shift(); slug; slug = queue.shift()) {
      const t0 = Date.now();
      await renderScene(slug, { postersOnly });
      console.log(`✓ ${slug} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    }
  }
  await Promise.all(Array.from({ length: postersOnly ? 4 : 3 }, worker));
  console.log(`Médias provisoires générés en ${((Date.now() - started) / 1000).toFixed(0)} s → ${path.relative(ROOT, OUT)}`);
  if (!existsSync(path.join(OUT, "templates"))) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
