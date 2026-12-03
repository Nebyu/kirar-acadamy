// Play-along evaluation: listens to a krar through the microphone and grades an attempt
// against the notes the app expects (a lesson pattern or a mezmur's numbered notation).
//
// Pure signal processing and rules, no trained model and no network. Everything here
// runs in the browser (and in Node for the tests):
//   * NoteListener turns microphone samples into heard notes: an onset (a pluck) found
//     from a jump in loudness, or a steady change of pitch class, plus the pitch measured
//     just after the attack with the tuner's own detector.
//   * scoreAttempt lines the heard notes up with the expected ones and scores
//     accuracy (right note, cents off), timing (early or late against an even pulse)
//     and fluency (hesitations, stops, restarts, holding the tempo), with specific
//     feedback such as "group 3 rushed" or "string 4 sounds 25 cents flat".
//   * scoreWait grades the untimed "wait for me" mode.
//   * advice turns a lesson's attempt history into a next step. Speed is never
//     rewarded on its own: the tempo goes up only after passing at the current one.
//
// Pitch is compared by pitch class, so a note heard an octave off (common with the
// krar's buzzing strings, and strings 1 and 6 share a note) still counts as right.


export const PASS = { accuracy: 0.9, timing: 0.75, fluency: 0.75 };
export const PASSES_NEEDED = 3; // passes among the last ATTEMPT_WINDOW attempts at a tempo
export const ATTEMPT_WINDOW = 5;
export const TEMPO_STEP = 5;

const log2 = Math.log2;
const centsBetween = (hz, midi) => 1200 * log2(hz / (440 * 2 ** ((midi - 69) / 12)));
// Distance in cents ignoring the octave, folded to −600…+600.
export function classCents(hz, midi) {
  let cents = centsBetween(hz, midi) % 1200;
  if (cents > 600) cents -= 1200;
  if (cents < -600) cents += 1200;
  return cents;
}
const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const clamp01 = (value) => Math.max(0, Math.min(1, value));
const rms = (buffer, from, to) => {
  let energy = 0;
  for (let index = from; index < to; index += 1) energy += buffer[index] * buffer[index];
  return Math.sqrt(energy / Math.max(1, to - from));
};

// ---------------------------------------------------------------------------
// Expected notes
// ---------------------------------------------------------------------------

// A lesson pattern such as "123- 321-": each character is one step (a beat divided by
// `subdivision`); a dash holds the previous note. `stringMidis` are the six strings.
export function expectedFromPattern(pattern, { bpm, subdivision = 1, stringMidis }) {
  const step = 60 / bpm / subdivision;
  const notes = [];
  let position = 0;
  pattern.trim().split(/\s+/).forEach((group, groupIndex) => {
    for (const char of group) {
      if (/[1-6]/.test(char)) notes.push({ time: position * step, string: Number(char), midi: stringMidis[Number(char) - 1], group: groupIndex, where: `group ${groupIndex + 1} (${group})` });
      else if (char !== '-') continue;
      position += 1;
    }
  });
  notes.forEach((note, index) => { note.index = index; note.next = (notes[index + 1]?.time ?? note.time + step) - note.time; });
  return { notes, beat: 60 / bpm, length: position * step, groups: pattern.trim().split(/\s+/) };
}

// Melody-player events (melody.mjs: beats per note, a half-pulse breath after a line).
export function expectedFromEvents(events, { bpm }) {
  const pulse = 60 / bpm;
  const notes = [];
  let time = 0;
  let afterWait = false;
  for (const event of events) {
    notes.push({ time, string: event.playedString || event.string, midi: event.midi, group: event.line, where: `line ${event.line + 1}`, afterWait });
    // A rest after a group (event.rest, or the older event.breath). An open-ended pause
    // (event.wait) is given two beats and the gap across it is not judged.
    afterWait = Boolean(event.wait);
    time += (event.beats + (event.wait ? 2 : event.rest ?? event.breath ?? 0)) * pulse;
  }
  notes.forEach((note, index) => { note.index = index; note.next = (notes[index + 1]?.time ?? note.time + pulse) - note.time; });
  return { notes, beat: pulse, length: time, groups: [...new Set(notes.map((note) => note.where))] };
}

// ---------------------------------------------------------------------------
// Which note did a pluck add? Compare the spectrum just after the attack with the one
// just before it: the plucked string is the one whose harmonics gained energy. Strings
// still ringing from earlier notes (the krar sustains for a long time) are mostly
// cancelled out, which a plain pitch detector cannot do.
// ---------------------------------------------------------------------------
const FFT_SIZE = 8192;
const FLUX_FRAME = 256;
const fftTables = new Map();
// Magnitude spectrum of `samples` under a Hann window, zero-padded to `n` (a power of 2).
function fftMagnitude(samples, n = FFT_SIZE) {
  let tables = fftTables.get(n);
  if (!tables) {
    const bits = Math.log2(n);
    const reverse = new Uint32Array(n);
    for (let index = 0; index < n; index += 1) { let r = 0; for (let bit = 0; bit < bits; bit += 1) r |= ((index >> bit) & 1) << (bits - 1 - bit); reverse[index] = r; }
    const cos = new Float64Array(n / 2); const sin = new Float64Array(n / 2);
    for (let index = 0; index < n / 2; index += 1) { cos[index] = Math.cos(-2 * Math.PI * index / n); sin[index] = Math.sin(-2 * Math.PI * index / n); }
    tables = { reverse, cos, sin };
    fftTables.set(n, tables);
  }
  const { reverse, cos, sin } = tables;
  const re = new Float64Array(n); const im = new Float64Array(n);
  const length = Math.min(samples.length, n);
  for (let index = 0; index < length; index += 1) re[reverse[index]] = samples[index] * (0.5 - 0.5 * Math.cos(2 * Math.PI * index / (length - 1)));
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1; const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const a = start + k; const b = a + half; const w = k * step;
        const tr = re[b] * cos[w] - im[b] * sin[w]; const ti = re[b] * sin[w] + im[b] * cos[w];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  const out = new Float64Array(n / 2);
  for (let index = 0; index < n / 2; index += 1) out[index] = Math.hypot(re[index], im[index]);
  return out;
}

