// Unit tests for the words-under-notation matcher (public/lyric-lines.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL(process.argv[2] || '.', 'file://' + process.cwd() + '/').pathname.replace(/\/$/, '');
globalThis.localStorage ??= { store: {}, getItem(k) { return this.store[k] ?? null; }, setItem(k, v) { this.store[k] = String(v); }, removeItem(k) { delete this.store[k]; } };
const L = await import(root + '/public/lyric-lines.mjs');
const lib = JSON.parse(readFileSync(root + '/public/data/mezmur-library.json', 'utf8'));
const song = (id) => lib.songs.find((entry) => entry.id === id);
const words = (map, slot) => map.assign[slot].map((item) => `${item.part[0]}${item.idx}`).join('+');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('PASS', name); };

t('syllables: one Ge’ez letter each, word repeats counted, line repeat not', () => {
  assert.equal(L.syllables('ሰላም ለኪ'), 5);
  assert.equal(L.syllables('ሙሽራዬ/3/ አበባዬ'), 16);
  assert.equal(L.syllables('ኦ ሚካኤል /2/ ሊቀ'), 11);
  assert.equal(L.syllables('እግዚአብሔር ይመስገን /2/'), 12);
});
t('plain song: one line of words per line of numbers (mz-13 is clean)', () => {
  const map = L.autoMap(song('mz-13'));
  assert.equal(map.status, 'clean');
  assert.deepEqual(map.slots.map((_, i) => words(map, i)), ['c0', 'c1', 'c2', 'c3', 'v0', 'v1', 'v2', 'v3']);
});
t('printed order kept: verse block first in mz-04', () => {
  const map = L.autoMap(song('mz-04'));
  assert.deepEqual(map.slots.map((_, i) => words(map, i)), ['v0', 'v1', 'v2', 'c0', 'c1']);
});
t('/2/ line over a first and second ending (yehenen-gubae)', () => {
  const map = L.autoMap(song('yehenen-gubae'));
  assert.equal(map.status, 'likely');
  assert.deepEqual(map.slots.map((_, i) => words(map, i)), ['v0', 'v1', 'v1']);
});
t('bracket ×2 carries new words the second time (mz-16)', () => {
  const map = L.autoMap(song('mz-16'));
  assert.equal(map.expand, true);
  assert.deepEqual(map.slots.map((slot, i) => `${slot.line}${slot.pass ? "'" : ''}=${words(map, i)}`), ['0=v0', '1=v1', "0'=v2", "1'=v3", '2=c0', '3=c1']);
});
t('bracket with the same words is kept once (mz-17)', () => {
  const map = L.autoMap(song('mz-17'));
  assert.equal(map.expand, false);
  assert.equal(map.status, 'likely');
});
t('repeat mark sung with new words (mz-32 chorus lines 1 and 2 on line 1)', () => {
  const map = L.autoMap(song('mz-32'));
  assert.equal(words(map, 0), 'c0+c1');
  assert.equal(map.status, 'likely');
});
t('chorus-only notation (mz-06): verses left out of the match', () => {
  const map = L.autoMap(song('mz-06'));
  assert.equal(map.chorusOnly, true);
  assert.deepEqual(map.slots.map((_, i) => words(map, i)), ['c0', 'c1']);
});
t('8-line verse block split into two 4-line verses (mz-31)', () => {
  const stanzas = L.stanzasOf(song('mz-31'));
  assert.equal(stanzas.base, 4);
  assert.equal(stanzas.verse.length, 5);
});
t('counts that do not fit are a guess (hager-alen, mz-18)', () => {
  assert.equal(L.autoMap(song('hager-alen')).status, 'guess');
  assert.equal(L.autoMap(song('mz-18')).status, 'guess');
});
t('library tally: 16 clean, 18 likely, 17 guess (7 have only opening notes); lyrics-only songs have no notation', () => {
  const tally = {};
  for (const entry of lib.songs) { const s = L.autoMap(entry).status; tally[s] = (tally[s] || 0) + 1; }
  assert.deepEqual(tally, { clean: 16, likely: 18, guess: 17 });
  assert.equal(lib.lyricsOnly.filter((entry) => entry.notation?.length).length, 0);
});
t('opening-notes-only songs are never presented as matched', () => {
  const partial = lib.songs.filter((entry) => entry.notationStatus === 'partial');
  assert.equal(partial.length, 7);
  for (const entry of partial) { const map = L.autoMap(entry); assert.equal(map.status, 'guess', entry.id); assert.match(map.reason, /opening notes/); }
});
t('every automatic match covers every printed line', () => {
  for (const entry of lib.songs) { const map = L.autoMap(entry); assert.ok(new Set(map.slots.map((slot) => slot.line)).size === entry.notation.length, entry.id); }
});
t('learner match saved per song, validated, and reset', () => {
  const entry = song('mz-18');
  const slots = L.notationSlots(entry, true);
  const assign = slots.map((slot) => slot.line < 3 ? [{ part: 'chorus', idx: slot.line }] : [{ part: 'verse', idx: 0 }]);
  L.saveMap(entry, true, assign);
  const map = L.lineMap(entry);
  assert.equal(map.status, 'yours');
  assert.equal(map.slots.length, 11);
  L.saveMap(entry, true, assign.slice(1)); // wrong length: ignored
  assert.equal(L.lineMap(entry).status, 'guess');
  L.saveMap(entry, true, assign);
  L.resetMap(entry);
  assert.equal(L.lineMap(entry).status, 'guess');
});
console.log(`${n}/${n} unit tests passed`);
