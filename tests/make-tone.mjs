// Writes a steady plucked-string-like test tone as a 16-bit mono WAV, for Chromium's
// fake microphone. Usage: node tests/make-tone.mjs <out.wav> <hz> [cents offset] [seconds]
import { writeFileSync } from 'node:fs';
const [out, hzArg, centsArg = '0', secondsArg = '6'] = process.argv.slice(2);
if (!out || !hzArg) { console.error('Usage: node tests/make-tone.mjs <out.wav> <hz> [cents] [seconds]'); process.exit(1); }
const rate = 48000;
const hz = Number(hzArg) * 2 ** (Number(centsArg) / 1200);
const count = Math.round(rate * Number(secondsArg));
const data = Buffer.alloc(44 + count * 2);
data.write('RIFF', 0); data.writeUInt32LE(36 + count * 2, 4); data.write('WAVE', 8);
data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
data.write('data', 36); data.writeUInt32LE(count * 2, 40);
let seed = 11;
for (let index = 0; index < count; index += 1) {
  const t = index / rate;
  seed = (seed * 16807) % 2147483647;
  const sample = 0.25 * [1, 0.6, 0.35, 0.2].reduce((sum, weight, h) => sum + weight * Math.sin(2 * Math.PI * hz * (h + 1) * t), 0) + 0.008 * (seed / 2147483647 - 0.5);
  data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), 44 + index * 2);
}
writeFileSync(out, data);
console.log(`${out}: ${hz.toFixed(2)} Hz, ${secondsArg} s`);
