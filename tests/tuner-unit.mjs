// Unit tests for the microphone tuner's pitch detection: node tests/tuner-unit.mjs
import { centsZone, detectPitch, inputLevel, nearestString, midiFromHz } from '../public/tuner.mjs';
const rate = 48000;
let passed = 0; let total = 0;
const ok = (name, pass, detail = '') => { total += 1; if (pass) passed += 1; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
// plucked-string-like tone: fundamental plus decaying harmonics and a little noise
const tone = (hz, { harmonics = [1, 0.6, 0.35, 0.2], noise = 0.02, amp = 0.3 } = {}) => {
  const buffer = new Float32Array(4096);
  let seed = 7;
  for (let index = 0; index < buffer.length; index += 1) {
    const t = index / rate;
    seed = (seed * 16807) % 2147483647;
    buffer[index] = amp * harmonics.reduce((sum, weight, h) => sum + weight * Math.sin(2 * Math.PI * hz * (h + 1) * t), 0) + noise * (seed / 2147483647 - 0.5);
  }
  return buffer;
};
const cents = (a, b) => 1200 * Math.log2(a / b);
for (const hz of [98, 130.81, 196, 261.63, 329.63, 440, 523.25, 783.99, 1046.5]) {
  const found = detectPitch(tone(hz), rate);
  ok(`detects ${hz} Hz`, found && Math.abs(cents(found.hz, hz)) < 3, found ? `${found.hz.toFixed(2)} Hz, ${cents(found.hz, hz).toFixed(2)} cents` : 'none');
}
const strong2nd = detectPitch(tone(220, { harmonics: [0.5, 1, 0.5, 0.3] }), rate);
ok('fundamental kept when 2nd harmonic is louder', strong2nd && Math.abs(cents(strong2nd.hz, 220)) < 3, strong2nd?.hz.toFixed(2));
ok('silence gives no reading', detectPitch(new Float32Array(4096), rate) === null);
const noise = new Float32Array(4096).map(() => Math.random() - 0.5);
ok('noise gives no confident reading', (() => { const r = detectPitch(noise, rate); return !r || r.clarity < 0.7; })());
// Tizita Major in C, octave 4: C D E G A C
const strings = [0, 2, 4, 7, 9, 12].map((offset) => 60 + offset);
const sharpE = 329.63 * 2 ** (12 / 1200);
const near = nearestString(sharpE, strings);
ok('E 12 cents sharp maps to string 3', near.string === 2 && Math.abs(near.cents - 12) < 0.5, JSON.stringify(near));
const lowOctave = nearestString(130.81, strings); // C3 on a krar strung an octave lower
ok('an octave lower still matches string 1 or 6', [0, 5].includes(lowOctave.string) && Math.abs(lowOctave.cents) < 0.5, JSON.stringify(lowOctave));
const forced = nearestString(392, strings, 4); // G played while tuning string 5 (A)
ok('chosen string reports offset to that string', forced.string === 4 && Math.round(forced.cents) === -200, JSON.stringify(forced));
ok('midi of A4 is 69', Math.abs(midiFromHz(440) - 69) < 1e-9);
ok('±5 cents is the green lock-in band', centsZone(5) === 'good' && centsZone(-4.6) === 'good' && centsZone(6) === 'near');
ok('±15 cents is near, ±50 is off, beyond is far', centsZone(-15) === 'near' && centsZone(30) === 'off' && centsZone(-51) === 'far');
ok('input level: silence 0, a full-scale tone near 1', inputLevel(new Float32Array(4096)) === 0 && inputLevel(tone(220, { amp: 0.9, noise: 0 })) > 0.9);
console.log(`${passed}/${total} tuner tests passed`);
process.exitCode = passed === total ? 0 : 1;
