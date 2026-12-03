// Numbered-notation parser and melody scheduler.
//
// The textbook prints string numbers (1–6), spacing, underlines and repeat marks but
// no durations. Playback therefore uses a SIMPLIFIED PRACTICE RHYTHM:
//   * each string number = one pulse at the chosen BPM;
//   * the last note of an underlined group is held for two pulses;
//   * pauses between phrases (see pauses.mjs): by default a half-pulse breath at
//     each printed line end and before each repeat mark; the learner can move them,
//     lengthen them or make playback wait at each one;
//   * /2/ (/3/, /4/) repeats the phrase before the mark; lines joined by a printed
//     "×2" bracket are played twice as a group.
// Pitches come from the song's own qenet: string n = root + offsets[n - 1].
// String 1 and string 6 are the same note an octave apart; like a player choosing
// between them, the engine takes whichever is closer to the previous note.

import { audioContext, enableSound, ensureClickLevel, playClick, playNote, stopNotes } from './sound.mjs';

const BRACKET = /\[bracket ×(\d)\]/;
const REPEAT = /^\/(\d)\/$/;

// Turn one printed line into display tokens.
export function tokenizeLine(line) {
  const bracket = line.match(BRACKET);
  const text = line.replace(BRACKET, '').trim();
  const tokens = [];
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    // split attached repeat marks such as 451_/2/
    const parts = raw.split(/(\/\d\/)/).filter(Boolean);
    for (const part of parts) {
      if (REPEAT.test(part)) { tokens.push({ type: 'repeat', times: Number(part.match(REPEAT)[1]), text: part }); continue; }
      const clean = part.replace(/\[\?\]|\[gutter\]/g, '');
      const underlined = clean.endsWith('_');
      const digits = clean.replace(/_$/, '');
      if (/^[1-6]+$/.test(digits)) tokens.push({ type: 'notes', digits: [...digits].map(Number), underlined, text: part, uncertain: clean !== part });
      else tokens.push({ type: 'text', text: part.replace(/_$/, ''), underlined });
    }
  }
  return { tokens, bracket: bracket ? Number(bracket[1]) : 0 };
}

export function parseNotation(lines) {
  return lines.map(tokenizeLine);
}

// Build the ordered list of note events, expanding repeat marks. Each event keeps
// the (line, token, digit) address of the printed note so it can be highlighted.
// `pauses` maps 'line-token' (the notes group a pause follows) to beats or 'wait';
// the group's last note then carries rest (beats) or wait (true). Without it, every
// printed line ends with a half-pulse breath, the original practice rhythm.
export function buildEvents(parsed, { pauses } = {}) {
  const events = [];
  const restAfter = (lineIndex, tokenIndex, lastInLine) => {
    if (!pauses) return lastInLine ? 0.5 : 0;
    return pauses.get(`${lineIndex}-${tokenIndex}`) || 0;
  };
  const lastNotes = (line) => line.tokens.reduce((last, token, index) => token.type === 'notes' ? index : last, -1);
  const lineEvents = (line, lineIndex) => {
    const out = [];
    let segmentStart = 0;
    const final = lastNotes(line);
    line.tokens.forEach((token, tokenIndex) => {
      if (token.type === 'notes') {
        token.digits.forEach((string, digitIndex) => {
          const last = digitIndex === token.digits.length - 1;
          const event = { string, beats: token.underlined && last ? 2 : 1, line: lineIndex, token: tokenIndex, digit: digitIndex };
          const rest = last ? restAfter(lineIndex, tokenIndex, tokenIndex === final) : 0;
          if (rest === 'wait') event.wait = true;
          else if (rest) event.rest = rest;
          out.push(event);
        });
      } else if (token.type === 'repeat') {
        const phrase = out.slice(segmentStart);
        for (let time = 1; time < token.times; time += 1) out.push(...phrase.map((event) => ({ ...event, repeat: time })));
        segmentStart = out.length;
      }
    });
    return out;
  };
  for (let index = 0; index < parsed.length; index += 1) {
    if (parsed[index].bracket) {
      let end = index;
      while (end + 1 < parsed.length && parsed[end + 1].bracket) end += 1;
      const group = [];
      for (let line = index; line <= end; line += 1) group.push(...lineEvents(parsed[line], line));
      for (let time = 0; time < parsed[index].bracket; time += 1) events.push(...group.map((event) => ({ ...event, repeat: event.repeat || time })));
      index = end;
    } else events.push(...lineEvents(parsed[index], index));
  }
  return events;
}