const HARMONICS = [1, 0.85, 0.7, 0.55, 0.45, 0.35];

// The spectral peak nearest a frequency: the strongest bin within ±60 cents (at least
// ±2 bins), its interpolated frequency, and whether that lands within ±50 cents.
function peakNear(spectrum, hz, rate) {
  const binHz = rate / FFT_SIZE;
  const low = Math.max(1, Math.min(Math.floor(hz * 2 ** (-60 / 1200) / binHz), Math.round(hz / binHz) - 2));
  const high = Math.min(spectrum.length - 2, Math.max(Math.ceil(hz * 2 ** (60 / 1200) / binHz), Math.round(hz / binHz) + 2));
  let best = low;
  for (let bin = low; bin <= high; bin += 1) if (spectrum[bin] > spectrum[best]) best = bin;
  const a = Math.log(spectrum[best - 1] + 1e-12); const b = Math.log(spectrum[best] + 1e-12); const c = Math.log(spectrum[best + 1] + 1e-12);
  const shift = a + c - 2 * b ? 0.5 * (a - c) / (a + c - 2 * b) : 0;
  const peakHz = (best + Math.max(-0.5, Math.min(0.5, shift))) * binHz;
  const isPeak = spectrum[best] >= spectrum[best - 1] && spectrum[best] >= spectrum[best + 1];
  return { bin: best, value: isPeak && Math.abs(1200 * Math.log2(peakHz / hz)) <= 50 ? spectrum[best] : 0, hz: peakHz };
}

export function analyseOnset(pre, post, rate, range = [40, 96]) {
  const after = fftMagnitude(post);
  const before = pre ? fftMagnitude(pre) : new Float64Array(after.length);
  let total = 0;
  for (let bin = 1; bin < after.length; bin += 1) total += Math.max(0, after[bin] - before[bin]);
  if (!total) return null;
  const nyquist = rate / 2;
  const candidates = [];
  for (let midi = range[0]; midi <= range[1]; midi += 1) {
    const f0 = 440 * 2 ** ((midi - 69) / 12);
    let gain = 0; let present = 0;
    HARMONICS.forEach((weight, index) => {
      const f = f0 * (index + 1);
      if (f > nyquist * 0.9) return;
      const peak = peakNear(after, f, rate);
      gain += weight * Math.max(0, peak.value - before[peak.bin]);
      present += weight * peak.value;
    });
    candidates.push({ midi, gain, present });
  }
  // Octave relatives share harmonics, so fold candidates by pitch class first (the
  // evaluation ignores octaves), then pick the octave with the strongest fundamental.
  const byClass = new Map();
  const presentByClass = new Map();
  for (const candidate of candidates) {
    byClass.set(candidate.midi % 12, (byClass.get(candidate.midi % 12) || 0) + candidate.gain);
    presentByClass.set(candidate.midi % 12, (presentByClass.get(candidate.midi % 12) || 0) + candidate.present);
  }
  const ranked = [...byClass].sort((a, b) => b[1] - a[1]);
  const [pitchClass, best] = ranked[0];
  const second = ranked[1]?.[1] || 0;
  if (!best) return null;
  const octaves = candidates.filter((candidate) => candidate.midi % 12 === pitchClass);
  let chosen = octaves[0];
  for (const candidate of octaves) {
    const f0 = 440 * 2 ** ((candidate.midi - 69) / 12);
    candidate.fundamental = Math.max(0, peakNear(after, f0, rate).value - before[peakNear(after, f0, rate).bin]);
    if (candidate.fundamental > (chosen.fundamental || 0) * 1.0 && candidate.gain > 0.5 * best / octaves.length) chosen = candidate;
  }
  // Refine the frequency from the harmonics' interpolated peaks.
  const f0 = 440 * 2 ** ((chosen.midi - 69) / 12);
  let weightSum = 0; let estimate = 0;
  HARMONICS.slice(0, 4).forEach((_, index) => {
    const f = f0 * (index + 1);
    if (f > nyquist * 0.9) return;
    const peak = peakNear(after, f, rate);
    const weight = Math.max(0, peak.value - before[peak.bin]) * (index + 1);
    estimate += weight * peak.hz / (index + 1);
    weightSum += weight;
  });
  const hz = weightSum ? estimate / weightSum : f0;
  // Clarity: how far the winning pitch class stands above the runner-up.
  // fresh: how much of that note's sound is new. A string that was already ringing and
  // merely kept ringing (under a click, say) scores near 0; a pluck near 1.
  return { hz, clarity: Math.max(0, 1 - second / best), fresh: best / Math.max(1e-12, presentByClass.get(pitchClass)) };
}

