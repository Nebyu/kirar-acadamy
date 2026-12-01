let context;
let clickGain;
let startup;
let initialized = false;
let sessionMode = 'not requested';
let lastError;
const voices = new Map();
export const soundEvents = new EventTarget();

export const noteNames = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const pitchClass = (midi) => noteNames[midi % 12];
export const noteName = (midi) => `${pitchClass(midi)}${Math.floor(midi / 12) - 1}`;
export const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

let silentAudio;
let silentUrl;

export const audioContext = () => context;

// iOS < 17 routes Web Audio through the ringer channel, so the Silent switch mutes it.
// Playing a looping silent <audio> element after a tap moves the page to the media channel.
// iOS 17+ exposes navigator.audioSession, which selectPlaybackSession() uses instead.
function silentWavUrl() {
  if (silentUrl) return silentUrl;
  const samples = 4000;
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const text = (offset, value) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, samples, true);
  for (let index = 0; index < samples; index += 1) view.setUint8(44 + index, 128);
  silentUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  return silentUrl;
}

function unlockMediaChannel() {
  if (navigator.audioSession) return;
  const appleTouch = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!appleTouch) return;
  try {
    if (!silentAudio) {
      silentAudio = document.createElement('audio');
      silentAudio.setAttribute('playsinline', '');
      silentAudio.setAttribute('x-webkit-airplay', 'deny');
      silentAudio.loop = true;
      silentAudio.preload = 'auto';
      silentAudio.src = silentWavUrl();
    }
    if (silentAudio.paused) silentAudio.play().catch(() => {});
  } catch {}
}

// Call synchronously from a trusted pointer/touch/key event. Safari only honours
// AudioContext creation and resume() inside the gesture's own call stack.
export function unlockAudio() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    selectPlaybackSession();
    unlockMediaChannel();
    if (!context || context.state === 'closed') {
      context = new Audio({ latencyHint: 'interactive' });
      clickGain = undefined;
      initialized = false;
      watchContext(context);
    }
    if (context.state !== 'running') {
      context.resume().catch(() => {});
      const primer = context.createBufferSource();
      primer.buffer = context.createBuffer(1, 1, context.sampleRate);
      primer.connect(context.destination);
      primer.start(0);
      primer.onended = () => primer.disconnect();
    }
  } catch {}
}

// Pause audio when the app is hidden without destroying the context. Closing and
// recreating contexts repeatedly is what leaves iOS PWAs silent after a few switches.
export function suspendSound() {
  stopNotes();
  if (silentAudio && !silentAudio.paused) silentAudio.pause();
  if (context && context.state === 'running') context.suspend().catch(() => {});
}

function watchContext(created) {
  created.addEventListener('statechange', () => {
    if (created !== context) return;
    if (initialized && created.state !== 'running') {
      initialized = false;
      stopNotes();
      soundEvents.dispatchEvent(new Event('interruption'));
    }
    publishStatus();
  });
}

export function soundStatus() {
  return { state: context?.state ?? 'not created', initialized, starting: Boolean(startup), sessionMode, lastError };
}

function publishStatus() {
  soundEvents.dispatchEvent(new Event('change'));
}

function selectPlaybackSession() {
  try {
    const session = navigator.audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
    sessionMode = session?.type ?? 'unavailable';
  } catch {
    sessionMode = 'playback request failed';
  }
}

function primeAudio(audio) {
  const primer = audio.createBufferSource();
  primer.buffer = audio.createBuffer(1, 128, audio.sampleRate);
  primer.connect(audio.destination);
  const needsResume = audio.state !== 'running';
  let cancel;
  let timeout;
  const ready = new Promise((resolve, reject) => {
    cancel = reject;
    timeout = setTimeout(() => reject(new Error(`Audio startup timed out (${audio.state}).`)), 2000);
    const rendered = new Promise((finish) => { primer.onended = finish; });
    primer.start();
    Promise.all([rendered, needsResume ? audio.resume() : undefined]).then(resolve, reject);
  }).finally(() => {
    clearTimeout(timeout);
    primer.onended = null;
    primer.disconnect();
  });
  return { ready, cancel };
}

