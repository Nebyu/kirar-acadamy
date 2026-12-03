// Play-along check: the learner plays a lesson exercise or a mezmur on a real krar after
// a count-in; the microphone is analysed on this device (evaluate.mjs) and the attempt is
// graded for accuracy, timing and fluency with specific feedback. Attempts are kept per
// lesson in this browser so advancing rests on several passes, not one lucky take.
//
// Three modes share one listener:
//   timed      count-in, then a moving cursor; graded on notes, timing and flow
//   wait       untimed: shows one note and waits until it is heard (learning a passage)
//   calibrate  eight clicks; the learner plucks with each to measure the sound delay
//
// Nothing is recorded or uploaded: samples are analysed in memory and dropped.

import { NoteListener, PASS, advice, classCents, measureDelay, scoreAttempt, scoreWait } from './evaluate.mjs';
import { enableSound, ensureClickLevel, playClick, stopNotes } from './sound.mjs';
import { evaluations, playerPrefs, saveEvaluation, savePlayerPrefs } from './store.mjs';

let ui;
let target = null; // the lesson or mezmur shown: { key, title, build, ... }
let session = null;
const lastResult = new Map(); // key -> { mode, result, bpm, expected }
const byId = (id) => document.getElementById(id);
const pct = (value) => `${Math.round(value * 100)}%`;
const COUNT_IN = 4;
const PRE_ROLL = 0.35; // seconds of room sound before the count-in, for the noise floor

export function initPlayAlong(helpers) { ui = helpers; }
const view = () => byId('playalong');
// The part picked on screen, if the panel on screen is this target's (while a page is
// being rebuilt, the old page's panel is still in the document).
const currentPart = (next) => (view()?.dataset.key === next.key && byId('eval-part')?.value) || next.part || 'all';
export const playAlongActive = () => Boolean(session);

// ---------------------------------------------------------------------------
// Microphone capture in the app's own audio context, so clicks and heard notes share
// one clock. An AudioWorklet taps the samples; ScriptProcessor is the fallback.
// ---------------------------------------------------------------------------
const TAP = `class KrarTap extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(1024); this.count = 0; this.time = 0; }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      if (this.count + channel.length > this.buffer.length) { this.port.postMessage({ time: this.time, data: this.buffer.slice(0, this.count) }); this.count = 0; }
      if (!this.count) this.time = currentTime;
      this.buffer.set(channel, this.count); this.count += channel.length;
    }
    return true;
  }
}
registerProcessor('krar-tap', KrarTap);`;
const tapLoaded = new WeakSet();