// Assign MIDI pitches using the song's tuning.
export function assignPitches(events, tuning, { transpose = 0, octave = 4 } = {}) {
  const base = (octave + 1) * 12 + (tuning.rootPitchClass || 0) + transpose;
  const strings = tuning.offsets.map((offset) => base + offset);
  let previous = strings[2];
  return events.map((event) => {
    let midi = strings[event.string - 1];
    if (event.string === 1 && Math.abs(strings[5] - previous) < Math.abs(midi - previous)) midi = strings[5];
    if (event.string === 6 && Math.abs(strings[0] - previous) < Math.abs(midi - previous)) midi = strings[0];
    previous = midi;
    return { ...event, midi, playedString: midi === strings[5] && event.string === 1 ? 6 : midi === strings[0] && event.string === 6 ? 1 : event.string };
  });
}

// Practice speed: playback runs at bpm × speed. With rampUp on, each pass of a loop
// or repeated line adds RAMP_STEP until the song's own tempo is reached.
export const RAMP_STEP = 0.05;
export const effectiveBpm = (bpm, speed = 1) => Math.round(bpm * speed);
export const nextSpeed = (speed) => Math.min(1, Math.round((speed + RAMP_STEP) * 100) / 100);

// Lookahead scheduler: notes are queued ~150 ms ahead on the audio clock so tempo
// changes, pausing and looping take effect promptly and nothing piles up.
export class MelodyPlayer extends EventTarget {
  constructor() {
    super();
    this.events = [];
    this.bpm = 72;
    this.speed = 1; // practice speed, a fraction of the song tempo (0.5 = half speed)
    this.rampUp = false; // raise speed by RAMP_STEP after each repeat until full tempo
    this.countIn = 0; // metronome clicks before the first note
    this.instrument = 'krar';
    this.loop = false;
    this.range = null; // [start, end) event indices for phrase repetition
    this.waiting = null; // "wait for me": { at, index, announced } while held at a pause
    this.silentNext = false; // the learner played the next note themselves (heard by the mic)
    this.position = 0;
    this.playing = false;
    this.queue = [];
    this.timer = undefined;
    this.frame = undefined;
    this.run = 0;
  }

  load(events) {
    this.stop();
    this.events = events;
    this.position = 0;
    this.range = null;
  }

  bounds() {
    return this.range || [0, this.events.length];
  }

  setRange(range) {
    this.range = range;
    const [start, end] = this.bounds();
    if (this.position < start || this.position >= end) this.position = start;
  }

  async play() {
    if (this.playing || !this.events.length) return false;
    const run = ++this.run;
    const audio = await enableSound();
    if (!audio || run !== this.run) return false;
    this.playing = true;
    this.nextTime = audio.currentTime + 0.08;
    const [start, end] = this.bounds();
    if (this.position < start || this.position >= end) this.position = start;
    this.queue = [];
    this.waiting = null;
    this.countBeat = 0;
    this.countEnd = 0;
    if (this.countIn > 0) {
      // Lead-in clicks on the audio clock, accented on the first beat, at the
      // practice tempo so the first note lands on the next beat.
      const pulse = 60 / (this.bpm * this.speed);
      try {
        ensureClickLevel();
        for (let beat = 0; beat < this.countIn; beat += 1) playClick(this.nextTime + beat * pulse, beat === 0);
        this.countStart = this.nextTime;
        this.countPulse = pulse;
        this.nextTime += this.countIn * pulse;
        this.countEnd = this.nextTime;
      } catch (error) {
        this.playing = false;
        this.dispatchEvent(new CustomEvent('error', { detail: error }));
        return false;
      }
    }
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 25);
    const draw = () => {
      if (run !== this.run) return;
      this.draw();
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
    this.dispatchEvent(new Event('state'));
    return true;
  }

  pulse() {
    return 60 / (this.bpm * this.speed);
  }

  // Back to the start of the loop or repeated line; build-up speeds up each pass.
  wrap() {
    this.position = this.bounds()[0];
    if (this.rampUp && this.speed < 1) {
      this.speed = nextSpeed(this.speed);
      this.dispatchEvent(new Event('speed'));
    }
    this.dispatchEvent(new Event('loop'));
  }