// ---------------------------------------------------------------------------
// Listening: samples in, heard notes out
// ---------------------------------------------------------------------------

export class NoteListener {
  // clicks: audio-clock times of metronome clicks the app plays during the attempt, so a
  // click picked up by the microphone is not mistaken for a pluck.
  constructor(sampleRate, { clicks = [], minLevel = 0.002, range = [40, 96] } = {}) {
    this.range = range; // MIDI notes the krar can sound (plus octave slips)
    this.decimate = sampleRate >= 44100 ? 2 : 1;
    this.rate = sampleRate / this.decimate;
    this.hop = Math.round(this.rate * 0.005);
    this.window = Math.round(this.rate * 0.085); // ~85 ms analysis windows
    this.size = Math.round(this.rate * 3);
    this.ring = new Float32Array(this.size);
    this.written = 0; // decimated samples received
    this.t0 = null; // audio-clock time of decimated sample 0
    this.levels = []; // rms per hop
    this.flux = []; // spectral flux per hop
    this.spectra = [];
    this.fluxFloor = 4;
    this.processed = 0; // hops processed
    this.notes = [];
    this.pending = [];
    this.clicks = clicks;
    this.minLevel = minLevel;
    this.noise = null;
    this.lastOnset = -1;
    this.peak = 0;
    this.clipped = 0;
    this.samples = 0;
    this.carry = null;
  }

  timeOf(sample) { return this.t0 + sample / this.rate; }
  sampleOf(time) { return Math.round((time - this.t0) * this.rate); }

  // chunk: Float32Array at the context's sample rate; time: audio-clock time of chunk[0].
  push(chunk, time) {
    if (this.t0 === null) this.t0 = time;
    let input = chunk;
    if (this.carry) { input = new Float32Array(this.carry.length + chunk.length); input.set(this.carry); input.set(chunk, this.carry.length); this.carry = null; }
    const usable = input.length - (input.length % this.decimate);
    if (usable < input.length) this.carry = input.slice(usable);
    for (let index = 0; index < usable; index += this.decimate) {
      let value = input[index];
      if (this.decimate === 2) value = 0.5 * (value + input[index + 1]);
      const size = Math.abs(input[index]);
      if (size > this.peak) this.peak = size;
      if (size >= 0.98) this.clipped += 1;
      this.samples += 1;
      this.ring[this.written % this.size] = value;
      this.written += 1;
    }
    while ((this.processed + 1) * this.hop <= this.written) this.processHop(this.processed++);
    this.measurePending();
  }

  // Copy of `length` decimated samples starting at absolute index `from` (if still held).
  slice(from, length) {
    if (from < 0 || from + length > this.written || this.written - from > this.size) return null;
    const out = new Float32Array(length);
    for (let index = 0; index < length; index += 1) out[index] = this.ring[(from + index) % this.size];
    return out;
  }

  nearClick(time, within = 0.035) { return this.clicks.some((click) => Math.abs(click - time) <= within); }

  processHop(hop) {
    const from = hop * this.hop;
    const block = this.slice(from, this.hop);
    if (!block) return;
    const level = rms(block, 0, block.length);
    this.levels.push(level);
    // Noise floor: a slowly rising minimum.
    this.noise = this.noise === null ? level : Math.min(level, this.noise * 1.0005 + 1e-7);
    // Spectral flux on a short frame: how much new energy appeared across the spectrum
    // (log-compressed) since the frame before last. A pluck lights up many bins at once;
    // strings that are already ringing, even while beating against each other, add little.
    const frame = this.slice(from + this.hop - FLUX_FRAME, FLUX_FRAME);
    let flux = 0;
    if (frame) {
      const spectrum = fftMagnitude(frame, FLUX_FRAME);
      const bins = Math.min(spectrum.length, Math.round(5000 / (this.rate / FLUX_FRAME)));
      const compressed = new Float32Array(bins);
      for (let bin = 1; bin < bins; bin += 1) compressed[bin] = Math.log1p(100 * spectrum[bin]);
      const reference = this.spectra[0];
      if (reference) for (let bin = 1; bin < bins; bin += 1) flux += Math.max(0, compressed[bin] - reference[bin]);
      this.spectra.push(compressed);
      if (this.spectra.length > 2) this.spectra.shift();
    }
    this.flux.push(flux);
    // Peak-pick the previous hop: a local maximum clearly above the recent average.
    if (hop >= 3) {
      const at = hop - 1;
      const value = this.flux[at];
      const recent = this.flux.slice(Math.max(0, at - 60), at);
      const average = recent.length ? recent.reduce((sum, item) => sum + item, 0) / recent.length : 0;
      const atTime = this.timeOf(at * this.hop + this.hop) - 0.65 * FLUX_FRAME / this.rate;
      const click = this.nearClick(atTime);
      const loud = Math.max(this.levels[at], this.levels[hop]) > Math.max(this.minLevel, this.noise * 2.5);
      if (loud && value >= this.flux[at - 1] && value > this.flux[hop] && value > (click ? 4 : 2.5) * average + this.fluxFloor && atTime - this.lastOnset > 0.07) {
        this.addOnset(this.sampleOf(atTime), atTime, value / Math.max(1e-6, average), click);
      }
    }
  }

