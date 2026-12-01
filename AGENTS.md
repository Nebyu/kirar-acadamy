# Krar Academy project guide

## Architecture

- `public/` is the static publish directory. `index.html` defines the app shell and sharing metadata. `app.mjs` renders hash-routed views and handles accessible interactions; `app.css` defines the responsive layout and shared visual tokens.
- `public/catalog.mjs` holds the shared curriculum, daily steps, tuning charts, and source-labeled mezmur entries. The server imports the daily step and lesson identifiers from this module to validate progress writes.
- `public/sound.mjs` synthesizes pitch references with Web Audio on user interaction. It must not be used to present unverified numbered hymn scores as their authentic melodies.
- `netlify/server/index.ts` is the Netlify Server entry and only handles the progress API. `db/schema.ts` and `db/index.ts` define the Drizzle schema and managed database connection. Browser-side state is a working view of server data, not durable progress storage.
- `public/manifest.webmanifest` and `public/sw.js` handle home-screen install and offline app-shell access. Do not cache progress responses or external recordings. Update the shell inventory when adding core static assets.

## Conventions

- Keep the mobile layout touch-friendly, preserve keyboard actions, label Amharic and Ge’ez text, and escape user-entered journal reflections before markup insertion.
- Keep source credits and uncertainty visible. Do not infer song timings or claim that a published performance matches a numbered score unless the match is independently established.
- Generate schema migrations with `npm run db:generate -- --name <descriptive_name>` and commit migration files in `netlify/database/migrations/`. Netlify applies them at deploy time.
- Use `npm run dev` for local work. Node.js 24 is required by Netlify Server.
