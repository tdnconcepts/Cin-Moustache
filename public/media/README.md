# Catalogue media

Everything in this folder is a **placeholder** drawn locally by `scripts/generate-placeholders.mjs`
(SVG → sharp → ffmpeg). No external or paid service is involved.

```
public/media/
  home/before.webp                      "before" photo of the homepage comparison slider
  templates/<slug>/poster.webp          9:16 poster (720×1280)
  templates/<slug>/preview.mp4          5 s silent loop for the catalogue (432×768, ~100 KB)
  templates/<slug>/film.mp4             20 s clip used as the mock "finished film" (720×1280)
```

## Replacing placeholders with real films

Either overwrite the files in place (same names), or upload new media from `/admin → Aventures`
(stored in `data/media/`, served from `/api/media/...`) and the template will point at them.

When every example is real, set `NEXT_PUBLIC_PLACEHOLDER_MEDIA=false` to hide the
"Visuel provisoire" labels, and remove the placeholder notes in `messages/fr.json`
(`home.proof.note`, `home.examples.note`).

Regenerate placeholders: `npm run media` (all), `npm run media -- roi-des-pistes` (one),
`npm run media -- --posters` (posters only, no ffmpeg needed).