  addOnset(sample, time, rise, click) {
    this.lastOnset = time;
    // Measure the pitch after the pluck's attack; after a click has died away if one is near.
    const clickTime = click ? this.clicks.find((value) => Math.abs(value - time) <= 0.035) : null;
    const delay = clickTime !== null && clickTime !== undefined ? Math.max(0.035, clickTime + 0.075 - time) : 0.035;
    this.pending.push({ sample, time, rise, click, at: sample + Math.round(delay * this.rate), tries: 0 });
  }

  measurePending() {
    while (this.pending.length && this.pending[0].at + this.window <= this.written) {
      const item = this.pending.shift();
      const post = this.slice(item.at, this.window);
      const pre = this.slice(item.sample - this.window - Math.round(0.005 * this.rate), this.window);
      const reading = post && analyseOnset(pre, post, this.rate, this.range);
      const level = post ? rms(post, 0, post.length) : 0;
      const clear = reading && reading.clarity >= 0.35 && reading.fresh >= (item.click ? 0.3 : 0.12);
      const note = { time: item.time, hz: clear ? reading.hz : null, clarity: reading?.clarity || 0, fresh: reading?.fresh || 0, level, rise: item.rise };
      // A click picked up by the microphone, with nothing new under it.
      if (item.click && !note.hz) continue;
      this.notes.push(note);
    }
  }

  // Signal quality for the attempt: the quiet level before the first note, clipping and
  // how many plucks had a clear pitch.
  quality(firstNoteTime) {
    const hopsBefore = this.t0 === null ? 0 : Math.max(0, Math.floor((firstNoteTime - this.t0 - 0.05) * this.rate / this.hop));
    const before = this.levels.slice(0, hopsBefore);
    const sortedBefore = [...before].sort((a, b) => a - b);
    const floor = sortedBefore.length ? sortedBefore[Math.floor(sortedBefore.length * 0.2)] : this.noise;
    const pitched = this.notes.filter((note) => note.hz).length;
    const loudness = median(this.notes.map((note) => note.level));
    return { floor, snr: floor ? loudness / floor : Infinity, clipped: this.samples ? this.clipped / this.samples : 0, peak: this.peak, heard: this.notes.length, pitched };
  }
}

const classDiff = (hzA, hzB) => {
  let cents = (1200 * log2(hzA / hzB)) % 1200;
  if (cents > 600) cents -= 1200;
  if (cents < -600) cents += 1200;
  return cents;
};

// ---------------------------------------------------------------------------
// Scoring a timed attempt
// ---------------------------------------------------------------------------

// Line heard notes up with expected ones (dynamic programming, like score following).
// A pair costs more when the pitch is wrong and when the gap since the previous pair
// differs from the written gap; skipping an expected note (a miss) or a heard one (an
// extra) has a fixed cost. Because only gaps are compared, a steady delay, a gradual
// slowdown or one long pause does not throw the rest of the attempt out of line.
const MISS = 1;
const EXTRA = 0.6;
function align(notes, heard, beat) {
  const n = notes.length;
  const first = (notes[0]?.time ?? 0) - Math.max(0.4, beat);
  const last = (notes.at(-1)?.time ?? 0) + Math.max(1.5, 2 * beat) + (notes.some((note) => note.afterWait) ? 60 : 0);
  const index = heard.map((item, j) => j).filter((j) => heard[j].time >= first && heard[j].time <= last);
  const m = index.length;
  const used = new Set();
  if (!n || !m) return { pairs: [], used };
  const pitchCost = (i, k) => {
    const item = heard[index[k]];
    if (!item.hz) return 0.45;
    return Math.abs(classCents(item.hz, notes[i].midi)) <= 50 ? 0 : 0.9;
  };
  const gapCost = (expectedGap, heardGap) => Math.min(1.2, 2 * ((heardGap - expectedGap) / Math.max(beat, 0.25)) ** 2);
  const MAX_MISS = 8; const MAX_EXTRA = 5;
  const cost = Array.from({ length: n }, () => new Float64Array(m).fill(Infinity));
  const from = Array.from({ length: n }, () => new Int32Array(m * 2).fill(-1));
  for (let i = 0; i < n; i += 1) {
    for (let k = 0; k < m; k += 1) {
      const match = pitchCost(i, k);
      // Start: this is the first pair; earlier notes missed, earlier sounds extra.
      if (i <= MAX_MISS) {
        const offset = heard[index[k]].time - notes[i].time;
        const start = MISS * i + EXTRA * Math.min(k, MAX_EXTRA) + match + Math.min(1.2, Math.max(0, Math.abs(offset) - 0.5 * beat) / beat);
        if (start < cost[i][k]) { cost[i][k] = start; from[i][2 * k] = -1; }
      }
      for (let pi = Math.max(0, i - 1 - MAX_MISS); pi < i; pi += 1) {
        for (let pk = Math.max(0, k - 1 - MAX_EXTRA); pk < k; pk += 1) {
          const previous = cost[pi][pk];
          if (previous === Infinity) continue;
          const crossesWait = notes.slice(pi + 1, i + 1).some((note) => note.afterWait);
          const total = previous + MISS * (i - pi - 1) + EXTRA * (k - pk - 1) + match + (crossesWait ? 0 : gapCost(notes[i].time - notes[pi].time, heard[index[k]].time - heard[index[pk]].time));
          if (total < cost[i][k]) { cost[i][k] = total; from[i][2 * k] = pi; from[i][2 * k + 1] = pk; }
        }
      }
    }
  }
  let best = Infinity; let end = null;
  for (let i = 0; i < n; i += 1) for (let k = 0; k < m; k += 1) {
    const total = cost[i][k] + MISS * (n - 1 - i) + EXTRA * Math.min(m - 1 - k, MAX_EXTRA);
    if (total < best) { best = total; end = [i, k]; }
  }
  const pairs = [];
  while (end) {
    const [i, k] = end;
    pairs.unshift([i, index[k]]);
    used.add(index[k]);
    const pi = from[i][2 * k];
    end = pi >= 0 ? [pi, from[i][2 * k + 1]] : null;
  }
  return { pairs, used };
}

