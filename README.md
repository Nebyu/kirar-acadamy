# Krar Academy V3.0 — Ethiopian Orthodox Heritage Edition

ተማር • ተለማመድ • ዘምር · Learn • Practice • Sing · ሁሉ ለእግዚአብሔር ክብር

Krar Academy is a mobile-first study space for the Ethiopian six-string krar and Ethiopian Orthodox mezmur: a 30-minute daily routine, a 12-lesson curriculum, ten qenet tuning charts with a qenet recap, synthesized krar and piano tones, a mezmur library with melody playback, and a practice journal.

## Run locally

The app is a static site in `public/`. Any static server works:

```sh
npx serve public          # or: python3 -m http.server 8080 --directory public
```

Open the printed address. No build step, database or API key is needed. To run the optional Netlify progress API as well, use Node.js 24 and `npm ci && npm run dev` (Netlify Dev on port 8889).

## How it works

- **Frontend:** HTML, CSS and ES modules, hash routing (`#mezmur/<id>`), Web Audio synthesis. The manifest and service worker give home-screen install and full offline use after one online visit.
- **Mezmur library:** `public/data/mezmur-library.json` (a copy of `Krar-Mezmur-Master-Library.json`). 51 notated mezmurs across the 10 qenet (7 with only the opening notes so far), 55 recommended titles and 921 lyrics-only entries. A second notation of a song already listed lives in `versions` (`versionOf` names the song) and shows as Version 2 on its page. Source pages and photo references live in each entry's `internal` field and are never shown in the UI.
- **Melody playback:** `public/melody.mjs` parses the numbered notation, expands `/2/` repeat marks and ×2 brackets, maps string numbers to pitches from the song's own qenet, and schedules notes ahead on the audio clock with a synchronised highlight. The book prints no note lengths, so playback uses a clearly labelled *simplified practice rhythm* (one pulse per number, underlined endings held for two pulses, a short breath at each line end).
- **Progress:** stored in the browser (`localStorage`, keys `krar-academy:v3:*`). When the optional `/api/progress` endpoint exists (Netlify deployment), server entries are merged in and new entries are mirrored to it. Without it the app works the same.
- **Audio on iPhone:** audio is unlocked synchronously inside the first tap, the session is set to playback where supported (so the silent switch does not mute it), and audio is suspended when the app goes to the background and resumed on the next tap.

## Updating the mezmur library

Edit `public/data/mezmur-library.json` only after checking the printed page. Keep spelling, verse breaks, underlines (`_`) and repeat marks (`/2/`) exactly as printed, and mark unreadable characters with `[gutter]` or `[?]`. Then:

```sh
node scripts/check-mezmur-catalog.mjs            # validates ids, qenet, tunings, notation
node scripts/check-mezmur-catalog.mjs --print > scripts/mezmur-catalog-lock.json   # only for reviewed changes
```

Bump `cacheName` in `public/sw.js` whenever you ship library or app changes so installed copies refresh.

## Deploy

See `Deployment-Guide.md` (Cloudflare Pages, Netlify, GitHub Pages). Publish directory: `public`.
