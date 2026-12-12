import "server-only";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Montage d'un film vertical avec FFmpeg (processus séparés, asynchrones : le serveur n'est jamais bloqué).
 * Utilisé par la production (films des commandes), le laboratoire (films d'essai) et le marketing.
 *
 * Un film = une suite de segments : clips vidéo, photo de l'animal (intro), cartons de texte.
 * Son : musique (avec point de départ) + bruitages synthétisés localement (marketing/facebook/audio.mjs, SCENE=cues).
 * Marquages : `stamp` (ex. « SIMULATION », « LABO · TEST INTERNE ») est TOUJOURS incrusté s'il est fourni, même
 * sans filigrane ; `watermark` ajoute le filigrane MyPetMovie (option du client).
 * Prérequis : ffmpeg et ffprobe dans le PATH.
 */
export type AssembleSegment =
  | { kind: "clip"; file: string; seconds: number }
  | { kind: "photo"; file: string; seconds: number; title?: string; kicker?: string }
  | { kind: "card"; seconds: number; title: string; subtitle?: string; background?: string };

export interface AssembleSpec {
  segments: AssembleSegment[];
  out: string;
  music?: { file: string; start?: number } | null;
  sfx?: { t: number; type: string }[];
  stamp?: string | null;
  watermark?: boolean;
  width?: number;
  height?: number;
  fps?: number;
}

const ROOT = /*turbopackIgnore: true*/ process.cwd();

export function run(cmd: string, args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, windowsHide: true });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-8000)));
    const timer = setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs ?? 10 * 60_000);
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(cmd)} a échoué (code ${code}) : ${stderr.trim().split("\n").slice(-3).join(" ")}`));
    });
  });
}

export const ffmpeg = (args: string[], cwd?: string) => run("ffmpeg", ["-y", "-loglevel", "error", ...args], { cwd });

export async function probe(file: string): Promise<{ width: number | null; height: number | null; duration: number | null }> {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=width,height:format=duration", "-of", "json", file]);
    const j = JSON.parse(stdout) as { streams?: { width?: number; height?: number }[]; format?: { duration?: string } };
    const s = j.streams?.find((x) => x.width) ?? {};
    return { width: s.width ?? null, height: s.height ?? null, duration: j.format?.duration ? Math.round(Number(j.format.duration) * 100) / 100 : null };
  } catch {
    return { width: null, height: null, duration: null };
  }
}

/** Polices TrueType disponibles (FFmpeg ne lit pas les woff2 du site) : la première trouvée est utilisée. */
const TITLE_FONTS = ["C:/Windows/Fonts/georgiab.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/System/Library/Fonts/Supplemental/Georgia Bold.ttf"];
const SANS_FONTS = ["C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"];
const firstExisting = (list: string[]) => list.find((f) => existsSync(f)) ?? null;

/** Texte affiché par drawtext, lu depuis un fichier (aucun problème d'échappement des apostrophes ou deux-points). */
function textFilter(dir: string, name: string, text: string, font: string | null, opts: string) {
  if (!font || !text) return null;
  writeFileSync(path.join(dir, `${name}.txt`), text);
  return `drawtext=fontfile=${font}:textfile=${name}.txt:${opts}`;
}

export async function assembleFilm(spec: AssembleSpec): Promise<{ file: string; duration: number }> {
  const W = spec.width ?? 1080, H = spec.height ?? 1920, FPS = spec.fps ?? 30;
  const tmp = mkdtempSync(path.join(os.tmpdir(), "mpm-film-"));
  try {
    const title = firstExisting(TITLE_FONTS), sans = firstExisting(SANS_FONTS);
    if (title) copyFileSync(title, path.join(tmp, "title.ttf"));
    if (sans) copyFileSync(sans, path.join(tmp, "sans.ttf"));
    const tf = title ? "title.ttf" : null, sf = sans ? "sans.ttf" : null;
    const marks = [
      spec.stamp ? textFilter(tmp, "stamp", spec.stamp, sf, "fontsize=30:fontcolor=white@0.9:box=1:boxcolor=black@0.45:boxborderw=10:x=(w-tw)/2:y=h-150") : null,
      spec.watermark ? textFilter(tmp, "wm", "MyPetMovie", tf, "fontsize=44:fontcolor=white@0.55:x=w-tw-40:y=60") : null,
    ].filter(Boolean).join(",");
    const withMarks = (f: string) => (marks ? `${f},${marks}` : f);

    const segs: string[] = [];
    let t = 0;
    for (const [i, s] of spec.segments.entries()) {
      const out = path.join(tmp, `seg${i}.mp4`);
      const fit = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`;
      if (s.kind === "clip") {
        await ffmpeg(["-stream_loop", "-1", "-i", s.file, "-t", String(s.seconds), "-vf", withMarks(`fps=${FPS},${fit}`), "-an", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", out], tmp);
      } else if (s.kind === "photo") {
        const texts = [
          s.kicker ? textFilter(tmp, `k${i}`, s.kicker, sf, "fontsize=44:fontcolor=white:x=(w-tw)/2:y=330:shadowcolor=black@0.6:shadowx=2:shadowy=2") : null,
          s.title ? textFilter(tmp, `t${i}`, s.title, tf, "fontsize=104:fontcolor=white:x=(w-tw)/2:y=400:shadowcolor=black@0.6:shadowx=3:shadowy=3") : null,
        ].filter(Boolean).join(",");
        const frames = Math.round(s.seconds * FPS);
        await ffmpeg(["-loop", "1", "-i", s.file, "-t", String(s.seconds), "-vf", withMarks(`${fit},zoompan=z='1+0.0008*on':d=${frames}:s=${W}x${H}:fps=${FPS}${texts ? "," + texts : ""}`),
          "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", String(FPS), out], tmp);
      } else {
        const texts = [
          textFilter(tmp, `b${i}`, "MyPetMovie", tf, "fontsize=120:fontcolor=0x2A1B33:x=(w-tw)/2:y=760"),
          s.title ? textFilter(tmp, `t${i}`, s.title, tf, "fontsize=64:fontcolor=0xFBF3E4:x=(w-tw)/2:y=940") : null,
          s.subtitle ? textFilter(tmp, `u${i}`, s.subtitle, sf, "fontsize=40:fontcolor=0x2A1B33:x=(w-tw)/2:y=1040") : null,
        ].filter(Boolean).join(",");
        await ffmpeg(["-f", "lavfi", "-i", `color=c=${s.background ?? "0xF2793A"}:s=${W}x${H}:d=${s.seconds}:r=${FPS}`, "-vf", withMarks(texts || "null"),
          "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", out], tmp);
      }
      segs.push(out);
      t += s.seconds;
    }
    writeFileSync(path.join(tmp, "list.txt"), segs.map((s) => `file '${path.basename(s)}'`).join("\n"));
    await ffmpeg(["-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "video.mp4"], tmp);

    // Bruitages synthétisés (gratuits, sans droits) calés sur le montage.
    const sfxFile = path.join(tmp, "sfx.wav");
    await run(process.execPath, [path.join(ROOT, "marketing/facebook/audio.mjs"), sfxFile, String(t)], {
      env: { ...process.env, STEM: "sfx", SCENE: "cues", CUES: JSON.stringify(spec.sfx ?? []) },
    });
    mkdirSync(path.dirname(spec.out), { recursive: true });
    const music = spec.music?.file && existsSync(spec.music.file) ? spec.music : null;
    if (music) {
      await ffmpeg(["-i", "video.mp4", "-ss", String(music.start ?? 0), "-i", music.file, "-i", sfxFile, "-filter_complex",
        `[1:a]atrim=0:${t},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-2,afade=in:d=0.05,afade=out:st=${Math.max(0, t - 1.5)}:d=1.5[m];[2:a]volume=1.6[s];` +
        `[m][s]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5,aresample=48000,alimiter=limit=0.8:level=false[a]`,
        "-map", "0:v", "-map", "[a]", "-t", String(t), "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", spec.out], tmp);
    } else {
      await ffmpeg(["-i", "video.mp4", "-i", sfxFile, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-movflags", "+faststart", spec.out], tmp);
    }
    return { file: spec.out, duration: t };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