// expected: from expectedFromPattern/Events. heard: [{ time, hz, clarity }] with times
// on the same clock as expected, i.e. relative to the first expected note, with the
// device's audio delay already removed. options.calibrated: whether that delay was
// measured. options.quality: NoteListener.quality().
export function scoreAttempt(expected, heard, { calibrated = false, quality = null, stringMidis = null } = {}) {
  const { notes, beat } = expected;
  const n = notes.length;
  const results = notes.map((note) => ({ index: note.index, note, status: 'missed', heard: null, cents: null, error: null }));
  const { pairs, used } = align(notes, heard, beat);
  for (const [i, j] of pairs) {
    const result = results[i];
    const item = heard[j];
    result.heard = item;
    result.error = item.time - result.note.time;
    if (!item.hz) { result.status = 'unclear'; continue; }
    const cents = classCents(item.hz, result.note.midi);
    if (Math.abs(cents) <= 50) { result.status = 'right'; result.cents = cents; continue; }
    result.status = 'wrong';
    if (stringMidis) {
      let nearest = 0; let distance = Infinity;
      stringMidis.forEach((midi, index) => { const d = Math.abs(classCents(item.hz, midi)); if (d < distance) { distance = d; nearest = index; } });
      if (distance <= 50) result.playedString = nearest + 1;
    }
  }
  const firstTime = notes[0]?.time ?? 0;
  const lastTime = notes.at(-1)?.time ?? 0;
  const extras = heard.filter((item, index) => !used.has(index) && item.hz && item.time > firstTime - 0.5 * beat && item.time < lastTime + beat);

  const right = results.filter((result) => result.status === 'right');
  const matched = results.filter((result) => result.heard);
  const pitchedMatched = matched.filter((result) => result.heard.hz);
  const accuracy = n ? right.length / n : 0;

  // Timing: the trend line through the onset errors holds any steady delay and any slow
  // drift; what is left (the residual) is unevenness, which is what the timing score grades.
  const timed = matched;
  const fit = (points) => {
    if (points.length < 2) return { slope: 0, intercept: points[0]?.error ?? 0 };
    const xs = points.map((result) => result.note.time); const ys = points.map((result) => result.error);
    const mx = mean(xs); const my = mean(ys);
    const sxx = xs.reduce((sum, x) => sum + (x - mx) ** 2, 0);
    const slope = sxx ? xs.reduce((sum, x, index) => sum + (x - mx) * (ys[index] - my), 0) / sxx : 0;
    return { slope, intercept: my - slope * mx };
  };
  // Fit, then refit without the worst fifth so one hesitation or rushed group does not
  // bend the line that the rest of the attempt is judged against. Each stretch between
  // open-ended pauses gets its own line.
  const robustFit = (points) => {
    let line = fit(points);
    if (points.length >= 6) {
      const kept = [...points].sort((a, b) => Math.abs(a.error - line.intercept - line.slope * a.note.time) - Math.abs(b.error - line.intercept - line.slope * b.note.time)).slice(0, Math.ceil(points.length * 0.8));
      line = fit(kept);
    }
    return line;
  };
  let segment = 0;
  const segments = new Map();
  for (const result of results) {
    if (result.note.afterWait) segment += 1;
    result.segment = segment;
  }
  for (const result of timed) { const list = segments.get(result.segment) || []; list.push(result); segments.set(result.segment, list); }
  const lines = new Map([...segments].map(([id, points]) => [id, robustFit(points)]));
  const main = [...segments].sort((a, b) => b[1].length - a[1].length)[0];
  const { slope, intercept } = main ? lines.get(main[0]) : { slope: 0, intercept: 0 };
  timed.forEach((result) => { const line = lines.get(result.segment); result.residual = result.error - (line.intercept + line.slope * result.note.time); });
  const good = Math.max(0.03, 0.05 * beat);
  const bad = Math.max(0.1, 0.2 * beat);
  const timing = timed.length ? mean(timed.map((result) => clamp01(1 - (Math.abs(result.residual) - good) / (bad - good)))) : 0;
  timed.forEach((result) => { result.timing = Math.abs(result.residual) <= good ? 'even' : result.residual < 0 ? 'early' : 'late'; });

  // Fluency: hesitations, stops, restarts and holding the tempo.
  const hesitations = [];
  for (let index = 1; index < results.length; index += 1) {
    const previous = results[index - 1]; const current = results[index];
    if (!previous.heard || !current.heard || current.note.afterWait) continue;
    const expectedGap = current.note.time - previous.note.time;
    const actualGap = current.heard.time - previous.heard.time;
    if (actualGap - expectedGap > Math.max(0.3, 0.6 * beat)) hesitations.push({ at: current, pause: actualGap - expectedGap });
  }
  const stops = [];
  let run = [];
  for (const result of results) {
    if (!result.heard) run.push(result);
    else { if (run.length >= 2) stops.push(run); run = []; }
  }
  if (run.length >= 2) stops.push(run);
  // A restart: two or more unexpected notes that replay earlier notes of the exercise.
  let restarts = 0;
  const spare = [...extras, ...results.filter((result) => result.status === 'wrong').map((result) => result.heard)].sort((a, b) => a.time - b.time);
  for (let index = 0; index + 1 < spare.length; index += 1) {
    const [a, b] = [spare[index], spare[index + 1]];
    if (b.time - a.time > 1.5 * beat) continue;
    const replays = notes.some((note, k) => k + 1 < n && notes[k + 1].time < a.time - 0.5 * beat && Math.abs(classCents(a.hz, note.midi)) <= 50 && Math.abs(classCents(b.hz, notes[k + 1].midi)) <= 50);
    if (replays) { restarts += 1; index += 1; }
  }
  const ratios = [];
  for (let index = 1; index < results.length; index += 1) {
    const previous = results[index - 1]; const current = results[index];
    if (!previous.heard || !current.heard || current.note.afterWait) continue;
    const expectedGap = current.note.time - previous.note.time;
    if (expectedGap < 0.05) continue;
    ratios.push((current.heard.time - previous.heard.time) / expectedGap);
  }
  const steadyRatios = ratios.filter((ratio) => ratio > 0.4 && ratio < 1.8);
  const spread = steadyRatios.length >= 3 ? Math.sqrt(mean(steadyRatios.map((ratio) => (ratio - mean(steadyRatios)) ** 2))) / mean(steadyRatios) : 0;
  const tempoChange = -slope / (1 + slope); // > 0 means the playing sped up over the attempt
  const fluency = matched.length ? clamp01(1 - 0.12 * hesitations.length - 0.2 * stops.length - 0.15 * restarts - Math.max(0, spread - 0.08) * 2 - Math.max(0, Math.abs(tempoChange) - 0.04) * 1.5) : 0;

  // Intonation per string, from notes that were right.
  const byString = new Map();
  for (const result of right) {
    const list = byString.get(result.note.string) || [];
    list.push(result.cents);
    byString.set(result.note.string, list);
  }
  const strings = [...byString].map(([string, cents]) => ({ string, cents: median(cents), count: cents.length })).sort((a, b) => a.string - b.string);

  // Reliability: say so instead of guessing when the microphone heard too little.
  const warnings = [];
  let reliable = true;
  if (!n) reliable = false;
  if (matched.length < 0.4 * n) { reliable = false; warnings.push(`I heard only ${matched.length} of ${n} notes clearly enough to place them. Play closer to the microphone, or check that the microphone is allowed.`); }
  if (pitchedMatched.length < 0.4 * n && matched.length >= 0.4 * n) { reliable = false; warnings.push('I heard plucks but could not make out their pitch. A quieter room or holding the phone nearer the resonator helps.'); }
  if (quality && (quality.floor > 0.05 || quality.snr < 3)) { reliable = false; warnings.unshift('The room is too noisy to judge the notes. Try again somewhere quieter, or play closer to the microphone.'); }
  else if (quality && (quality.floor > 0.02 || quality.snr < 6)) warnings.push('Background noise is high, so some notes may be misjudged.');
  if (quality?.clipped > 0.002) warnings.push('The microphone is overloading. Move the phone a little further from the krar.');
  const unclear = results.filter((result) => result.status === 'unclear').length;
  if (reliable && unclear > 0.2 * n) warnings.push(`${unclear} notes had no clear pitch (often two strings ringing together), so they are not counted as right.`);

  const scores = { accuracy, timing, fluency };
  const pass = reliable && accuracy >= PASS.accuracy && timing >= PASS.timing && fluency >= PASS.fluency;
  const feedback = reliable ? diagnose({ expected, results, extras, hesitations, stops, restarts, strings, tempoChange, intercept, spread, calibrated, scores, beat }) : [];
  return { reliable, pass, scores, results, extras, hesitations, stops, restarts, strings, tempoChange, delay: intercept, spread, warnings, feedback, counts: { expected: n, right: right.length, wrong: results.filter((result) => result.status === 'wrong').length, missed: results.filter((result) => !result.heard).length, unclear, extra: extras.length } };
}

