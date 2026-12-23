// Validates public/data/mezmur-library.json: unique ids, known qenet, tuning that
// matches the qenet, parseable notation, and a lock of reviewed content so any edit
// to verified lyrics/notation is deliberate. Run: node scripts/check-mezmur-catalog.mjs
// After a reviewed change: node scripts/check-mezmur-catalog.mjs --print > scripts/mezmur-catalog-lock.json
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { tunings } from '../public/catalog.mjs';
import { parseNotation, buildEvents } from '../public/melody.mjs';

const library = JSON.parse(readFileSync(new URL('../public/data/mezmur-library.json', import.meta.url), 'utf8'));
const tuningById = new Map(tunings.map((tuning) => [tuning.id, tuning]));
const signatures = Object.create(null);
const ids = new Set();
const sameOffsets = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

assert.equal(library.qenets.length, 10, 'The library must list all 10 qenet systems.');
for (const qenet of library.qenets) {
  const tuning = tuningById.get(qenet.id);
  assert.ok(tuning, `Unknown qenet in library: ${qenet.id}`);
  assert.ok(sameOffsets(tuning.offsets, qenet.offsets), `${qenet.id}: library offsets differ from catalog.mjs`);
}

const all = [...library.songs, ...library.recommended, ...library.lyricsOnly];
const categoryIds = new Set((library.categories || []).map((category) => category.id));
assert.ok(categoryIds.has('other'), 'The library must define categories, including "other".');
for (const entry of all) {
  assert.match(entry.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `Bad id: ${entry.id}`);
  assert.ok(!ids.has(entry.id), `Duplicate entry: ${entry.id}`);
  ids.add(entry.id);
  assert.ok(entry.title?.trim(), `${entry.id}: title required`);
  assert.ok(Array.isArray(entry.lyrics) && Array.isArray(entry.notation), `${entry.id}: lyrics and notation must be arrays`);
  assert.ok(categoryIds.has(entry.category), `${entry.id}: unknown category ${entry.category}`);
  for (const section of entry.lyrics) assert.ok(['chorus', 'verse', 'translation'].includes(section.part) && section.lines.every((line) => typeof line === 'string' && line.trim()), `${entry.id}: bad lyric section`);
  if (entry.qenet) {
    const tuning = tuningById.get(entry.qenet);
    assert.ok(tuning, `${entry.id}: unknown qenet ${entry.qenet}`);
    if (entry.tuning) assert.ok(sameOffsets(entry.tuning.offsets, tuning.offsets), `${entry.id}: tuning does not match its qenet`);
  }
  signatures[entry.id] = createHash('sha256').update(JSON.stringify([entry.title, entry.qenet || null, entry.tuning?.offsets || null, entry.lyrics, entry.notation])).digest('hex');
}

for (const song of library.songs) {
  assert.ok(song.qenet && song.notation.length, `${song.id}: library songs need a qenet and notation`);
  const events = buildEvents(parseNotation(song.notation));
  assert.ok(events.length >= 4, `${song.id}: notation produced only ${events.length} notes`);
  assert.ok(events.every((event) => event.string >= 1 && event.string <= 6), `${song.id}: string out of range`);
}
for (const version of library.versions || []) {
  assert.ok(!ids.has(version.id), `Duplicate entry: ${version.id}`);
  ids.add(version.id);
  const song = library.songs.find((entry) => entry.id === version.versionOf);
  assert.ok(song, `${version.id}: versionOf must name a library song`);
  const tuning = tuningById.get(version.qenet);
  assert.ok(tuning && sameOffsets(version.tuning.offsets, tuning.offsets), `${version.id}: tuning does not match its qenet`);
  const events = buildEvents(parseNotation(version.notation));
  assert.ok(events.length >= 4 && events.every((event) => event.string >= 1 && event.string <= 6), `${version.id}: bad notation`);
  signatures[version.id] = createHash('sha256').update(JSON.stringify([version.versionOf, version.qenet, version.tuning.offsets, version.notation])).digest('hex');
}
for (const entry of all) for (const alias of entry.aliases || []) assert.ok(!ids.has(alias), `${entry.id}: alias ${alias} is still an entry`);
for (const song of library.songs) if (song.notationStatus === 'partial') assert.ok(song.verification.issues.length, `${song.id}: partial notation needs a visible note`);
for (const entry of library.lyricsOnly) assert.ok(!entry.qenet && !entry.notation.length, `${entry.id}: lyrics-only entries must not claim a qenet or notation`);
for (const qenet of library.qenets) {
  const notated = library.songs.filter((song) => song.qenet === qenet.id).length;
  assert.equal(qenet.counts.notated, notated, `${qenet.id}: count says ${qenet.counts.notated}, library has ${notated}`);
}

if (process.argv.includes('--print')) {
  console.log(JSON.stringify(signatures, null, 2));
} else {
  const reviewed = JSON.parse(readFileSync(new URL('./mezmur-catalog-lock.json', import.meta.url), 'utf8'));
  const changed = [...new Set([...Object.keys(reviewed), ...Object.keys(signatures)])].filter((id) => reviewed[id] !== signatures[id]);
  assert.ok(!changed.length, `Mezmur entries differ from the reviewed library: ${changed.join(', ')}. Verify against the source pages before updating the lock.`);
  console.log(`Mezmur library check passed (${library.songs.length} notated songs, ${library.recommended.length} recommended titles, ${library.lyricsOnly.length} lyrics-only).`);
}
