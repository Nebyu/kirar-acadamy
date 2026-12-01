import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { songs, tunings } from '../public/catalog.mjs';

const signatures = Object.create(null);
const tuningIds = new Set(tunings.map(({ id }) => id));

assert.ok(songs.length, 'The mezmur catalog is empty.');
for (const song of songs) {
  assert.match(song.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(!Object.hasOwn(signatures, song.id), `Duplicate mezmur entry: ${song.id}`);
  assert.ok(song.source?.trim(), `${song.id}: a source reference is required.`);
  if (song.notation !== undefined) {
    assert.ok(song.notation.trim() && tuningIds.has(song.tuning), `${song.id}: a score needs notation and a known Qenet.`);
  }
  if (song.lyrics !== undefined) {
    assert.ok(song.lyrics.trim() && ['am', 'gez'].includes(song.lang), `${song.id}: transcribed lyrics need text and a language.`);
    assert.ok(['partial', 'complete'].includes(song.lyricStatus) && song.lyricSource?.trim(), `${song.id}: transcribed lyrics need a status and a source.`);
  } else {
    assert.ok(!song.lyricStatus && !song.lyricSource, `${song.id}: do not credit or classify a transcription with no lyrics.`);
  }
  const orderedFields = Object.keys(song).sort().map((key) => [key, song[key]]);
  signatures[song.id] = createHash('sha256').update(JSON.stringify(orderedFields)).digest('hex');
}

if (process.argv.includes('--print')) {
  console.log(JSON.stringify(signatures, null, 2));
} else {
  const reviewed = JSON.parse(readFileSync(new URL('./mezmur-catalog-lock.json', import.meta.url), 'utf8'));
  const allIds = new Set([...Object.keys(reviewed), ...Object.keys(signatures)]);
  const changed = [...allIds].filter((id) => reviewed[id] !== signatures[id]);
  assert.ok(!changed.length, `Mezmur entries differ from the reviewed catalog: ${changed.join(', ')}. Verify against the original sources before updating the lock.`);
  console.log(`Mezmur catalog check passed (${songs.length} entries).`);
}