const ordinal = (value) => `${value}${value % 100 >= 11 && value % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] || 'th'}`;
const ms = (seconds) => `${Math.round(Math.abs(seconds) * 1000)} ms`;

// Specific feedback, most important first: wrong and missed notes, out-of-tune strings,
// uneven groups, then hesitations and tempo. At most six lines.
function diagnose({ expected, results, extras, hesitations, stops, restarts, strings, tempoChange, intercept, spread, calibrated, beat }) {
  const lines = [];
  const groupName = (result) => result.note.where || `note ${result.index + 1}`;
  const position = (result) => ordinal(results.filter((item) => item.note.where === result.note.where).indexOf(result) + 1);
  for (const result of results.filter((item) => item.status === 'wrong').slice(0, 3)) {
    lines.push({ kind: 'accuracy', text: `In ${groupName(result)}, the ${position(result)} note should be string ${result.note.string}${result.playedString ? `; I heard string ${result.playedString}` : '; I heard a note outside this tuning'}.` });
  }
  const wrongCount = results.filter((item) => item.status === 'wrong').length;
  if (wrongCount > 3) lines.push({ kind: 'accuracy', text: `${wrongCount - 3} more wrong notes are marked in red below.` });
  const missedGroups = new Map();
  for (const result of results.filter((item) => !item.heard)) missedGroups.set(groupName(result), (missedGroups.get(groupName(result)) || 0) + 1);
  for (const [name, count] of [...missedGroups].slice(0, 2)) lines.push({ kind: 'accuracy', text: `I didn't hear ${count === 1 ? 'one note' : `${count} notes`} in ${name}.` });
  for (const item of strings.filter((entry) => Math.abs(entry.cents) >= 15 && entry.count >= 2).slice(0, 2)) {
    lines.push({ kind: 'tuning', text: `String ${item.string} sounds about ${Math.round(Math.abs(item.cents))} cents ${item.cents < 0 ? 'flat' : 'sharp'}. ${item.cents < 0 ? 'Tighten' : 'Loosen'} it a little with the tuner.` });
  }
  // Per-group timing against the trend: a whole group early or late.
  const groups = new Map();
  for (const result of results.filter((item) => item.residual !== undefined)) {
    const list = groups.get(groupName(result)) || [];
    list.push(result.residual);
    groups.set(groupName(result), list);
  }
  const uneven = [...groups].map(([name, values]) => ({ name, average: mean(values), count: values.length })).filter((item) => item.count >= 2 && Math.abs(item.average) > Math.max(0.045, 0.08 * beat)).sort((a, b) => Math.abs(b.average) - Math.abs(a.average));
  for (const item of uneven.slice(0, 2)) lines.push({ kind: 'timing', text: `You ${item.average < 0 ? 'rushed' : 'dragged'} ${item.name} by about ${ms(item.average)}.` });
  // Shorter runs: two or more notes in a row early (or late) inside one group.
  const runs = [];
  let streak = [];
  for (const result of results) {
    const same = streak.length && result.timing === streak[0].timing && result.note.where === streak[0].note.where;
    if (result.timing === 'early' || result.timing === 'late') { if (same) streak.push(result); else { if (streak.length >= 2) runs.push(streak); streak = [result]; } }
    else { if (streak.length >= 2) runs.push(streak); streak = []; }
  }
  if (streak.length >= 2) runs.push(streak);
  const named = new Set(uneven.slice(0, 2).map((item) => item.name));
  for (const run of runs.filter((item) => !named.has(item[0].note.where) && Math.abs(mean(item.map((result) => result.residual))) > Math.max(0.06, 0.1 * beat)).sort((a, b) => b.length - a.length).slice(0, uneven.length ? 1 : 2)) {
    const first = results.filter((item) => item.note.where === run[0].note.where).indexOf(run[0]) + 1;
    lines.push({ kind: 'timing', text: `Notes ${first}–${first + run.length - 1} of ${run[0].note.where} came ${run[0].timing} by about ${ms(mean(run.map((item) => item.residual)))}.` });
  }
  for (const item of hesitations.slice(0, 2)) lines.push({ kind: 'fluency', text: `You paused about ${item.pause.toFixed(1)} s before ${groupName(item.at)}.` });
  if (stops.length) lines.push({ kind: 'fluency', text: `You stopped ${stops.length === 1 ? 'once' : `${stops.length} times`}. Keep going through a mistake; the timeline doesn't wait.` });
  if (restarts) lines.push({ kind: 'fluency', text: `You went back and replayed ${restarts === 1 ? 'a passage' : `passages ${restarts} times`}. Try playing on through slips, then practise the hard spot on its own.` });
  if (Math.abs(tempoChange) > 0.04) lines.push({ kind: 'fluency', text: `You ${tempoChange < 0 ? 'slowed down' : 'sped up'} by about ${Math.round(Math.abs(tempoChange) * 100)}% from start to finish. Hold the count-in tempo.` });
  else if (spread > 0.12) lines.push({ kind: 'timing', text: 'The space between notes is uneven. Count the beats aloud or turn on the clicks.' });
  if (!calibrated && Math.abs(intercept) > 0.07 && spread < 0.12) lines.push({ kind: 'setup', text: `Every note was about ${ms(intercept)} ${intercept > 0 ? 'late' : 'early'} by the same amount. That is usually sound delay (Bluetooth headphones or speakers). Run “Measure delay” once so it isn't held against you.` });
  else if (Math.abs(intercept) > Math.max(0.08, 0.2 * beat)) lines.push({ kind: 'timing', text: `You came in about ${ms(intercept)} ${intercept > 0 ? 'behind' : 'ahead of'} the count-in. Start right on the beat after the last click.` });
  if (extras.length >= 2) lines.push({ kind: 'accuracy', text: `I heard ${extras.length} extra notes. Let strings ring, but avoid touching neighbouring strings.` });
  return lines.slice(0, 6);
}