  schedule() {
    const audio = audioContext();
    if (!this.playing || !audio || audio.state !== 'running') { if (this.playing) this.pause(); return; }
    if (this.waiting) return;
    let pulse = this.pulse();
    const [, end] = this.bounds();
    const repeats = this.loop || this.range;
    try {
      while (this.nextTime < audio.currentTime + 0.15) {
        if (this.position >= end) {
          if (repeats) {
            this.nextTime += pulse;
            this.wrap();
            pulse = this.pulse();
            continue;
          }
          if (!this.queue.length || this.queue.at(-1).time + pulse * 2 < audio.currentTime) { this.finish(); return; }
          return;
        }
        const event = this.events[this.position];
        const length = event.beats * pulse;
        if (this.silentNext) this.silentNext = false;
        else playNote(event.midi, { instrument: this.instrument, start: this.nextTime, duration: Math.min(2.8, Math.max(0.18, length * 1.15 + 0.2)) });
        this.queue.push({ time: this.nextTime, index: this.position, length });
        this.nextTime += length;
        this.position += 1;
        // "Wait for me": hold after this note, except at the very end of a song that
        // will not repeat (there is nothing left to wait for).
        if (event.wait && (repeats || this.position < end)) {
          this.waiting = { at: this.nextTime, index: this.position, announced: false };
          return;
        }
        this.nextTime += (event.rest || 0) * pulse;
      }
    } catch (error) {
      this.pause();
      this.dispatchEvent(new CustomEvent('error', { detail: error }));
    }
  }

  draw() {
    const audio = audioContext();
    if (!audio) return;
    const now = audio.currentTime - (audio.outputLatency || audio.baseLatency || 0);
    if (this.countEnd) {
      const beat = now < this.countStart ? 0 : now < this.countEnd ? Math.floor((now - this.countStart) / this.countPulse) + 1 : -1;
      if (beat !== this.countBeat) {
        this.countBeat = beat;
        if (beat < 0) this.countEnd = 0;
        this.dispatchEvent(new CustomEvent('count', { detail: { beat: Math.max(0, beat), of: this.countIn } }));
      }
    }
    if (this.waiting && !this.waiting.announced && now >= this.waiting.at) {
      this.waiting.announced = true;
      this.dispatchEvent(new CustomEvent('wait', { detail: { index: this.waiting.index < this.bounds()[1] ? this.waiting.index : this.bounds()[0] } }));
    }
    while (this.queue.length > 1 && this.queue[1].time <= now) this.queue.shift();
    const current = this.queue[0];
    const index = current && current.time <= now && now < current.time + current.length ? current.index : -1;
    if (index !== this.lit) {
      this.lit = index;
      this.dispatchEvent(new CustomEvent('note', { detail: index >= 0 ? { index, event: this.events[index] } : null }));
    }
  }

  // The event playback is holding before in "wait for me" mode, or -1.
  waitingFor() {
    if (!this.waiting) return -1;
    return this.waiting.index < this.bounds()[1] ? this.waiting.index : this.bounds()[0];
  }

  // Go on from a "wait for me" pause. A tap gives one count-in click so the next note
  // lands on the following beat; when the microphone heard the learner play the next
  // note (heard: true), that note is taken as played now and stays silent.
  resume({ heard = false } = {}) {
    const audio = audioContext();
    if (!this.playing || !this.waiting || !audio) return false;
    const [, end] = this.bounds();
    this.waiting = null;
    const now = audio.currentTime;
    if (this.position >= end) this.wrap();
    if (heard) {
      this.silentNext = true;
      this.nextTime = Math.max(this.nextTime, now - 0.1);
    } else {
      const pulse = this.pulse();
      try { ensureClickLevel(); playClick(now + 0.03, true); } catch {}
      this.nextTime = Math.max(this.nextTime, now + 0.03 + pulse);
    }
    this.dispatchEvent(new Event('resume'));
    this.schedule();
    return true;
  }

  pause() {
    if (!this.playing) return;
    this.waiting = null;
    this.silentNext = false;
    this.run += 1;
    this.playing = false;
    clearInterval(this.timer);
    cancelAnimationFrame(this.frame);
    stopNotes();
    // resume from the note that was sounding
    const audio = audioContext();
    const sounding = this.queue.find((item) => audio && item.time + item.length > audio.currentTime);
    if (sounding) this.position = sounding.index;
    this.queue = [];
    this.lit = undefined;
    this.countEnd = 0;
    this.dispatchEvent(new CustomEvent('note', { detail: null }));
    this.dispatchEvent(new Event('state'));
  }

  finish() {
    this.pause();
    this.position = this.bounds()[0];
    this.dispatchEvent(new Event('ended'));
  }

  stop() {
    this.pause();
    this.run += 1;
    this.position = this.bounds()[0];
  }

  restart() {
    this.pause();
    this.position = this.bounds()[0];
    return this.play();
  }
}
