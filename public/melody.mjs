// Numbered-notation parser and melody scheduler.
//
// The textbook prints string numbers (1–6), spacing, underlines and repeat marks but
// no durations. Playback therefore uses a SIMPLIFIED PRACTICE RHYTHM:
//   * each string number = one pulse at the chosen BPM;
//   * the last note of an underlined group is held for two pulses;
//   * a half-pulse breath follows each printed line;
//   * /2/ (/3/, /4/) repeats the phrase before the mark; lines joined by a printed
//     "×2" bracket are played twice as a group.
// Pitches come from the song's own qenet: string n = root + offsets[n - 1].
// String 1 and string 6 are the same note an octave apart; like a player choosing
// between them, the engine takes whichever is closer to the previous note.

import { audioContext, enableSound, playNote, stopNotes } from './sound.mjs';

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
export function buildEvents(parsed) {
  const events = [];
  const lineEvents = (line, lineIndex) => {
    const out = [];
    let segmentStart = 0;
    line.tokens.forEach((token, tokenIndex) => {
      if (token.type === 'notes') {
        token.digits.forEach((string, digitIndex) => {
          const last = digitIndex === token.digits.length - 1;
          out.push({ string, beats: token.underlined && last ? 2 : 1, line: lineIndex, token: tokenIndex, digit: digitIndex });
        });
      } else if (token.type === 'repeat') {
        const phrase = out.slice(segmentStart);
        for (let time = 1; time < token.times; time += 1) out.push(...phrase.map((event) => ({ ...event, repeat: time })));
        segmentStart = out.length;
      }
    });
    if (out.length) out[out.length - 1] = { ...out[out.length - 1], breath: 0.5 };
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

// Lookahead scheduler: notes are queued ~150 ms ahead on the audio clock so tempo
// changes, pausing and looping take effect promptly and nothing piles up.
export class MelodyPlayer extends EventTarget {
  constructor() {
    super();
    this.events = [];
    this.bpm = 72;
    this.instrument = 'krar';
    this.loop = false;
    this.range = null; // [start, end) event indices for phrase repetition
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

  schedule() {
    const audio = audioContext();
    if (!this.playing || !audio || audio.state !== 'running') { if (this.playing) this.pause(); return; }
    const pulse = 60 / this.bpm;
    const [start, end] = this.bounds();
    try {
      while (this.nextTime < audio.currentTime + 0.15) {
        if (this.position >= end) {
          if (this.loop || this.range) { this.position = start; this.nextTime += pulse; this.dispatchEvent(new Event('loop')); continue; }
          if (!this.queue.length || this.queue.at(-1).time + pulse * 2 < audio.currentTime) { this.finish(); return; }
          return;
        }
        const event = this.events[this.position];
        const length = event.beats * pulse;
        playNote(event.midi, { instrument: this.instrument, start: this.nextTime, duration: Math.min(2.8, Math.max(0.18, length * 1.15 + 0.2)) });
        this.queue.push({ time: this.nextTime, index: this.position, length });
        this.nextTime += length + (event.breath || 0) * pulse;
        this.position += 1;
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
    while (this.queue.length > 1 && this.queue[1].time <= now) this.queue.shift();
    const current = this.queue[0];
    const index = current && current.time <= now && now < current.time + current.length ? current.index : -1;
    if (index !== this.lit) {
      this.lit = index;
      this.dispatchEvent(new CustomEvent('note', { detail: index >= 0 ? { index, event: this.events[index] } : null }));
    }
  }

  pause() {
    if (!this.playing) return;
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