// ---------------------------------------------------------------------------
// Wait mode: the app shows one note at a time and waits until it is heard.
// steps: [{ tries, firstTry: boolean, wait: seconds from the previous right note }]
// ---------------------------------------------------------------------------
export function scoreWait(steps) {
  const n = steps.length;
  if (!n) return { reliable: false, scores: { accuracy: 0, fluency: 0 }, feedback: [] };
  const firstTry = steps.filter((step) => step.firstTry).length;
  const waits = steps.slice(1).map((step) => step.wait);
  const long = waits.filter((wait) => wait > 2).length;
  const typical = median(waits);
  const accuracy = firstTry / n;
  const fluency = clamp01(1 - long / Math.max(1, waits.length) - Math.max(0, typical - 1) * 0.25);
  const feedback = [];
  const misses = steps.map((step, index) => ({ ...step, index })).filter((step) => !step.firstTry);
  if (misses.length) feedback.push({ kind: 'accuracy', text: `${misses.length} of ${n} notes took more than one try${misses.length <= 4 ? ` (notes ${misses.map((step) => step.index + 1).join(', ')})` : ''}.` });
  if (long) feedback.push({ kind: 'fluency', text: `${long} times you needed more than 2 seconds to find the next string. Practise those moves slowly.` });
  if (!feedback.length) feedback.push({ kind: 'fluency', text: 'Every note right first time with no long searches. Try the timed play-along next.' });
  return { reliable: true, mode: 'wait', scores: { accuracy, fluency }, typical, feedback, pass: accuracy >= PASS.accuracy && fluency >= PASS.fluency };
}

