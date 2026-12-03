// Unit tests for the play-along evaluator: node tests/evaluate-unit.mjs
// Synthesized krar-like plucks (decaying harmonics, a little buzz, attack noise, strings
// that keep ringing under the next note) go through the same NoteListener and scoring
// the app uses. No real krar audio is involved.
import { NoteListener, advice, classCents, expectedFromEvents, expectedFromPattern, measureDelay, scoreAttempt, scoreWait } from '../public/evaluate.mjs';

let passed = 0; let total = 0;
const ok = (name, pass, detail = '') => { total += 1; if (pass) passed += 1; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const rate = 48000;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
let seed = 3;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };

// plucks: [{ time, midi, cents?, amp?, octave? }]
function render(plucks, { seconds, noise = 0.002, clicks = [], clickAmp = 0.25, buzz = 0.25 } = {}) {
  const out = new Float32Array(Math.ceil(seconds * rate));
  for (const pluck of plucks) {
    const f = hz(pluck.midi + 12 * (pluck.octave || 0)) * 2 ** ((pluck.cents || 0) / 1200);
    const amp = pluck.amp ?? 0.3;
    const start = Math.round(pluck.time * rate);
    for (let index = 0; index < rate * 1.6 && start + index < out.length; index += 1) {
      const t = index / rate;
      let value = 0;
      [[1, 1, 0.9], [2, 0.7, 0.6], [3, 0.45, 0.4], [4, 0.3, 0.3], [5, 0.2, 0.2]].forEach(([h, a, d]) => { value += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * f * h * t); });
      value += buzz * Math.exp(-t / 0.5) * Math.sign(Math.sin(2 * Math.PI * f * t)) * 0.3; // krar buzz
      if (index < rate * 0.006) value += random() * 1.5 * (1 - index / (rate * 0.006));
      out[start + index] += amp * value * Math.min(1, index / (rate * 0.002), (rate * 1.6 - index) / (rate * 0.05));
    }
  }
  for (const click of clicks) {
    const start = Math.round(click * rate);
    for (let index = 0; index < rate * 0.065 && start + index < out.length; index += 1) {
      const t = index / rate;
      out[start + index] += clickAmp * Math.exp(-t / 0.009) * (Math.sin(2 * Math.PI * 1570 * t) + 0.4 * Math.sin(2 * Math.PI * 3360 * t));
    }
  }
  for (let index = 0; index < out.length; index += 1) out[index] += noise * random();
  return out;
}

function listen(buffer, { clicks = [], chunk = 1024, t0 = 0 } = {}) {
  const listener = new NoteListener(rate, { clicks });
  for (let index = 0; index < buffer.length; index += chunk) listener.push(buffer.subarray(index, Math.min(buffer.length, index + chunk)), t0 + index / rate);
  return listener;
}

// Tizita Major in C, octave 4: strings 1-6 = C D E G A C
const strings = [0, 2, 4, 7, 9, 12].map((offset) => 60 + offset);
const lead = 1; // the first expected note sits 1 s into the recording
const expected = expectedFromPattern('1212 2323 3434 4545', { bpm: 80, stringMidis: strings });
const perfect = expected.notes.map((note) => ({ time: lead + note.time, midi: note.midi }));
const attempt = (plucks, options = {}) => {
  const listener = listen(render(plucks, { seconds: lead + expected.length + 2, ...options }), options);
  const heard = listener.notes.map((note) => ({ ...note, time: note.time - lead - (options.delay || 0) }));
  return { listener, result: scoreAttempt(expected, heard, { calibrated: options.calibrated ?? true, quality: listener.quality(lead), stringMidis: strings }) };
};
const pct = (value) => `${Math.round(value * 100)}%`;
const show = (result) => `A ${pct(result.scores.accuracy)} T ${pct(result.scores.timing)} F ${pct(result.scores.fluency)} · ${result.feedback.map((line) => line.text).join(' | ')}`;