export async function enableSound() {
  if (startup) return startup.promise;
  lastError = undefined;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error('This browser does not support Web Audio.');
    selectPlaybackSession();
    unlockMediaChannel();
    if (!context || context.state === 'closed') {
      context = new Audio({ latencyHint: 'interactive' });
      clickGain = undefined;
      initialized = false;
      watchContext(context);
    }
    const audio = context;
    if (initialized && audio.state === 'running') {
      publishStatus();
      return audio;
    }
    const { ready, cancel } = primeAudio(audio);
    startup = { cancel, promise: ready.then(() => {
      if (audio !== context) return null;
      if (audio.state !== 'running') throw new Error(`Audio did not start (${audio.state}).`);
      startup = undefined;
      initialized = true;
      publishStatus();
      return audio;
    }).catch((error) => {
      if (audio === context) reportSoundError(error, 'initialization');
      return null;
    }) };
    publishStatus();
    return startup.promise;
  } catch (error) {
    reportSoundError(error, 'initialization');
    return null;
  }
}

export function releaseSound() {
  const audio = context;
  context = undefined;
  clickGain = undefined;
  initialized = false;
  startup?.cancel(new Error('Audio startup was canceled.'));
  startup = undefined;
  stopNotes();
  if (silentAudio && !silentAudio.paused) silentAudio.pause();
  if (audio && audio.state !== 'closed') audio.close().catch(() => {});
  publishStatus();
}

export function reportSoundError(error, phase = 'playback') {
  lastError = { phase, message: error?.message || error?.name || 'Unknown audio error.' };
  releaseSound();
}

function playTone(hz, start, amplitude, attack, decay, end, destination) {
  if (context?.state !== 'running') throw new Error(`Audio playback is not running (${context?.state ?? 'no context'}).`);
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = hz;
  oscillator.connect(gain);
  gain.connect(destination);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(amplitude, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
  voices.set(oscillator, gain);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); voices.delete(oscillator); };
  oscillator.start(start);
  oscillator.stop(start + end);
}

export function playNote(midi, { instrument = 'krar', duration = 0.72, start = context?.currentTime, level = 1 } = {}) {
  const partials = instrument === 'piano' ? [[1, 0.18, 1], [2.002, 0.055, 0.63], [3.01, 0.025, 0.43], [4.02, 0.01, 0.25]] : [[1, 0.19, 1], [2, 0.085, 0.58], [3.006, 0.036, 0.46], [4.013, 0.027, 0.28], [5.02, 0.016, 0.19]];
  for (const [ratio, amplitude, decay] of partials) {
    playTone(frequency(midi) * ratio, start, amplitude * level, 0.007, Math.max(0.027, duration * decay), duration + 0.015, context?.destination);
  }
}

export function playTestTone() {
  const start = context?.currentTime;
  playTone(660, start, 0.26, 0.012, 0.36, 0.38, context?.destination);
  return start + 0.38;
}

export function setClickLevel(level) {
  if (!context) return;
  if (!clickGain) {
    clickGain = context.createGain();
    clickGain.connect(context.destination);
  }
  clickGain.gain.value = level;
}

// Count-ins use the metronome's click bus; create it at the default level only if the
// metronome has not set one yet, so the learner's own click volume is kept.
export function ensureClickLevel(level = 0.75) {
  if (context && !clickGain) setClickLevel(level);
}

export function playClick(start, accented) {
  playTone(accented ? 1570 : 1070, start, accented ? 0.45 : 0.32, 0.001, accented ? 0.065 : 0.045, 0.07, clickGain);
  playTone(accented ? 3360 : 2390, start, accented ? 0.18 : 0.14, 0.001, 0.019, 0.024, clickGain);
}

export function stopNotes() {
  for (const [voice, gain] of voices) {
    voice.onended = null;
    try { voice.stop(); } catch {}
    voice.disconnect();
    gain.disconnect();
  }
  voices.clear();
}
