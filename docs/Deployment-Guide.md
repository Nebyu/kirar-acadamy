# Krar Academy V3.0 — Deployment Guide

Nothing has been deployed. This guide explains how to publish the app yourself when you are ready.

## What gets published

- The whole app is the `public/` folder of `Krar-Academy-V3.0.zip`.
- It is plain static files: HTML, CSS, JavaScript modules, JSON, fonts and images.
- It needs no build step, no database, no paid service and no API key.
- Sound is made in the browser with Web Audio.
- Progress is saved in each visitor's browser.
- After the first visit, the app works offline.

**Requirements**

- The app must be served from the **root of a domain** (for example `krar.pages.dev` or `krar.example.com`), not from a sub-folder.
- HTTPS is required for install-to-home-screen and offline use. All three hosts below provide it free.

**Settings for any host**

| Setting | Value |
|---|---|
| Publish / output directory | `public` |
| Build command | *(none)*, or `node scripts/check-mezmur-catalog.mjs` to validate the library first |
| Node version (only if a build command is used) | 20 or newer |

## Option A — Cloudflare Pages (recommended, free)

The free plan includes unlimited bandwidth and requests for static sites. `public/_headers` is already included for security and cache headers.

**A1. Direct upload (simplest)**

1. Sign in at dash.cloudflare.com and open **Workers & Pages**.
2. Choose **Create**, then **Pages**, then **Upload assets**.
3. Name the project (for example `krar-academy`).
4. Upload the **contents of the `public` folder** (not the folder above it).
5. Deploy. The site appears at `https://<name>.pages.dev`.
6. To update later, upload a new `public` folder to the same project.

**A2. From GitHub (deploys on every push)**

1. Push the V3 source to `github.com/Nebyu/kirar-acadamy`. I can do this when you approve it.
2. In **Workers & Pages**, choose **Create**, then **Pages**, then **Connect to Git**, and pick the repository.
3. Set the framework preset to **None**, the build command to empty (or the check command above), and the build output directory to `public`.
4. Optional: add the environment variable `SKIP_DEPENDENCY_INSTALL` = `1`. The `package.json` lists the Netlify-only packages, and Cloudflare does not need them.
5. Save and deploy.

**Custom domain:** in the Pages project, open **Custom domains** and add your domain.

**On Cloudflare:** the optional `/api/progress` server is not used. Everything works from the browser's storage, so progress starts fresh on the new domain.

## Option B — Netlify (current host, free tier)

The existing `netlify.toml` still works:

- It publishes `public`.
- Its build command runs `node scripts/check-mezmur-catalog.mjs`, which now validates the new JSON library.
- The `/api/progress` function and Netlify Database still run.
- Learners who already have progress on the Netlify site keep it, because the app merges the server journal into local storage on first load.

**Steps**

1. Push the V3 source to the repository already linked to the Netlify site (or drag the `public` folder onto **Deploys** in the Netlify dashboard for a static-only deploy).
2. Netlify builds and publishes it.
3. Open the site once online, then check offline mode by turning on airplane mode and reopening it from the home screen.

**Cost:** the Netlify free plan covers a site of this size. Netlify Database usage counts toward the plan's limits. If you do not need the server journal, you can deploy only `public/` and remove the function.

## Option C — GitHub Pages (free for public repositories)

The app uses root paths (`/app.css`, `/data/...`), so it must be served at the root of a domain.

- `https://nebyu.github.io/kirar-acadamy/` would break, because the app lives in a sub-folder there.
- Use it only with a **custom domain** set in the repository's Pages settings, or from a `<user>.github.io` repository.
- GitHub Pages for a private repository needs a paid GitHub plan.

**Steps**

1. In the repository, open **Settings**, then **Pages**.
2. Set the source to **GitHub Actions** and use the "Static HTML" workflow with `path: public`.
3. Add your custom domain under **Custom domain**.

## After any deploy: quick checks (about 5 minutes on your phone)

1. Open the site, tap **Test sound** and confirm you hear a tone.
2. Check iPhone audio:
   - Put the ring/silent switch on silent.
   - Open **Mezmur**, choose a song and press **Play**. You should hear it, and the numbers should light up in time.
   - Lock and unlock the phone, then press Play again.
3. In Safari, tap **Share**, then **Add to Home Screen**. Open the installed app and repeat step 2.
4. Turn on airplane mode, reopen the installed app and open a mezmur. It should load offline.
5. Change a song's tempo, leave, and come back. The tempo should be remembered.

## Updating the library later

1. Edit `public/data/mezmur-library.json`, checking against the printed page.
2. Run `node scripts/check-mezmur-catalog.mjs`. After a reviewed change, refresh the lock with `node scripts/check-mezmur-catalog.mjs --print > scripts/mezmur-catalog-lock.json`.
3. Increase the number in `cacheName` in `public/sw.js` (for example `krar-academy-v5` to `krar-academy-v6`), so installed phones pick up the change.
4. Redeploy using any option above.

## Standalone library file

`Krar-Mezmur-Library.html` is a single self-contained file, with the font, library and player built in.

- It can be opened from a phone's Files app or a computer, emailed, or put on any web host.
- It needs no internet connection.