// pattern parsing
ok('pattern: 16 notes, groups kept', expected.notes.length === 16 && expected.notes[4].where === 'group 2 (2323)', expected.notes[4].where);
const held = expectedFromPattern('123- 5-1-', { bpm: 60, stringMidis: strings });
ok('pattern: dashes hold the note', held.notes.map((note) => note.time).join(',') === '0,1,2,4,6', held.notes.map((note) => note.time).join(','));
const fromEvents = expectedFromEvents([{ string: 1, midi: 60, beats: 1, line: 0 }, { string: 2, midi: 62, beats: 2, line: 0, breath: 0.5 }, { string: 3, midi: 64, beats: 1, line: 1 }], { bpm: 60 });
ok('mezmur events: held note and breath timed', fromEvents.notes.map((note) => note.time).join(',') === '0,1,3.5' && fromEvents.notes[2].where === 'line 2');
const withRests = expectedFromEvents([{ string: 1, midi: 60, beats: 1, line: 0, rest: 1 }, { string: 2, midi: 62, beats: 1, line: 0, wait: true }, { string: 3, midi: 64, beats: 1, line: 1 }], { bpm: 60 });
ok('mezmur events: rests and open-ended waits (pauses branch) understood', withRests.notes.map((note) => note.time).join(',') === '0,2,5' && withRests.notes[2].afterWait);
const waitHeard = [{ time: 0, hz: hz(60) }, { time: 2, hz: hz(62) }, { time: 7.5, hz: hz(64) }];
const waitScore = scoreAttempt(withRests, waitHeard, { calibrated: true });
ok('a long stop at an open-ended pause is not a hesitation', waitScore.counts.right === 3 && waitScore.hesitations.length === 0, JSON.stringify(waitScore.scores));
ok('class cents ignore the octave', Math.abs(classCents(hz(72), 60)) < 0.01 && Math.round(classCents(hz(61), 60)) === 100);

// listener
const { listener: clean, result: good } = attempt(perfect);
if (process.env.DEBUG) { console.log(clean.notes.map((n) => `${n.time.toFixed(3)}:${n.hz?.toFixed(0)}:${n.via || ''}:${(n.rise || 0).toFixed(1)}`).join(' ')); console.log(perfect.map((p) => p.time.toFixed(3)).join(' ')); }
ok('listener hears every pluck once', clean.notes.length === 16, `${clean.notes.length} notes`);
ok('onset times within 15 ms', clean.notes.length === 16 && clean.notes.every((note, index) => Math.abs(note.time - perfect[index].time) < 0.015), clean.notes.map((note, index) => Math.round((note.time - (perfect[index]?.time ?? 0)) * 1000)).join(','));
ok('perfect take passes', good.reliable && good.pass && good.scores.accuracy === 1 && good.scores.timing > 0.95 && good.scores.fluency > 0.95, show(good));
ok('perfect take: no complaints', good.feedback.length === 0, show(good));

// wrong notes
const wrong = perfect.map((pluck, index) => index === 9 ? { ...pluck, midi: strings[4] } : pluck);
const { result: wrongResult } = attempt(wrong);
ok('wrong note marked with the string heard', wrongResult.results[9].status === 'wrong' && wrongResult.results[9].playedString === 5, wrongResult.results[9].status);
ok('wrong note feedback names group and string', /group 3 \(3434\), the 2nd note should be string 4; I heard string 5/.test(show(wrongResult)), show(wrongResult));
ok('one wrong note in 16: accuracy 94%, still passes', Math.round(wrongResult.scores.accuracy * 100) === 94 && wrongResult.pass, show(wrongResult));
const many = perfect.map((pluck, index) => index % 4 === 1 ? { ...pluck, midi: strings[5 - (index % 6)] === pluck.midi ? strings[0] : strings[5 - (index % 6)] } : pluck);
const { result: manyResult } = attempt(many);
ok('four wrong notes: fails on accuracy', !manyResult.pass && manyResult.scores.accuracy <= 0.76, show(manyResult));

