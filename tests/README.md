# Tests

- `node scripts/check-mezmur-catalog.mjs` validates the library.
- `node tests/melody-unit.mjs .` runs the notation parser tests (from the project root).
- Browser tests need Playwright with Chromium and the app served at http://localhost:8765:
  `python3 -m http.server 8765 --directory public` then `node tests/e2e.cjs`, `node tests/audio.cjs`, `node tests/practice.cjs`
  and `node tests/standalone.cjs <absolute path to Krar-Mezmur-Library.html>`.
