# Krar Academy — Ethiopian Orthodox Heritage Edition

Krar Academy is a mobile-first study space for the Ethiopian six-string krar and Ethiopian Orthodox mezmur. It provides a 30-minute daily routine, a 12-lesson curriculum, ten transposable qenet teaching charts, synthesized krar and piano reference tones, a mezmur library, and a practice journal.

## Run locally

Use Node.js 24 and Netlify CLI 27.17 or newer. From a checkout linked to the Netlify project:

```sh
npm ci
npm run dev
```

Open `http://localhost:8889`. Netlify Dev serves `public/` and runs the progress endpoint. Deployments provision Netlify Database and apply the checked-in migration automatically. A local session needs the project's database context to read and save progress. The instruments, curriculum, and notation are independent of the database.

## How the academy works

- The frontend uses HTML, CSS, ES modules, and the Web Audio API. The web app manifest and service worker support home-screen installation and offline access to the study interface after an online visit. Progress updates and third-party recording playback need an internet connection.
- Netlify Server handles `/api/progress`. Drizzle writes to Netlify Database. An opaque browser cookie identifies an anonymous journal; clearing site cookies or switching browsers starts a separate journal.
- Qenet chart names, interval patterns, song notation, and available lyric excerpts are adapted from the supplied Krar Academy V1.2 teaching notebook. The chart pitches use equal temperament as a listening reference; they do not prescribe regional tunings or physical string tension.
- The mezmur library credits textbook pages separately from recordings by the Ethiopian Orthodox Tewahedo Church and Mahtot Tube. Source recordings and notebook versions may differ. Numbers without a verified rhythmic transcription remain reading material, not automatically timed melody playback.

## Updating the mezmur catalog

`public/catalog.mjs` is the versioned source for the published and offline library. For a lyric transcription, record its language, mark it `partial` or `complete`, and give the exact edition, page(s), or other matching written source in `lyricSource`. Keep the original spelling, verse breaks and repeat marks. Do not use a recording credit in place of a lyric citation, or change a score or its Qenet without checking the source. Include the full catalog in each deployment; do not replace it with the latest import.

Netlify checks each entry against `scripts/mezmur-catalog-lock.json` before publishing. For intentional, source-reviewed changes, run `node scripts/check-mezmur-catalog.mjs --print` and update only the reviewed signatures in the lock file. Do not update the lock to bypass an unexpected mismatch. Run `node scripts/check-mezmur-catalog.mjs` and advance the service worker’s cache version when shipping catalog updates. The library is available offline after an online visit has cached the app; a fresh install needs an initial connection.