async function openMicrophone(context, onSamples) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('This browser cannot use the microphone.'), { name: 'NotSupported' });
  let previousType;
  try { if (navigator.audioSession) { previousType = navigator.audioSession.type; navigator.audioSession.type = 'play-and-record'; } } catch {}
  const restore = () => { try { if (navigator.audioSession && previousType) navigator.audioSession.type = previousType; } catch {} };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch (error) { restore(); throw error; }
  if (context.state !== 'running') await context.resume().catch(() => {});
  const source = context.createMediaStreamSource(stream);
  const sink = context.createGain();
  sink.gain.value = 0;
  sink.connect(context.destination);
  let node;
  if (context.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    try {
      if (!tapLoaded.has(context)) {
        const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
        await context.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        tapLoaded.add(context);
      }
      node = new AudioWorkletNode(context, 'krar-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      node.port.onmessage = (event) => onSamples(event.data.data, event.data.time);
    } catch { node = undefined; }
  }
  if (!node) {
    node = context.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = (event) => { const data = event.inputBuffer.getChannelData(0); onSamples(new Float32Array(data), event.playbackTime - data.length / context.sampleRate); };
  }
  source.connect(node);
  node.connect(sink);
  return () => {
    try { source.disconnect(); node.disconnect(); sink.disconnect(); } catch {}
    if (node.port) node.port.onmessage = null; else node.onaudioprocess = null;
    stream.getTracks().forEach((track) => track.stop());
    restore();
  };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
const delaySetting = () => { const value = Number(playerPrefs().delayMs); return Number.isFinite(value) && playerPrefs().delayMs !== undefined && playerPrefs().delayMs !== null ? value / 1000 : null; };

async function begin(kind) {
  if (session) { stop('Stopped.'); return; }
  if (!target) return;
  const plan = kind === 'calibrate' ? null : target.build(currentPart(target));
  if (plan && !plan.expected.notes.length) { setStatus('This exercise has no notes to check.'); return; }
  target.beforeStart?.();
  const context = await enableSound();
  if (!context) { setStatus('Sound could not start. Tap again.'); return; }
  const guide = playerPrefs().evalGuide || 'count';
  const beat = kind === 'calibrate' ? 60 / 90 : plan.expected.beat;
  const start = context.currentTime + PRE_ROLL + 0.15;
  const zero = kind === 'wait' ? start : start + COUNT_IN * beat; // context time of expected t = 0
  const clicks = [];
  if (kind === 'calibrate') for (let index = 0; index < 8; index += 1) clicks.push(start + 0.6 + index * beat);
  else if (kind === 'timed') {
    for (let index = 0; index < COUNT_IN; index += 1) clicks.push(start + index * beat);
    if (guide === 'clicks') for (const time of plan.clickTimes(plan.expected)) clicks.push(zero + time);
  }
  const listener = new NoteListener(context.sampleRate, { clicks, range: plan ? plan.range : [40, 96] });
  const run = { kind, key: target.key, context, listener, plan, start, zero, clicks, beat, guide, delay: delaySetting(), steps: [], waitIndex: 0, waitTries: 0, waitSince: 0, judged: -1, seen: 0 };
  session = run;
  setRunning(true);
  setStatus('Allow the microphone, then get ready…');
  try {
    run.close = await openMicrophone(context, (data, time) => { if (session === run) listener.push(data, time); });
  } catch (error) {
    session = null;
    setRunning(false);
    setStatus(error?.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it for this site in your browser settings, then try again.' : `The microphone could not start${error?.message ? `: ${error.message}` : ''}.`);
    return;
  }
  if (session !== run) { run.close?.(); return; }
  // The microphone may take a moment; keep the plan if there is still time, else shift it.
  const late = context.currentTime + 0.1 - run.start;
  if (late > 0) {
    run.start += late; run.zero += late;
    run.clicks.forEach((value, index) => { run.clicks[index] = value + late; });
  }
  try {
    ensureClickLevel();
    run.clicks.forEach((time, index) => playClick(time, kind === 'calibrate' ? false : index < COUNT_IN ? index === 0 : (time - run.zero) % (beat * 4) < 0.01));
  } catch {}
  if (kind === 'wait') { run.waitSince = run.zero; showWaitTarget(run); }
  // Timeline for tests and tools: audio-clock time of the first expected note, the clicks
  // and the expected notes.
  document.dispatchEvent(new CustomEvent('krar-playalong', { detail: { kind, zero: run.zero, clicks: [...run.clicks], notes: plan ? plan.expected.notes.map((note) => ({ time: note.time, midi: note.midi, string: note.string })) : [] } }));
  target.onStart?.(run);
  run.frame = requestAnimationFrame(() => tick(run));
}

function stop(message) {
  const run = session;
  if (!run) return;
  session = null;
  cancelAnimationFrame(run.frame);
  run.close?.();
  stopNotes();
  clearCursor();
  target?.onStop?.();
  setRunning(false);
  if (message) setStatus(message);
}

export function stopPlayAlong() { if (session) stop('Stopped.'); }

function tick(run) {
  if (session !== run) return;
  const now = run.context.currentTime;
  const level = run.listener.levels.at(-1) || 0;
  const meter = byId('eval-level');
  if (meter) meter.style.setProperty('--fill', `${Math.round(Math.max(0, Math.min(1, (20 * Math.log10(level + 1e-9) + 60) / 50)) * 100)}%`);
  if (run.kind === 'calibrate') tickCalibrate(run, now);
  else if (run.kind === 'wait') tickWait(run, now);
  else tickTimed(run, now);
  if (session === run) run.frame = requestAnimationFrame(() => tick(run));
}

// Timed: count-in, a cursor on the expected note, live colouring as notes are judged.
function tickTimed(run, now) {
  const { expected } = run.plan;
  const elapsed = now - run.zero;
  if (elapsed < 0) {
    const beat = Math.floor((now - run.start) / run.beat) + 1;
    setStatus(beat >= 1 ? `Count-in ${Math.min(COUNT_IN, beat)} of ${COUNT_IN}… start on the next beat` : 'Get ready…');
  } else {
    const index = expected.notes.findIndex((note, i) => elapsed >= note.time - 0.05 && elapsed < (expected.notes[i + 1]?.time ?? note.time + run.beat) - 0.05);
    setCursor(index);
    setStatus(index >= 0 ? `Play string ${expected.notes[index].string} · ${expected.notes[index].where}` : 'Let the last note ring…');
    // Live judging every ~0.25 s of notes whose window has passed.
    if (run.listener.notes.length !== run.seen || Math.floor(elapsed * 4) !== run.judged) {
      run.seen = run.listener.notes.length; run.judged = Math.floor(elapsed * 4);
      const done = { ...expected, notes: expected.notes.filter((note) => note.time < elapsed - 0.35) };
      if (done.notes.length) {
        const partial = scoreAttempt(done, heardNotes(run), { stringMidis: run.plan.stringMidis });
        paintNotes(partial.results, true);
      }
    }
  }
  if (elapsed > expected.length + Math.max(1.2, 2 * run.beat)) finishTimed(run);
}

const heardNotes = (run) => run.listener.notes.map((note) => ({ ...note, time: note.time - run.zero - (run.delay ?? estimateDelay(run.context)) }));
const estimateDelay = (context) => (context.outputLatency || 0) + (context.baseLatency || 0);

function finishTimed(run) {
  const { plan } = run;
  const result = scoreAttempt(plan.expected, heardNotes(run), { calibrated: run.delay !== null, quality: run.listener.quality(run.zero - COUNT_IN * run.beat), stringMidis: plan.stringMidis });
  stop();
  const record = { at: new Date().toISOString(), mode: 'timed', bpm: plan.bpm, part: plan.part, pass: result.pass, scores: { accuracy: round(result.scores.accuracy), timing: round(result.scores.timing), fluency: round(result.scores.fluency) } };
  if (result.reliable) saveEvaluation(run.key, record);
  lastResult.set(run.key, { mode: 'timed', result, bpm: plan.bpm, part: plan.part, expected: plan.expected });
  refreshPanel();
  setStatus(result.reliable ? (result.pass ? `Passed at ${plan.bpm} BPM.` : 'Done. See what to work on below.') : 'I could not judge this take; see why below.');
  target?.onResult?.(result);
  byId('eval-result')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
const round = (value) => Math.round(value * 100) / 100;

// Wait: show one note and wait until its pitch class is heard.
function showWaitTarget(run) {
  const note = run.plan.expected.notes[run.waitIndex];
  setCursor(run.waitIndex);
  if (note) setStatus(`Play string ${note.string}${run.plan.names ? ` (${run.plan.names[note.string - 1]})` : ''} · note ${run.waitIndex + 1} of ${run.plan.expected.notes.length}`);
}

function tickWait(run, now) {
  const notes = run.listener.notes;
  while (run.seen < notes.length) {
    const heard = notes[run.seen++];
    if (!heard.hz || heard.time < run.zero) continue;
    const note = run.plan.expected.notes[run.waitIndex];
    if (Math.abs(classCents(heard.hz, note.midi)) <= 50) {
      run.steps.push({ tries: run.waitTries + 1, firstTry: run.waitTries === 0, wait: heard.time - run.waitSince });
      paintOne(run.waitIndex, run.waitTries === 0 ? 'right' : 'retried');
      run.waitIndex += 1; run.waitTries = 0; run.waitSince = heard.time;
      if (run.waitIndex >= run.plan.expected.notes.length) { finishWait(run); return; }
      showWaitTarget(run);
    } else {
      run.waitTries += 1;
      flashWrong(run.waitIndex);
    }
  }
  if (now - run.waitSince > 30) stop('Stopped after 30 seconds without the next note. Start again when ready.');
}

function finishWait(run) {
  const result = scoreWait(run.steps);
  const { plan } = run;
  stop();
  saveEvaluation(run.key, { at: new Date().toISOString(), mode: 'wait', bpm: plan.bpm, part: plan.part, pass: result.pass, scores: { accuracy: round(result.scores.accuracy), fluency: round(result.scores.fluency) } });
  lastResult.set(run.key, { mode: 'wait', result, bpm: plan.bpm, part: plan.part, expected: plan.expected, steps: run.steps });
  refreshPanel();
  setStatus('Finished. Your result is below.');
}

// Calibrate: eight clicks at 90 BPM; the learner plucks any string with each click.
function tickCalibrate(run, now) {
  const index = run.clicks.findIndex((time) => now < time + 0.3);
  setStatus(now < run.clicks[0] - 0.5 ? 'Get ready to pluck any string with each click…' : index >= 0 ? `Pluck with each click · ${Math.min(8, Math.max(1, index + 1))} of 8` : 'Measuring…');
  if (now > run.clicks.at(-1) + 0.8) {
    const heard = run.listener.notes.filter((note) => note.hz).map((note) => ({ time: note.time }));
    const { delay, reason } = measureDelay(run.clicks, heard);
    stop();
    if (delay === null) { setStatus(`Delay not measured. ${reason}`); return; }
    savePlayerPrefs({ delayMs: Math.round(delay * 1000) });
    refreshPanel();
    setStatus(`Sound delay measured: ${Math.round(delay * 1000)} ms. It is taken off every play-along check on this device.`);
  }
}

// ---------------------------------------------------------------------------
// Panel markup
// ---------------------------------------------------------------------------
// target: { key, title, parts?: [{ id, name }], strip?: boolean, build(part) -> plan,
//   goal?: bpm, setTempo?(bpm), beforeStart?(), onStart?(run), onStop?(), noteElement?(index) }
// plan: { expected, bpm, part, stringMidis, names?, range, where(note), clickTimes(expected) }
export function playAlongPanel(next) {
  if (target?.key !== next.key && session) stop();
  target = next;
  const prefs = playerPrefs();
  const running = Boolean(session && session.key === next.key);
  const delay = delaySetting();
  return `<section class="panel padded playalong${next.compact ? ' compact' : ''}" id="playalong" data-key="${ui.safe(next.key)}">
    <div class="section-label">${ui.box('wave', 'green-box')}<div><p class="eyebrow">PLAY-ALONG CHECK · ON THIS DEVICE</p><h2>How did I play?</h2></div></div>
    <p class="quiet">Play ${next.noun || 'the exercise'} on your krar after a ${COUNT_IN}-beat count-in. The app listens and grades the notes first, then the timing, then the flow. Nothing is recorded or sent. Pass ${'3 of 5'} tries to move up a tempo.</p>
    <div class="settings playalong-settings">
      ${next.parts ? `<label>Play<select id="eval-part">${next.parts.map((part) => `<option value="${part.id}"${next.part === part.id ? ' selected' : ''}>${ui.safe(part.name)}</option>`).join('')}</select></label>` : ''}
      <label>Guide<select id="eval-guide"><option value="count"${prefs.evalGuide !== 'clicks' ? ' selected' : ''}>Count-in only</option><option value="clicks"${prefs.evalGuide === 'clicks' ? ' selected' : ''}>${next.clickLabel || 'Click every beat'}</option></select></label>
      <p class="quiet small eval-delay">Sound delay: <span id="eval-delay-value">${delay === null ? 'not measured' : `${Math.round(delay * 1000)} ms`}</span> · <button type="button" class="text-button" data-action="eval-calibrate">${delay === null ? 'Measure delay' : 'Measure again'}</button></p>
    </div>
    <div class="actions eval-actions">
      <button type="button" class="button ${running && session.kind === 'timed' ? 'button-outline' : 'button-primary'}" data-action="eval-start"${running && session.kind !== 'timed' ? ' disabled' : ''}>${running && session.kind === 'timed' ? `${ui.icon('stop', 16)} Stop` : `${ui.icon('play', 16)} Start play-along`}</button>
      <button type="button" class="button button-outline" data-action="eval-wait"${running && session.kind !== 'wait' ? ' disabled' : ''}>${running && session.kind === 'wait' ? `${ui.icon('stop', 16)} Stop` : 'Wait for me'}</button>
    </div>
    <div class="eval-live${running ? '' : ' idle'}" id="eval-live"><div class="meter eval-level" aria-hidden="true"><span id="eval-level" style="--fill:0%"></span></div><p class="eval-status" id="eval-status" aria-live="polite">${running ? 'Listening…' : '“Wait for me” shows one note at a time and waits until you play it, for learning a passage before playing it in time.'}</p></div>
    ${next.strip === false ? '' : `<div class="eval-strip" id="eval-strip" aria-label="Notes to play">${stripMarkup(next)}</div>`}
    <div id="eval-result">${resultMarkup(next.key)}</div>
    <div id="eval-history">${historyMarkup(next)}</div>
  </section>`;
}

function stripMarkup(next) {
  let plan;
  try { plan = next.build(currentPart(next)); } catch { return ''; }
  const groups = new Map();
  plan.expected.notes.forEach((note, index) => { const list = groups.get(note.group) || []; list.push(`<span class="eval-note" data-i="${index}">${note.string}</span>`); groups.set(note.group, list); });
  return [...groups.values()].map((list) => `<span class="eval-group">${list.join('')}</span>`).join('');
}

function resultMarkup(key) {
  const last = lastResult.get(key);
  if (!last) return '';
  const { result, mode, bpm } = last;
  if (!result.reliable) {
    return `<div class="eval-card unsure"><p class="eval-verdict">${ui.icon('volume', 18)} Couldn't judge this take</p><ul class="eval-warnings">${result.warnings.map((line) => `<li>${ui.safe(line)}</li>`).join('')}</ul><p class="quiet small">Nothing was saved. Scores only count when the microphone hears clearly.</p></div>`;
  }
  const rows = mode === 'wait'
    ? [['Accuracy', 'right first try', result.scores.accuracy, PASS.accuracy], ['Flow', 'finding the next string', result.scores.fluency, PASS.fluency]]
    : [['Accuracy', 'right notes', result.scores.accuracy, PASS.accuracy], ['Timing', 'even, on the pulse', result.scores.timing, PASS.timing], ['Fluency', 'no stops, steady tempo', result.scores.fluency, PASS.fluency]];
  const counts = mode === 'timed' ? `<p class="quiet small">${result.counts.right} right · ${result.counts.wrong} wrong · ${result.counts.missed} missed${result.counts.unclear ? ` · ${result.counts.unclear} unclear` : ''} of ${result.counts.expected} notes${result.counts.extra ? ` · ${result.counts.extra} extra` : ''}</p>` : '';
  const verdict = mode === 'wait'
    ? (result.pass ? `${ui.icon('check', 18)} Learned · now try it in time` : 'Keep learning it note by note')
    : (result.pass ? `${ui.icon('check', 18)} Passed at ${bpm} BPM` : `Not yet at ${bpm} BPM`);
  return `<div class="eval-card ${result.pass ? 'pass' : 'fail'}">
    <p class="eval-verdict">${verdict}</p>
    <div class="eval-scores">${rows.map(([label, hint, value, needed]) => `<div class="eval-score${value >= needed ? ' ok' : ''}"><span><strong>${label}</strong><small>${hint}</small></span><div class="meter" role="meter" aria-label="${label}" aria-valuenow="${Math.round(value * 100)}" aria-valuemin="0" aria-valuemax="100"><span style="--fill:${Math.round(value * 100)}%"></span><i style="--at:${Math.round(needed * 100)}%" title="Pass mark ${Math.round(needed * 100)}%"></i></div><b>${pct(value)}</b></div>`).join('')}</div>
    ${counts}
    ${result.feedback.length ? `<p class="eyebrow">WHAT TO WORK ON</p><ol class="eval-feedback">${result.feedback.map((line) => `<li class="kind-${line.kind}">${ui.safe(line.text)}</li>`).join('')}</ol>` : mode === 'timed' ? '<p class="eval-clean">Clean take: every note right, even and steady.</p>' : ''}
    ${result.warnings?.length ? `<ul class="eval-warnings">${result.warnings.map((line) => `<li>${ui.safe(line)}</li>`).join('')}</ul>` : ''}
    ${mode === 'timed' ? '<p class="quiet small eval-legend"><span class="eval-note right">1</span> right <span class="eval-note wrong">1</span> wrong <span class="eval-note missed">1</span> missed <span class="eval-note right early">1</span> early <span class="eval-note right late">1</span> late</p>' : ''}
  </div>`;
}

function historyMarkup(next) {
  const history = evaluations(next.key);
  const plan = (() => { try { return next.build(currentPart(next)); } catch { return null; } })();
  const bpm = plan?.bpm;
  const tip = bpm ? advice(history.filter((item) => (item.part || 'all') === (plan.part || 'all')), { bpm, goal: next.goal }) : null;
  const rows = history.slice(0, 5).map((item) => `<li class="${item.pass ? 'pass' : ''}"><span>${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(item.at))}</span><span>${item.mode === 'wait' ? 'Wait mode' : `${item.bpm} BPM`}${item.part && item.part !== 'all' && next.parts ? ` · ${ui.safe(next.parts.find((part) => part.id === item.part)?.name || '')}` : ''}</span><span class="eval-mini">A ${pct(item.scores.accuracy)}${item.scores.timing !== undefined ? ` · T ${pct(item.scores.timing)}` : ''} · F ${pct(item.scores.fluency)}</span><span class="eval-mark" aria-label="${item.pass ? 'passed' : 'not passed'}">${item.pass ? '✓' : '·'}</span></li>`).join('');
  const button = tip?.bpm && next.setTempo ? `<button type="button" class="button button-outline small-button" data-action="eval-tempo" data-id="${tip.bpm}">Set ${tip.bpm} BPM</button>` : '';
  return `<div class="eval-history">${tip ? `<p class="eval-advice ${tip.kind}">${ui.safe(tip.text)} ${button}</p>` : ''}${rows ? `<p class="eyebrow">YOUR LAST TRIES</p><ol class="eval-tries">${rows}</ol>` : ''}</div>`;
}

function refreshPanel() {
  if (!target) return;
  const result = byId('eval-result');
  if (result) result.innerHTML = resultMarkup(target.key);
  const history = byId('eval-history');
  if (history) history.innerHTML = historyMarkup(target);
  // Update text in place: replacing the button could swallow a tap that blurred a field.
  const value = delaySetting();
  const delayText = byId('eval-delay-value');
  if (delayText) delayText.textContent = value === null ? 'not measured' : `${Math.round(value * 1000)} ms`;
  const measure = view()?.querySelector('[data-action="eval-calibrate"]');
  if (measure) measure.textContent = value === null ? 'Measure delay' : 'Measure again';
  const last = lastResult.get(target.key);
  if (last?.mode === 'timed' && last.result.reliable) paintNotes(last.result.results, false);
  if (last?.mode === 'wait') last.steps.forEach((step, index) => paintOne(index, step.firstTry ? 'right' : 'retried'));
}

function setRunning(running) {
  const panel = view();
  if (!panel) return;
  const kind = session?.kind;
  const start = panel.querySelector('[data-action="eval-start"]');
  const wait = panel.querySelector('[data-action="eval-wait"]');
  if (start) { start.innerHTML = running && kind === 'timed' ? `${ui.icon('stop', 16)} Stop` : `${ui.icon('play', 16)} Start play-along`; start.className = `button ${running && kind === 'timed' ? 'button-outline' : 'button-primary'}`; start.disabled = running && kind !== 'timed'; }
  if (wait) { wait.innerHTML = running && kind === 'wait' ? `${ui.icon('stop', 16)} Stop` : 'Wait for me'; wait.disabled = running && kind !== 'wait'; }
  panel.querySelectorAll('#eval-part, #eval-guide').forEach((input) => { input.disabled = running; });
  byId('eval-live')?.classList.toggle('idle', !running);
  if (running) { byId('eval-result') && (byId('eval-result').innerHTML = ''); clearPaint(); }
}

function setStatus(text) { const status = byId('eval-status'); if (status) status.textContent = text; }

// Note elements: the panel's own strip, or (for a mezmur) the notes of the score itself.
const noteElements = (index) => {
  const own = byId('eval-strip')?.querySelector(`[data-i="${index}"]`);
  if (own) return [own];
  return target?.noteElements?.(index) || [];
};
let cursor = -1;
function setCursor(index) {
  if (index === cursor) return;
  noteElements(cursor).forEach((element) => element.classList.remove('eval-now'));
  cursor = index;
  const elements = noteElements(index);
  elements.forEach((element) => element.classList.add('eval-now'));
  const element = elements[0];
  if (element && target?.follow) {
    const rect = element.getBoundingClientRect();
    if (rect.top < 80 || rect.bottom > innerHeight - 140) element.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
function clearCursor() { setCursor(-1); }
const PAINT = ['right', 'wrong', 'missed', 'unclear', 'early', 'late', 'retried', 'eval-flash'];
function clearPaint() {
  document.querySelectorAll('.eval-mark-note').forEach((element) => element.classList.remove('eval-mark-note', ...PAINT));
}
function paintOne(index, ...classes) {
  noteElements(index).forEach((element) => { element.classList.remove(...PAINT); element.classList.add('eval-mark-note', ...classes); });
}
function paintNotes(results, live) {
  for (const result of results) {
    const classes = [result.status];
    if (result.timing && result.timing !== 'even' && result.status === 'right') classes.push(result.timing);
    if (live && result.status === 'missed') continue;
    paintOne(result.index, ...classes);
  }
}
function flashWrong(index) {
  noteElements(index).forEach((element) => { element.classList.remove('eval-flash'); void element.offsetWidth; element.classList.add('eval-mark-note', 'eval-flash'); });
}

// ---------------------------------------------------------------------------
// Events from the app
// ---------------------------------------------------------------------------
export function playAlongAction(action, id) {
  if (action === 'eval-start') { if (session?.kind === 'timed') stop('Stopped. Nothing was scored.'); else begin('timed'); return true; }
  if (action === 'eval-wait') { if (session?.kind === 'wait') stop('Stopped.'); else begin('wait'); return true; }
  if (action === 'eval-calibrate') { if (!session) begin('calibrate'); return true; }
  if (action === 'eval-tempo') { target?.setTempo?.(Number(id)); refreshPanel(); return true; }
  return false;
}

export function playAlongChange(input) {
  if (input.id === 'eval-guide') { savePlayerPrefs({ evalGuide: input.value }); return true; }
  if (input.id === 'eval-part') {
    if (target) {
      target.part = input.value;
      const strip = byId('eval-strip');
      if (strip) strip.innerHTML = stripMarkup(target);
      lastResult.delete(target.key);
      refreshPanel();
    }
    return true;
  }
  return false;
}

// Something else on the page changed the tempo or key: refresh the advice and strip.
export function refreshPlayAlong() {
  if (!target || session) return;
  const strip = byId('eval-strip');
  if (strip) strip.innerHTML = stripMarkup(target);
  refreshPanel();
}
