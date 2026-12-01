// Microphone tuner for a real krar. It listens through its own AudioContext so the
// app's playback engine (sound.mjs) is left exactly as it is, and it records or
// uploads nothing: samples are analysed in memory and discarded.

const MIN_HZ = 70;
const MAX_HZ = 1200;

// Pitch of a mono buffer with a normalised square-difference function (a light YIN).
// Returns { hz, clarity } or null when the signal is too quiet or unclear.
export function detectPitch(buffer, sampleRate) {
  let energy = 0;
  for (let index = 0; index < buffer.length; index += 1) energy += buffer[index] * buffer[index];
  if (Math.sqrt(energy / buffer.length) < 0.01) return null;
  const minLag = Math.floor(sampleRate / MAX_HZ);
  const maxLag = Math.min(Math.floor(sampleRate / MIN_HZ), Math.floor(buffer.length / 2));
  const size = buffer.length - maxLag;
  const diff = new Float32Array(maxLag + 2);
  for (let lag = 1; lag <= maxLag + 1; lag += 1) {
    let sum = 0;
    for (let index = 0; index < size - 1; index += 1) { const delta = buffer[index] - buffer[index + lag]; sum += delta * delta; }
    diff[lag] = sum;
  }
  // cumulative mean normalised difference (YIN step 3)
  const norm = new Float32Array(maxLag + 2).fill(1);
  let running = 0;
  for (let lag = 1; lag <= maxLag + 1; lag += 1) {
    running += diff[lag];
    norm[lag] = running ? diff[lag] * lag / running : 1;
  }
  let best = -1;
  for (let lag = minLag + 1; lag < maxLag; lag += 1) {
    if (norm[lag] < 0.15 && norm[lag] <= norm[lag - 1] && norm[lag] <= norm[lag + 1]) { best = lag; break; }
  }
  if (best < 0) {
    let lowest = 1;
    for (let lag = minLag + 1; lag < maxLag; lag += 1) if (norm[lag] < lowest) { lowest = norm[lag]; best = lag; }
    if (lowest > 0.35) return null;
  }
  // parabolic interpolation around the dip
  const a = diff[best - 1]; const b = diff[best]; const c = diff[best + 1];
  const shift = a + c - 2 * b ? (a - c) / (2 * (a + c - 2 * b)) : 0;
  return { hz: sampleRate / (best + shift), clarity: 1 - norm[best] };
}

export const midiFromHz = (hz) => 69 + 12 * Math.log2(hz / 440);

// Nearest target among string pitches, ignoring the octave (a krar may be strung
// an octave away from the app's reference). Returns the string and the cents offset.
export function nearestString(hz, stringMidis, only = -1) {
  const played = midiFromHz(hz);
  let result = null;
  stringMidis.forEach((midi, index) => {
    if (only >= 0 && index !== only) return;
    let cents = ((played - midi) * 100) % 1200;
    if (cents > 600) cents -= 1200;
    if (cents < -600) cents += 1200;
    if (!result || Math.abs(cents) < Math.abs(result.cents)) result = { string: index, cents };
  });
  return result;
}

let context;
let stream;
let analyser;
let timer;
let previousSession;
const recent = [];

export const tunerActive = () => Boolean(stream);

// Call from a tap. Creates and resumes the tuner's own context inside the gesture.
export async function startTuner(onReading) {
  stopTuner();
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context || !navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the microphone.');
  context = new Context();
  const resumed = context.resume();
  try {
    if (navigator.audioSession) { previousSession = navigator.audioSession.type; navigator.audioSession.type = 'play-and-record'; }
  } catch {}
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    await resumed;
  } catch (error) {
    stopTuner();
    throw error;
  }
  const source = context.createMediaStreamSource(stream);
  analyser = context.createAnalyser();
  analyser.fftSize = 4096;
  source.connect(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  recent.length = 0;
  // ~20 readings a second. A short median (3) removes single-frame glitches without
  // the lag of a long window, and a jump of more than 60 cents (a new pluck or a
  // different string) clears it so the readout follows the new note at once.
  timer = setInterval(() => {
    if (!analyser) return;
    analyser.getFloatTimeDomainData(buffer);
    const level = inputLevel(buffer);
    const reading = detectPitch(buffer, context.sampleRate);
    if (!reading || reading.clarity < 0.6) { recent.length = 0; onReading(null, level); return; }
    const last = recent[recent.length - 1];
    if (last && Math.abs(1200 * Math.log2(reading.hz / last)) > 60) recent.length = 0;
    recent.push(reading.hz);
    if (recent.length > 3) recent.shift();
    const sorted = [...recent].sort((first, second) => first - second);
    onReading({ hz: sorted[Math.floor(sorted.length / 2)], clarity: reading.clarity, steady: recent.length === 3 }, level);
  }, 50);
}

// Loudness of a buffer on a 0–1 scale (-60 dBFS to -10 dBFS), for the input meter.
export function inputLevel(buffer) {
  let energy = 0;
  for (let index = 0; index < buffer.length; index += 1) energy += buffer[index] * buffer[index];
  const rms = Math.sqrt(energy / buffer.length);
  return rms > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(rms) + 60) / 50)) : 0;
}

export function stopTuner() {
  clearInterval(timer);
  timer = undefined;
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  analyser = undefined;
  context?.close().catch(() => {});
  context = undefined;
  try { if (navigator.audioSession && previousSession) navigator.audioSession.type = previousSession; } catch {}
  previousSession = undefined;
}

// How far a reading is from its target: 'good' within ±5 cents (the lock-in band),
// 'near' within ±15, 'off' within ±50 and 'far' beyond the dial.
export function centsZone(cents) {
  const size = Math.abs(cents);
  return size <= 5 ? 'good' : size <= 15 ? 'near' : size <= 50 ? 'off' : 'far';
}