// octave errors are tolerated
const octave = perfect.map((pluck, index) => index % 3 === 0 ? { ...pluck, octave: 1 } : pluck);
const { result: octaveResult } = attempt(octave);
ok('notes an octave up still count as right', octaveResult.scores.accuracy === 1, show(octaveResult));

// intonation
const flat = perfect.map((pluck) => pluck.midi === strings[3] ? { ...pluck, cents: -28 } : pluck);
const { result: flatResult } = attempt(flat);
ok('flat string reported with tuning advice', /String 4 sounds about 2\d cents flat\. Tighten/.test(show(flatResult)) && flatResult.scores.accuracy === 1, show(flatResult));

// timing: a rushed group
const rushed = perfect.map((pluck, index) => index >= 8 && index < 12 ? { ...pluck, time: pluck.time - 0.11 } : pluck);
const { result: rushedResult } = attempt(rushed);
ok('rushed group named', /rushed group 3 \(3434\)/.test(show(rushedResult)) && rushedResult.scores.timing < good.scores.timing, show(rushedResult));
// a few notes late inside a group
const lateRun = perfect.map((pluck, index) => index >= 4 && index < 7 ? { ...pluck, time: pluck.time + 0.13 } : pluck);
const { result: lateRunResult } = attempt(lateRun);
ok('late notes in a group are pointed out', /dragged group 2 \(2323\) by about \d+ ms|Notes 1–3 of group 2 \(2323\) came late/.test(show(lateRunResult)), show(lateRunResult));
// sloppy timing everywhere
const sloppy = perfect.map((pluck, index) => ({ ...pluck, time: pluck.time + [0.09, -0.08, 0.1, -0.07][index % 4] }));
const { result: sloppyResult } = attempt(sloppy);
ok('uneven timing fails the timing score', sloppyResult.scores.timing < 0.75 && !sloppyResult.pass, show(sloppyResult));

// fluency: hesitation, dragging
const pause = perfect.map((pluck, index) => index >= 12 ? { ...pluck, time: pluck.time + 0.7 } : pluck);
const { result: pauseResult } = attempt(pause);
ok('hesitation found before group 4', /paused about 0\.7 s before group 4/.test(show(pauseResult)) && pauseResult.scores.fluency < 1, show(pauseResult));
const drag = perfect.map((pluck, index) => ({ ...pluck, time: lead + (pluck.time - lead) * 1.14 }));
const { result: dragResult } = attempt(drag);
ok('slowing down is reported as tempo loss', /slowed down by about 1[0-9]%/.test(show(dragResult)) && dragResult.scores.timing > 0.9, show(dragResult));

