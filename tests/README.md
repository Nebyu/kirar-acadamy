# Tests

- `node scripts/check-mezmur-catalog.mjs` validates the library.
- `node tests/melody-unit.mjs .` runs the notation parser tests (from the project root).
- `node tests/tuner-unit.mjs` runs the microphone tuner's pitch-detection tests.
- Browser tests need Playwright with Chromium and the app served at http://localhost:8765:
  `python3 -m http.server 8765 --directory public` then `node tests/e2e.cjs`, `node tests/audio.cjs`, `node tests/practice.cjs`
  and `node tests/standalone.cjs <absolute path to Krar-Mezmur-Library.html>`.
- `node tests/make-tone.mjs <out.wav> <hz> [cents]` writes a steady test tone, e.g. `node tests/make-tone.mjs /tmp/e.wav 329.63 -20` for the lessons test.
- `node tests/tuner-readout.cjs [shots]` checks the tuner dial states (green lock, gold near, wrong-note advice) through the fake microphone; it makes its own tones.
- `node tests/home.cjs` checks the home page: Kirar Academy hero, continue shortcut, today's mezmur, the qenet strip, About the krar and the practice cross (desktop and 390px phone).
- `node tests/study-links.cjs [shots]` checks the YouTube study links: Listen · ያዳምጡ only for high-confidence matches, new tab, no embed, confidence hidden, offline-safe (desktop and 390px phone).
- `node tests/lyrics-categories.cjs [shots]` checks the lyrics-only collection and categories: chips and counts, filters, search by title, lyrics and category, lyrics-only song pages, favorites and offline reading.
- `node tests/pauses.cjs [shots]` checks pauses between phrases: the pause length control, exact gaps at 160 BPM with speed, count-in and line loops, editing and saving pause marks, "wait for me" with Continue and Space, and the microphone continuing when the next note is heard (makes its own plucked G4 for the fake microphone; desktop and 390px phone).
- `node tests/lessons.cjs <tone.wav>` covers lessons, the qenet track, the tuner (Chromium's fake microphone plays the WAV; the test expects a steady E about 20 cents flat) and record-yourself.
- `node tests/evaluate-unit.mjs` runs the play-along evaluator's tests: synthesized krar-like plucks (decaying harmonics, buzz, strings ringing under the next note, clicks, noise) go through the same listener and scoring as the app; covers wrong notes, octave slips, flat strings, rushed groups, hesitations, slowing down, stops, restarts, sound delay, unreliable audio, wait mode and tempo advice.
- `node tests/playalong.cjs [shots]` checks the play-along check in the browser (desktop and 390px phone): the microphone is replaced by a stream from the app's own audio context, into which the test plays synthesized plucks; covers delay measurement, count-in, live marking, pass, feedback for wrong and late notes, unscored silent takes, history and "ready for the next tempo", wait mode, variation picker and scoring a mezmur line on the score itself.
- `node tests/lyric-lines-unit.mjs .` checks how lyric lines are matched to notation lines (repeat marks, brackets, chorus-only notation, guesses, saved matches) and the library tally.
- `node tests/sing-along.cjs [shots]` checks words under notation lines: stacked layout, verse picker, side-by-side toggle, guessed matches flagged, fixing a match, the highlight during playback and the verse moving on with Loop (desktop and 390px phone).
- `node tests/mezmur-list.cjs [shots]` checks the mezmur list update: new songs with words and notation, the opening-notes label and note, Version 1/2 switch, shared favorites, old links to merged entries, search without duplicates (desktop and 390px phone).
- `node tests/combined.cjs [shots]` uses pauses, the play-along check and words under lines together on one song (pause marks and Edit pauses in the stacked view, verse picker and layout switch, a mid-line pause graded as a rest, Wait for me, Loop moving verses), then smoke-checks the lyrics-only song page, home, tuner and a lesson (desktop and 390px phone).
