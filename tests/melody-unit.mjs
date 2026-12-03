import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL(process.argv[2] || '.', 'file://' + process.cwd() + '/').pathname.replace(/\/$/, '');
const m = await import(root + '/public/melody.mjs');
const lib = JSON.parse(readFileSync(root + '/public/data/mezmur-library.json', 'utf8'));
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('PASS', name); };
t('repeat mark /2/ doubles the preceding phrase', () => { const e = m.buildEvents(m.parseNotation(['12 3_/2/'])); assert.deepEqual(e.map((x) => x.string), [1, 2, 3, 1, 2, 3]); });
t('underlined group holds its last note for 2 pulses', () => { const e = m.buildEvents(m.parseNotation(['451_'])); assert.deepEqual(e.map((x) => x.beats), [1, 1, 2]); });
t('×2 bracket plays joined lines twice', () => { const e = m.buildEvents(m.parseNotation(['12 [bracket ×2]', '34 [bracket ×2]', '5'])); assert.deepEqual(e.map((x) => x.string), [1, 2, 3, 4, 1, 2, 3, 4, 5]); });
t('Amharic syllables are display-only', () => { const e = m.buildEvents(m.parseNotation(['12 መሸ 3'])); assert.equal(e.length, 3); });
t('pitches follow the qenet (Bati Lydian string 3 = F#)', () => { const e = m.assignPitches(m.buildEvents(m.parseNotation(['123'])), { offsets: [0, 4, 6, 7, 11, 12], rootPitchClass: 0 }); assert.deepEqual(e.map((x) => x.midi), [60, 64, 66]); });
t('string 1/6 octave choice follows the nearest note', () => { const e = m.assignPitches(m.buildEvents(m.parseNotation(['451'])), { offsets: [0, 2, 4, 7, 9, 12], rootPitchClass: 0 }); assert.equal(e[2].midi, 72); });
t('default rhythm keeps the half-pulse breath at each line end', () => { const e = m.buildEvents(m.parseNotation(['12 3', '45'])); assert.deepEqual(e.map((x) => x.rest || 0), [0, 0, 0.5, 0, 0.5]); });
t('pause map puts rests and waits after the named group, on every repeat pass', () => {
  const e = m.buildEvents(m.parseNotation(['12 3_/2/ 4']), { pauses: new Map([['0-1', 2], ['0-3', 'wait']]) });
  assert.deepEqual(e.map((x) => x.rest || (x.wait ? 'w' : 0)), [0, 0, 2, 0, 0, 2, 'w']);
});
const pauses = await import(root + '/public/pauses.mjs');
t('default pauses sit at line ends and before repeat marks', () => { assert.deepEqual([...pauses.defaultPauseKeys(m.parseNotation(['12 3_/2/ 45 6', '1 መሸ 2']))], ['0-1', '0-4', '1-2']); });
t('shared pause plan: positions, beats and source; empty when pauses are off', () => {
  assert.deepEqual(pauses.pausePlan({ id: 'x', notation: ['12 34', '5'] }, 1), { song: 'x', length: 1, points: [{ line: 0, token: 1, beats: 1, source: 'book' }, { line: 1, token: 0, beats: 1, source: 'book' }] });
  assert.deepEqual(pauses.pausePlan({ id: 'x', notation: ['12 34'] }, 0).points, []);
});
let total = 0;
for (const s of lib.songs) { const e = m.assignPitches(m.buildEvents(m.parseNotation(s.notation)), s.tuning); total += e.length; assert.ok(e.every((x) => x.midi >= 55 && x.midi <= 84), s.id); }
console.log(`PASS all ${lib.songs.length} songs parse and stay in range (${total} notes)`); n++;
console.log(`${n}/${n} unit tests passed`);
