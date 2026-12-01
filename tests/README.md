# Tests

- `node scripts/check-mezmur-catalog.mjs` validates the library.
- `node tests/melody-unit.mjs .` runs the notation parser tests (from the project root).
- `node tests/tuner-unit.mjs` runs the microphone tuner's pitch-detection tests.
- Browser tests need Playwright with Chromium and the app served at http://localhost:8765:
  `python3 -m http.server 8765 --directory public` then `node tests/e2e.cjs`, `node tests/audio.cjs`, `node tests/practice.cjs`
  and `node tests/standalone.cjs <absolute path to Krar-Mezmur-Library.html>`.
- `node tests/lessons.cjs <tone.wav>` covers lessons, the qenet track, the tuner (Chromium's fake microphone plays the WAV; the test expects a steady E about 20 cents flat) and record-yourself.
