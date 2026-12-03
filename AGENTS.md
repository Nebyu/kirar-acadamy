# Krar Academy project guide

## Architecture

- `public/` is the static publish directory. `index.html` defines the app shell and sharing metadata. `app.mjs` renders hash-routed views and handles accessible interactions; `app.css` defines the responsive layout and shared visual tokens.
- `public/catalog.mjs` holds the shared curriculum, daily steps and the ten tuning charts. The server imports the daily step and lesson identifiers from this module to validate progress writes.
- `public/data/mezmur-library.json` is the mezmur library (lyrics, notation, qenet, verification status, internal source pages). `public/mezmur.mjs` renders the library and song pages; `public/melody.mjs` parses notation and schedules melody playback; `public/pauses.mjs` holds pauses between phrases (defaults at printed line ends and before repeat marks, the learner's per-song edits, the pause length or "wait for me", and `pausePlan(entry)`, the shared list of pause positions other features such as play-along grading should read as rests); `public/store.mjs` holds local-first storage.
- `public/lyric-lines.mjs` works out which printed lyric line is sung to which notation line (line by line only; the book prints them as separate blocks) and rates each match clean, likely or guess; `public/sing-along.mjs` shows the words under each notation line. Guessed matches must stay visibly marked; learners' own matches are saved per song in local storage.
- `public/sound.mjs` synthesizes tones with Web Audio. `unlockAudio()` must run synchronously inside a user gesture (iOS). Melody playback must stay labelled as a simplified practice rhythm unless real durations are established from a source.
- `netlify/server/index.ts` is the Netlify Server entry and only handles the progress API. `db/schema.ts` and `db/index.ts` define the Drizzle schema and managed database connection. The progress API is optional: the browser's local storage is the primary store, and the app must keep working on static hosts with no API.
- `public/manifest.webmanifest` and `public/sw.js` handle home-screen install and offline app-shell access. Do not cache progress responses or external recordings. Update the shell inventory when adding core static assets.

## Conventions

- Keep the mobile layout touch-friendly, preserve keyboard actions, label Amharic and Ge’ez text, and escape user-entered journal reflections before markup insertion.
- Keep source page references internal (in the JSON `internal` field), not in the UI. Keep uncertainty visible: unreadable words show as […] and pending entries stay in their own collection. Do not infer song timings or claim that a published performance matches a numbered score unless the match is independently established.
- Generate schema migrations with `npm run db:generate -- --name <descriptive_name>` and commit migration files in `netlify/database/migrations/`. Netlify applies them at deploy time.
- Any static server works for local work (`npx serve public`). `npm run dev` runs Netlify Dev with the optional progress API (Node.js 24).
- Run `node scripts/check-mezmur-catalog.mjs` before shipping library changes, and bump `cacheName` in `public/sw.js`.