// stops: missing a whole group
const gap = perfect.filter((pluck, index) => index < 4 || index >= 8);
const { result: gapResult } = attempt(gap);
ok('missed group: notes missing and a stop', gapResult.counts.missed === 4 && /didn't hear 4 notes in group 2/.test(show(gapResult)) && /stopped once/.test(show(gapResult)), show(gapResult));

// restarts: replaying the first two notes in the middle
const restart = [...perfect.slice(0, 6), { time: perfect[6].time, midi: strings[0] }, { time: perfect[7].time, midi: strings[1] }, ...perfect.slice(8)];
const { result: restartResult } = attempt(restart);
ok('replaying earlier notes counts as a restart', restartResult.restarts === 1, show(restartResult));

// latency: everything 150 ms late
const late = perfect.map((pluck) => ({ ...pluck, time: pluck.time + 0.15 }));
const { result: lateUncal } = attempt(late, { calibrated: false });
ok('steady delay suggests measuring delay, timing not punished', /sound delay/.test(show(lateUncal)) && lateUncal.scores.timing > 0.9, show(lateUncal));
const { result: lateCal } = attempt(late, { delay: 0.15 });
ok('with the delay removed it is a clean pass', lateCal.pass && lateCal.feedback.length === 0, show(lateCal));

// clicks in the microphone
const clicks = expected.notes.map((note) => lead + note.time);
const { listener: clickListen, result: clickResult } = attempt(perfect, { clicks });
ok('clicks under the notes do not add notes', clickListen.notes.length === 16 && clickResult.pass, `${clickListen.notes.length} notes · ${show(clickResult)}`);
const someMissing = perfect.filter((pluck, index) => index !== 5 && index !== 13);
const { listener: clickOnly, result: clickOnlyResult } = attempt(someMissing, { clicks });
ok('a click alone is not taken for a note', clickOnly.notes.length === 14 && clickOnlyResult.counts.missed === 2, `${clickOnly.notes.length} notes, missed ${clickOnlyResult.counts.missed}`);

// unreliable signal
const { result: silent } = attempt([]);
ok('silence: unreliable, no score claimed', !silent.reliable && !silent.pass && /heard only 0 of 16/.test(silent.warnings.join(' ')), silent.warnings.join(' '));
const { result: noisy } = attempt(perfect, { noise: 0.8 });
ok('loud noise: says the room is too noisy', !noisy.reliable && /noisy/.test(noisy.warnings.join(' ')), noisy.warnings.join(' '));
const { result: quiet } = attempt(perfect.map((pluck) => ({ ...pluck, amp: 0.01 })), { noise: 0.0005 });
ok('quiet but clean playing still scores', quiet.reliable && quiet.scores.accuracy >= 0.9, show(quiet));

// strummed pairs: two strings together count as one heard note, never as two right notes
const strum = perfect.flatMap((pluck, index) => index === 2 ? [pluck, { ...pluck, midi: strings[4], amp: 0.3 }] : [pluck]);
const { result: strumResult } = attempt(strum);
ok('a strum is judged as one note, not two', strumResult.counts.right <= 16 && strumResult.counts.extra <= 1, show(strumResult));


// fast playing: 2 notes per beat at 120 BPM (250 ms apart), one quieter pluck under ringing strings
const fast = expectedFromPattern('1232 3432 4543 2111', { bpm: 120, subdivision: 2, stringMidis: strings });
const fastPlucks = fast.notes.map((note, index) => ({ time: lead + note.time, midi: note.midi, amp: index === 5 ? 0.08 : 0.18 }));
const fastListen = listen(render(fastPlucks, { seconds: lead + fast.length + 2 }));
const fastResult = scoreAttempt(fast, fastListen.notes.map((note) => ({ ...note, time: note.time - lead })), { calibrated: true, quality: fastListen.quality(lead), stringMidis: strings });
ok('fast notes (250 ms apart) and a soft pluck all heard right', fastResult.pass && fastResult.counts.right === 16, show(fastResult));

// sample rates and chunk sizes
const at44 = new NoteListener(44100);
const buffer44 = (() => { const out = new Float32Array(44100 * 2); for (let i = 0; i < out.length; i += 1) { const t = i / 44100 - 0.5; out[i] = t > 0 ? 0.3 * Math.exp(-t / 0.6) * Math.sin(2 * Math.PI * 196 * t) : 0; } return out; })();
for (let index = 0; index < buffer44.length; index += 333) at44.push(buffer44.subarray(index, index + 333), index / 44100);
ok('44.1 kHz with odd chunks: one G3 at 0.5 s', at44.notes.length === 1 && Math.abs(at44.notes[0].time - 0.5) < 0.012 && Math.abs(classCents(at44.notes[0].hz, 55)) < 10, JSON.stringify(at44.notes.map((note) => [note.time.toFixed(3), note.hz?.toFixed(1)])));

// wait mode
const waitGood = scoreWait(Array.from({ length: 8 }, () => ({ tries: 1, firstTry: true, wait: 0.8 })));
ok('wait mode: clean run passes', waitGood.pass && waitGood.scores.accuracy === 1, JSON.stringify(waitGood.scores));
const waitSlow = scoreWait(Array.from({ length: 8 }, (_, index) => ({ tries: index % 2 ? 2 : 1, firstTry: index % 2 === 0, wait: index % 3 ? 0.9 : 3.2 })));
ok('wait mode: misses and long searches reported', !waitSlow.pass && waitSlow.feedback.length === 2, waitSlow.feedback.map((line) => line.text).join(' | '));

// advancing
const pass = (bpm) => ({ bpm, pass: true, mode: 'timed', scores: { accuracy: 1, timing: 0.9, fluency: 0.9 } });
const fail = (bpm, accuracy = 0.7) => ({ bpm, pass: false, mode: 'timed', scores: { accuracy, timing: 0.9, fluency: 0.9 } });
ok('one lucky pass is not enough', advice([pass(60), fail(60), fail(60, 0.95)], { bpm: 60, goal: 80 }).kind === 'keep');
const ready = advice([pass(60), fail(60, 0.95), pass(60), pass(60)], { bpm: 60, goal: 80 });
ok('three passes in five: suggest +5 BPM', ready.kind === 'faster' && ready.bpm === 65, ready.text);
ok('at the goal: suggest finishing the lesson', advice([pass(80), pass(80), pass(80)], { bpm: 80, goal: 80 }).kind === 'done');
const slower = advice([fail(70), fail(70), fail(70)], { bpm: 70, goal: 90 });
ok('three inaccurate tries: suggest slowing down', slower.kind === 'slower' && slower.bpm === 60, slower.text);
ok('passes at a slower tempo do not count for a faster one', advice([pass(60), pass(60), pass(60)], { bpm: 70, goal: 90 }).kind === 'keep');
ok('wait-mode runs do not unlock tempo', advice([{ ...pass(60), mode: 'wait' }, { ...pass(60), mode: 'wait' }, { ...pass(60), mode: 'wait' }], { bpm: 60, goal: 80 }).kind === 'start');

// delay calibration
const cal = measureDelay([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5], [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5].map((t, i) => ({ time: t + 0.12 + (i % 2 ? 0.01 : -0.01) })));
ok('delay measured from steady plucks', cal.delay && Math.abs(cal.delay - 0.12) < 0.015, JSON.stringify(cal));
const uneven = measureDelay([1, 1.5, 2, 2.5, 3, 3.5], [1.02, 1.7, 2.01, 2.8, 3.0, 3.75].map((time) => ({ time })));
ok('uneven plucks: no delay saved', uneven.delay === null, uneven.reason);

if (process.env.DEBUG2) {
  const { listener, result } = attempt(eval(process.env.DEBUG2), JSON.parse(process.env.OPTS || '{}'));
  console.log(listener.notes.map((n) => `${(n.time - lead).toFixed(3)}:${n.hz?.toFixed(0)}:${n.clarity.toFixed(2)}:${(n.rise || 0).toFixed(1)}`).join(' '));
  console.log(result.results.map((r) => r.status[0]).join(''));
  if (process.env.AT) { const at = Number(process.env.AT) + lead; const h0 = Math.round((at - 0.04) * listener.rate / listener.hop); for (let h = h0; h < h0 + 16; h += 1) console.log(h, (h * listener.hop / listener.rate - lead).toFixed(3), listener.levels[h].toFixed(4), listener.flux[h].toFixed(2)); }
}
if (process.env.DEBUG3) { console.log(fastListen.notes.map((n) => `${(n.time - lead).toFixed(3)}:${n.hz?.toFixed(0)}:${n.clarity.toFixed(2)}:${n.fresh.toFixed(2)}`).join(' ')); console.log(fastResult.results.map((r) => r.status[0]).join(''), fastResult.warnings); }
if (process.env.AT3) { const l = fastListen; const at = Number(process.env.AT3) + lead; const h0 = Math.round((at - 0.04) * l.rate / l.hop); for (let h = h0; h < h0 + 14; h += 1) console.log(h, (h * l.hop / l.rate - lead).toFixed(3), l.levels[h].toFixed(4), l.flux[h].toFixed(2), l.noise.toFixed(4)); }
console.log(`\n${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