// ---------------------------------------------------------------------------
// History and the next step
// ---------------------------------------------------------------------------

// history: newest first, [{ bpm, pass, mode, scores }]. Returns { kind, text, bpm? }.
export function advice(history, { bpm, goal }) {
  const timed = history.filter((item) => item.mode !== 'wait');
  const atTempo = timed.filter((item) => item.bpm >= bpm).slice(0, ATTEMPT_WINDOW);
  const passes = atTempo.filter((item) => item.pass).length;
  if (!timed.length) return { kind: 'start', text: `Play along at ${bpm} BPM. Pass ${PASSES_NEEDED} of ${ATTEMPT_WINDOW} tries to move on.` };
  if (passes >= PASSES_NEEDED) {
    if (goal && bpm >= goal) return { kind: 'done', text: `Passed ${passes} of your last ${atTempo.length} tries at ${bpm} BPM, the lesson's goal. Mark the lesson complete or move to the next one.` };
    const next = Math.min(goal || bpm + TEMPO_STEP, bpm + TEMPO_STEP);
    return { kind: 'faster', bpm: next, text: `Passed ${passes} of your last ${atTempo.length} tries at ${bpm} BPM. You're ready for ${next} BPM.` };
  }
  const recent = atTempo.slice(0, 3);
  if (recent.length === 3 && recent.every((item) => !item.pass && item.scores.accuracy < PASS.accuracy) && bpm > 40) {
    const slower = Math.max(40, Math.round(bpm * 0.85));
    return { kind: 'slower', bpm: slower, text: `Accuracy has been under ${Math.round(PASS.accuracy * 100)}% three times at ${bpm} BPM. Slow down to ${slower} BPM until the notes are clean.` };
  }
  return { kind: 'keep', text: `${passes} of the ${PASSES_NEEDED} passes you need at ${bpm} BPM, counting your last ${ATTEMPT_WINDOW} tries. Stay at this tempo for now.` };
}

// Delay calibration: click times and heard onset times on the same clock. Returns the
// typical delay in seconds, or null when the plucks were too uneven to trust.
export function measureDelay(clicks, heard) {
  const offsets = [];
  for (const click of clicks) {
    const near = heard.filter((item) => item.time > click - 0.15 && item.time < click + 0.45);
    if (near.length) offsets.push(near.reduce((best, item) => Math.abs(item.time - click - 0.1) < Math.abs(best.time - click - 0.1) ? item : best).time - click);
  }
  if (offsets.length < Math.min(5, clicks.length - 1)) return { delay: null, reason: `I heard ${offsets.length} of ${clicks.length} plucks.` };
  const middle = median(offsets);
  const spread = median(offsets.map((value) => Math.abs(value - middle)));
  if (spread > 0.04) return { delay: null, reason: 'The plucks were too uneven to measure. Pluck exactly with each click.' };
  return { delay: middle, spread };
}
