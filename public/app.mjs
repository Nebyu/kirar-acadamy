import { lessons, qenetLetters, routine, tunings } from './catalog.mjs';
import { enableSound, frequency, noteName, noteNames, pitchClass, playClick, playNote, playTestTone, reportSoundError, setClickLevel, soundEvents, soundStatus, stopNotes, suspendSound, unlockAudio } from './sound.mjs';
import { lessonLines, lessonMove } from './lesson-links.mjs';
import { centsZone, midiFromHz, nearestString, startTuner, stopTuner, tunerActive } from './tuner.mjs';
import { armLine, enterSong, findEntry, libraryData, libraryState, handleAction as mezmurAction, handleChange as mezmurChange, handleInput as mezmurInput, historyMarkup, initMezmur, keyboard as mezmurKeyboard, leaveSong, libraryView, loadLibrary, songView, stopMelody } from './mezmur.mjs';
import { expectedFromPattern } from './evaluate.mjs';
import { initPlayAlong, playAlongAction, playAlongChange, playAlongPanel, refreshPlayAlong, stopPlayAlong } from './playalong.mjs';
import { lastVisits, lessonMarks, loadEntries, mergeEntries, mezmurHistory, mezmurPracticeDays, recordVisit, saveEntries, saveLessonMarks, storageAvailable } from './store.mjs';

const icons = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  book: '<path d="M12 6v15m-9-3V4h4a5 5 0 0 1 5 2 5 5 0 0 1 5-2h4v14h-4a5 5 0 0 0-5 3 5 5 0 0 0-5-3Z"/>',
  sliders: '<path d="M5 3v4m0 4v10m7-18v10m0 4v4m7-18v4m0 4v10M2 7h6m1 10h6m1-10h6"/>',
  music: '<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="6" cy="17.5" rx="3" ry="2.5"/><ellipse cx="18" cy="15.5" rx="3" ry="2.5"/>',
  chart: '<path d="M3 4v16h18M8 15v-3m5 3V7m5 8V4"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  play: '<path d="m9 5 11 7-11 7Z" fill="currentColor" stroke-linejoin="round"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  left: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
  flame: '<path d="M12 22c4.4 0 7-3 7-6.5 0-3-1.5-5.3-3.4-6.8.2 2.1-.8 3.4-1.9 3.8.5-4.6-2.1-7.5-4.4-10-.1 3.1-.4 5.1-2.1 7.3C5.5 12 5 13.5 5 15.5 5 19 7.6 22 12 22Zm0 0c-1.7 0-3-1.3-3-3 0-1.5 1.1-2.8 2.9-4 .2 1.2 1 1.5 1.8 2.2.8.7 1.3 1.3 1.3 2.1 0 1.5-1.3 2.7-3 2.7Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  wave: '<path d="M3 12h2l3-7 4 14 4-14 3 7h2"/>',
  piano: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7.5 5v9m4.5-9v14m4.5-14v9"/>',
  volume: '<path d="M3 9v6h4l5 4V5L7 9Zm12 0a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor"/>',
  close: '<path d="m6 6 12 12m0-12L6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gauge: '<path d="M4.5 18a8.5 8.5 0 1 1 15 0"/><path d="m12 15 4.5-5"/><circle cx="12" cy="15" r="1.3" fill="currentColor"/>',
  external: '<path d="M13 5h6v6m0-6-9 9m0-9H5v14h14v-5"/>',
};

const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`;
const am = (text) => `<span class="amharic" lang="am">${text}</span>`;
const byId = (id) => document.getElementById(id);
const view = byId('view');
const navigation = byId('navigation');
const safe = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dateFromDay = (day) => new Date(`${day}T12:00:00`);
const dateLabel = (date, options) => new Intl.DateTimeFormat('en', options).format(date);
const timestamp = () => Date.now();
const routes = [
  ['home', 'Home', 'home'], ['lessons', 'Lessons', 'book'], ['tuning', 'Tuning', 'sliders'], ['mezmur', 'Mezmur', 'music'], ['progress', 'Progress', 'chart'],
];
const soundActions = new Set(['eval-start', 'eval-wait', 'eval-calibrate', 'tuner-toggle', 'test-sound', 'play-scale', 'play-exercise', 'play-variation', 'check-new', 'check-repeat', 'string-note', 'piano-note', 'ear-new', 'ear-repeat']);

let current = ['home', ''];
let entries = [];
let loadState = 'loading';
let saving = false;
let tuningId = tunings[0].id;
let key = 0;
let octave = 4;
let voice = 'krar';
let level = 'All';
let quizTarget = null;
let quizMessage = '';
let tunerString = -1; // -1 = pick the nearest string automatically
let checkTarget = null; // { lesson, options, answer, message }
let installPrompt = null;
let toastTimeout;
let sequenceFrame;
let sequenceRun = 0;
let activeSequence = false;
let soundHint = '';
let testTimer;
let clickVolume = 75;
let clickMuted = false;
let currentStep = 0;
let remaining = routine[0].minutes * 60;
let timerEnd = 0;
let timerInterval;
let practiceDay = dayKey();
let logId;

const selectedTuning = () => tunings.find((tuning) => tuning.id === tuningId) || tunings[0];
const pitches = () => selectedTuning().offsets.map((offset) => (octave + 1) * 12 + key + offset);
// String names spelled as in the book's 12-key table for the selected qenet and key.
const stringNames = () => qenetLetters(selectedTuning(), key);
const stringNoteName = (index) => `${stringNames()[index]}${Math.floor(pitches()[index] / 12) - 1}`;
const lessonsDone = () => new Set(entries.filter((entry) => entry.kind === 'lesson').map((entry) => entry.item));
const todaySteps = () => new Set(entries.filter((entry) => entry.kind === 'step' && entry.day === dayKey()).map((entry) => entry.item.split(':')[1]));
const minutesTotal = () => entries.reduce((total, entry) => total + entry.minutes, 0);
const tally = (day) => entries.filter((entry) => entry.day === day).reduce((total, entry) => total + entry.minutes, 0);
const textLink = (label, href) => `<a class="text-link" href="${href}">${label}${icon('arrow', 16)}</a>`;
const box = (name, variant = '') => `<span class="icon-box ${variant}">${icon(name)}</span>`;
const badge = (label, variant = '') => `<span class="badge ${variant}">${label}</span>`;
const pct = (currentValue, max) => Math.min(100, Math.round((currentValue / max) * 100));
const picked = (condition) => condition ? ' selected' : '';

function notify(message) {
  const toast = byId('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 4200);
}

// A practice day is any day with a completed guided step, a logged session or at
// least a minute of mezmur melody practice.
function practicedDays() {
  const days = mezmurPracticeDays(dayKey);
  for (const entry of entries) if (entry.minutes > 0) days.add(entry.day);
  return days;
}

function streak(practiced = practicedDays()) {
  const date = new Date();
  if (!practiced.has(dayKey(date))) date.setDate(date.getDate() - 1);
  let days = 0;
  while (practiced.has(dayKey(date))) {
    days += 1;
    date.setDate(date.getDate() - 1);
  }
  return days;
}

// Progress is local-first: the journal lives in this browser, so the app works on any
// static host and offline. If the optional Netlify progress service answers, its
// entries are merged in once and new entries are mirrored to it.
let serverSync = false;

function requestProgress() {
  entries = loadEntries();
  loadState = 'ready';
  if (!timerEnd && !current[1] && todaySteps().has(routine[currentStep].id)) selectStep(Math.max(0, routine.findIndex((step) => !todaySteps().has(step.id))));
  fetch('/api/progress', { cache: 'no-store' }).then(async (response) => {
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return;
    const result = await response.json();
    if (!Array.isArray(result.entries)) return;
    serverSync = true;
    const merged = mergeEntries(entries, result.entries);
    if (merged.length !== entries.length) {
      entries = merged;
      saveEntries(entries);
      if (['home', 'progress', 'practice', 'lessons'].includes(current[0]) && !activeSequence) render(true);
    }
  }).catch(() => {});
}

function localEntry(input) {
  const day = dayKey();
  if (input.kind === 'step') return { kind: 'step', item: `${day}:${input.id}`, day, minutes: routine.find((step) => step.id === input.id)?.minutes || 0, note: '' };
  if (input.kind === 'lesson') return { kind: 'lesson', item: input.id, day, minutes: 0, note: '' };
  return { kind: 'log', item: input.id, day, minutes: Math.min(300, Math.max(1, Math.round(input.minutes))), note: String(input.note || '').trim().slice(0, 350) };
}

async function saveProgress(input) {
  if (saving) return false;
  saving = true;
  try {
    const entry = localEntry(input);
    entries = entries.filter((item) => item.kind !== entry.kind || item.item !== entry.item);
    if (input.kind === 'log' || input.done) entries.unshift(entry);
    if (!saveEntries(entries) && !storageAvailable) notify('This browser is blocking storage, so progress lasts only until you close the page.');
    if (serverSync) fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day: entry.day, ...input }) }).catch(() => {});
    return true;
  } finally { saving = false; }
}

function storageStatus() {
  if (!storageAvailable) return '<p class="storage error" role="status">This browser is blocking site storage. Practice tools work, but progress won’t be kept after you close the page.</p>';
  return '';
}

function heading(eyebrow, title, description, extra = '') {
  return `<header class="page-heading"><div><p class="eyebrow"><span></span>${eyebrow}</p><h1>${title}</h1><p class="page-deck">${description}</p></div>${extra}</header>`;
}

function streakWeek() {
  if (loadState !== 'ready') return '';
  const practiced = practicedDays();
  const days = streak(practiced);
  const today = practiced.has(dayKey());
  const week = Array.from({ length: 7 }, (_, index) => { const date = new Date(); date.setDate(date.getDate() - (6 - index)); return date; });
  const note = today ? `Practiced today. ${days}-day streak, see you tomorrow.`
    : days ? `Practice today to keep your ${days}-day streak going.`
    : 'Practice a few minutes today to start a streak.';
  return `<div class="streak-week" role="list" aria-label="Practice in the last seven days">${week.map((date, index) => { const on = practiced.has(dayKey(date)); return `<span role="listitem" class="streak-day${on ? ' on' : ''}${index === 6 ? ' today' : ''}" aria-label="${dateLabel(date, { weekday: 'long' })}${index === 6 ? ' (today)' : ''}: ${on ? 'practiced' : 'no practice'}"><i aria-hidden="true">${on ? icon('check', 13) : ''}</i><small aria-hidden="true">${dateLabel(date, { weekday: 'narrow' })}</small></span>`; }).join('')}</div>
    <p class="streak-note${today ? ' done' : ''}">${icon('flame', 15)}<span>${note}</span></p>`;
}

const qenetOf = (id) => tunings.find((tuning) => tuning.id === id);
const qenetTag = (id) => { const qenet = qenetOf(id); return qenet ? `<span class="qenet-tag">${qenet.number} · ${am(qenet.am)}</span>` : ''; };
const lessonNumber = (lesson) => String(lessons.indexOf(lesson) + 1).padStart(2, '0');
// Variations ticked in a qenet lesson (0–5), or null for lessons without variations.
const variationsDone = (lesson) => lesson.variations ? lessonMarks(lesson.id).variations.filter((id) => lesson.variations.some((item) => item.id === id)).length : null;

// The last lesson and last mezmur opened on this device, most recent first. Older
// installs have no visit record, so the mezmur history fills in the last song played.
function recentPlaces() {
  const visits = lastVisits();
  const places = [];
  const lesson = lessons.find((item) => item.id === visits.lesson?.id);
  if (lesson) places.push({ kind: 'lesson', at: visits.lesson.at, lesson });
  const played = mezmurHistory()[0];
  const song = visits.mezmur?.id ? { id: visits.mezmur.id, at: visits.mezmur.at } : played ? { id: played.id, at: played.at } : null;
  const entry = song && findEntry(song.id);
  if (entry) places.push({ kind: 'mezmur', at: song.at, entry });
  return places.sort((first, second) => String(second.at).localeCompare(String(first.at)));
}

function placeLink(place, main) {
  if (place.kind === 'lesson') {
    const { lesson } = place;
    const done = lessonsDone().has(lesson.id);
    const count = variationsDone(lesson);
    const status = done ? 'Completed · review' : count !== null ? `${count} of ${lesson.variations.length} variations` : 'In progress';
    return main
      ? `<a class="continue-main" href="#lessons/${lesson.id}">${box('book')}<span><small>LESSON ${lessonNumber(lesson)} · ${lesson.level.toUpperCase()}</small><strong>${lesson.title}</strong><em>${status}</em></span>${icon('arrow', 19)}</a>`
      : `<a class="continue-other" href="#lessons/${lesson.id}">${icon('book', 15)}<span>Lesson ${lessonNumber(lesson)} · ${lesson.title}</span>${icon('chevron', 14)}</a>`;
  }
  const { entry } = place;
  return main
    ? `<a class="continue-main" href="#mezmur/${entry.id}">${box('music')}<span><small>MEZMUR${entry.number ? ` ${String(entry.number).padStart(2, '0')}` : ''}</small><strong class="amharic" lang="am">${safe(entry.title)}</strong><em>${entry.titleLatin ? `${safe(entry.titleLatin)} · ` : ''}${qenetOf(entry.qenet)?.name || 'Open the song'}</em></span>${icon('arrow', 19)}</a>`
    : `<a class="continue-other" href="#mezmur/${entry.id}">${icon('music', 15)}<span class="amharic" lang="am">${safe(entry.title)}</span>${icon('chevron', 14)}</a>`;
}

function continueCard() {
  const places = recentPlaces();
  const first = lessons[0];
  const body = places.length
    ? `${placeLink(places[0], true)}${places[1] ? `<div class="continue-also"><span>Also recent</span>${placeLink(places[1], false)}</div>` : ''}`
    : `<a class="continue-main" href="#lessons/${first.id}">${box('book')}<span><small>START HERE · LESSON 01</small><strong>${first.title}</strong><em>${first.description}</em></span>${icon('arrow', 19)}</a>
      <div class="continue-also"><span>New to the krar?</span><a class="continue-other" href="#tuning/tuner">${icon('sliders', 15)}<span>Tune your krar first</span>${icon('chevron', 14)}</a></div>`;
  return `<section class="panel home-card continue-card" aria-labelledby="continue-title"><p class="eyebrow">${places.length ? 'PICK UP AGAIN' : 'WELCOME'}</p><h2 id="continue-title">${places.length ? 'Continue where you left off' : 'Begin your first lesson'}</h2>${body}</section>`;
}

// A song for today, rotating daily through the mezmur that have complete lyrics and
// notation. Only data printed in the library is shown (title, qenet, first lyric line).
function todaysMezmur() {
  const library = libraryData();
  const { error } = libraryState();
  const head = `<p class="eyebrow">${am('የዕለቱ መዝሙር')} · TODAY’S MEZMUR</p>`;
  if (!library) return `<section class="panel home-card today-mezmur" aria-label="Today’s mezmur">${head}<h2>Today’s mezmur</h2><p class="quiet">${error ? 'The mezmur library could not load. Connect once to keep it offline.' : 'Loading the library…'}</p></section>`;
  const pool = library.songs.filter((song) => song.lyricsStatus === 'complete' && song.notation?.length && song.notationStatus !== 'partial');
  if (!pool.length) return '';
  const day = Math.floor(Date.parse(`${dayKey()}T00:00:00Z`) / 86400000);
  const song = pool[((day % pool.length) + pool.length) % pool.length];
  const line = song.lyrics?.[0]?.lines?.[0] || '';
  return `<section class="panel home-card today-mezmur" aria-labelledby="today-mezmur-title">${head}
    <h2 id="today-mezmur-title" class="amharic" lang="am">${safe(song.title)}</h2>
    <p class="today-meta">${song.titleLatin ? `<span>${safe(song.titleLatin)}</span>` : ''}${qenetTag(song.qenet)}</p>
    ${line ? `<p class="today-line amharic" lang="am">${safe(line)}</p>` : ''}
    <div class="today-actions"><a class="button button-primary" href="#mezmur/${song.id}">${icon('play', 15)} Open &amp; play melody</a><span class="quiet">A new suggestion every day</span></div>
  </section>`;
}

function qenetTrack() {
  const done = lessonsDone();
  const track = lessons.filter((lesson) => lesson.qenet);
  const finished = track.filter((lesson) => done.has(lesson.id)).length;
  return `<section class="qenet-track" aria-labelledby="qenet-track-title"><div class="quick-head"><div><p class="eyebrow"><span></span> ${am('ቅኝቶች')} · THE QENET TRACK</p><h2 id="qenet-track-title">Ten qenet lessons</h2></div><span class="quiet qenet-count">${loadState === 'ready' ? `${finished} of ${track.length} complete` : ''}</span></div>
    <p class="section-intro">The same five finger moves in each tuning, ending with a real mezmur line.</p>
    <ol class="qenet-chips">${track.map((lesson) => { const qenet = qenetOf(lesson.qenet); const isDone = done.has(lesson.id); const count = variationsDone(lesson); return `<li><a href="#lessons/${lesson.id}" class="qenet-chip${isDone ? ' is-done' : count ? ' is-started' : ''}"><span class="qenet-no">${isDone ? icon('check', 14) : qenet.number}</span><strong class="amharic" lang="am">${qenet.am}</strong><small>${qenet.name.replace(/ \\(.*\\)$/, '')}</small><span class="qenet-dots" aria-label="${isDone ? 'Completed' : `${count} of 5 variations`}">${lesson.variations.map((_, index) => `<i class="${isDone || index < count ? 'on' : ''}"></i>`).join('')}</span></a></li>`; }).join('')}</ol>
  </section>`;
}

function libraryCounts() {
  const library = libraryData();
  if (!library) return 'Study and listen to hymns.';
  const qenets = new Set(library.songs.map((song) => song.qenet)).size;
  const lyricsOnly = library.lyricsOnly.filter((entry) => entry.lyrics?.length).length;
  return `${library.songs.length} with melody · ${lyricsOnly} lyrics only · ${qenets} qenet · ${library.recommended.length} recommended titles`;
}

// Streak and today's steps at a glance, beside the hero button.
function heroStatus(checked) {
  if (loadState !== 'ready') return '';
  const practiced = practicedDays();
  const days = streak(practiced);
  const today = practiced.has(dayKey());
  return `<p class="hero-status"><span class="hero-chip${today ? ' lit' : ''}">${icon('flame', 15)} ${days ? `${days}-day streak` : 'Start a streak today'}</span><span class="hero-chip">${icon('check', 15)} ${checked} of ${routine.length} steps today</span></p>`;
}

// Short background on the instrument. Facts kept to what reference works agree on
// (Grinnell College musical instrument collection, Britannica, Wikipedia "Krar");
// the instrument's exact origin and age are left out because they are uncertain.
// Psalm 150:3: Amharic from the New Amharic Standard Version (አዲሱ መደበኛ ትርጒም), English KJV.
function aboutKrar() {
  const facts = [
    ['The instrument', 'A bowl-shaped lyre of Ethiopia and Eritrea: a round wooden bowl covered with skin, two arms and a crossbar holding the strings. It is one of the most widespread instruments in northern Ethiopia and Eritrea.'],
    ['Six strings', 'Most krar have six strings, today usually nylon; some have five. You tune them to one of a few pentatonic scales called qenet (<span class="amharic" lang="am">ቅኝት</span>), such as tizita, bati, ambassel and anchihoye.'],
    ['How it is played', 'Seated, either plucking single notes with the fingers or strumming across the strings while the other hand mutes the ones that should stay silent.'],
    ['Krar and begena', 'The large begena has long been the instrument of prayer and praise, and the krar was traditionally seen as a secular instrument of the azmari singers. Today the krar is taught in music schools, and this academy uses it to learn and sing mezmur at home.'],
  ];
  return `<section class="panel about-krar" aria-labelledby="about-krar-title">
    <div class="about-head">${box('book')}<div><p class="eyebrow">${am('ስለ ክራር')} · BACKGROUND</p><h2 id="about-krar-title">About the krar</h2></div></div>
    <blockquote class="about-verse"><p class="amharic" lang="am">በመለከት ድምፅ አመስግኑት፤ በበገናና በመሰንቆ ወድሱት።</p><p>“Praise him with the sound of the trumpet: praise him with the psaltery and harp.” <cite>— Psalm 150:3</cite></p></blockquote>
    <details class="about-more"><summary><span>Learn about the instrument</span>${icon('chevron', 15)}</summary>
      <dl>${facts.map(([title, text]) => `<div><dt>${title}</dt><dd>${text}</dd></div>`).join('')}</dl>
      <p class="quiet">How and when the krar took its present form is not known with certainty, so it is not dated here.</p>
    </details>
  </section>`;
}

// The academy's cross, drawn inline so it can trace today's practice: every path is
// stroked to the same fraction of its length, so the whole cross draws in together,
// and the centre fills gold once all steps are done. Motion is CSS only and is turned
// off for people who ask for reduced motion.
const crossArm = '<path pathLength="1" d="M27 28v-8l-8-8 5-5 4 4 4-7 4 7 4-4 5 5-8 8v8"/><path pathLength="1" d="m24 13 8 8 8-8m-8 0V27m-4-11 4-4 4 4"/>';
const crossBody = `${[0, 90, 180, 270].map((angle) => `<g transform="rotate(${angle} 32 32)">${crossArm}</g>`).join('')}<path pathLength="1" d="m32 23 9 9-9 9-9-9 9-9Z"/><path pathLength="1" d="M19 19l5 5m21-5-5 5m5 21-5-5m-21 5 5-5"/><path pathLength="1" d="m15 15 6 1-5 5-1-6Zm34 0-1 6-5-5 6-1Zm0 34-6-1 5-5 1 6Zm-34 0 1-6 5 5-6 1Z"/>`;
function progressCross(done, total, size = 64) {
  const fraction = total ? Math.min(1, done / total) : 0;
  return `<svg class="practice-cross${fraction >= 1 ? ' complete' : ''}" style="--draw:${(1 - fraction).toFixed(3)}" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <g class="cross-base">${crossBody}</g><g class="cross-trace">${crossBody}</g><path class="cross-heart" d="m32 28 4 4-4 4-4-4 4-4Z"/></svg>`;
}

function dailyCross(checked) {
  const total = routine.length;
  const note = checked >= total ? 'Today’s practice is complete. ሁሉ ለእግዚአብሔር ክብር.'
    : checked ? `Each step you finish traces the cross. ${total - checked} to go.`
    : 'Each step you finish traces the cross. It shines gold when today’s practice is complete.';
  return `<div class="daily-cross" role="img" aria-label="Today’s cross: ${checked} of ${total} practice steps done">${progressCross(checked, total)}<p><strong>${checked} of ${total} steps</strong><span>${note.replace('ሁሉ ለእግዚአብሔር ክብር', am('ሁሉ ለእግዚአብሔር ክብር'))}</span></p></div>`;
}

function home() {
  const completed = lessonsDone();
  const next = lessons.find((lesson) => !completed.has(lesson.id));
  const checked = todaySteps().size;
  const dailyLabel = checked === routine.length ? 'Review today’s practice' : checked || timerEnd || remaining < routine[currentStep].minutes * 60 ? 'Resume practice' : 'Start today’s practice';
  return `
    <section class="hero" aria-labelledby="hero-heading">
      <picture><img class="hero-art" src="/img/krar-hero-1240.webp" srcset="/img/krar-hero-720.webp 720w, /img/krar-hero-1240.webp 1240w" width="1240" height="832" sizes="(max-width: 680px) 100vw, 69vw" alt="A wooden Ethiopian krar beside an ivory netela with woven tibeb bands" fetchpriority="high"></picture>
      <div class="hero-content"><p class="eyebrow hero-kicker"><span></span> ETHIOPIAN ORTHODOX HERITAGE EDITION</p>
        <h1 id="hero-heading">Kirar Academy</h1>
        <p class="motto amharic" lang="am">ተማር <b>•</b> ተለማመድ <b>•</b> ዘምር</p>
        <p class="motto-en">Learn <i>·</i> Practice <i>·</i> Sing</p>
        <p class="motto-glory amharic" lang="am">ሁሉ ለእግዚአብሔር ክብር</p>
        <p class="hero-deck">Learn the Ethiopian six-string krar and carry the tradition of Orthodox mezmur into your daily practice.</p>
        <div class="hero-actions"><a class="button button-gold" href="#practice">${icon('play', 17)} ${dailyLabel} ${icon('arrow', 17)}</a>${heroStatus(checked)}</div>
      </div><div class="hero-edge" aria-hidden="true"><span style="--fill:${pct(checked, routine.length)}%"></span></div>
    </section>
    <div class="home-today">${continueCard()}${todaysMezmur()}</div>
    <div class="dashboard">
      <section class="panel daily-card" aria-labelledby="daily-title">
        <div class="panel-head"><div class="section-label">${box('calendar')}<div><p class="eyebrow">DAILY ROUTINE</p><h2 id="daily-title">Today’s practice</h2></div></div>${badge(`${icon('clock', 15)} 30 min`, 'duration')}</div>
        <p class="section-intro">A guided session for your hands, ear and voice.</p>
        <div class="home-steps">${[['01', 'Tune & warm up', '7 min', 0, 2], ['02', 'Build technique', '16 min', 2, 5], ['03', 'Mezmur & reflection', '7 min', 5, 7]].map(([number, title, duration, start, end]) => `<a href="#practice/${routine[start].id}" class="home-step"><span class="step-count">${routine.slice(start, end).every((step) => todaySteps().has(step.id)) ? icon('check', 16) : number}</span><strong>${title}</strong><span>${duration}</span>${icon('chevron', 15)}</a>`).join('')}</div>
        ${loadState === 'ready' ? dailyCross(checked) : ''}
      </section>
      <section class="panel progress-card" aria-labelledby="home-progress-title">
        <div class="panel-head"><div class="section-label">${box('chart', 'green-box')}<div><p class="eyebrow">YOUR JOURNEY</p><h2 id="home-progress-title">Learning progress</h2></div></div></div>
        <div class="home-stats"><div><strong>${loadState === 'ready' ? completed.size : '—'}<small> / ${lessons.length}</small></strong><span>Lessons complete</span></div><div><strong>${loadState === 'ready' ? streak() : '—'}</strong><span>Day streak</span></div></div>
        ${streakWeek()}
        <div class="meter" role="progressbar" aria-label="Curriculum completed" aria-valuenow="${completed.size}" aria-valuemax="${lessons.length}"><span style="--fill:${pct(completed.size, lessons.length)}%"></span></div>
        <div class="progress-bottom"><span>${loadState === 'ready' ? pct(completed.size, lessons.length) + '% complete' : 'Practice journal'}</span>${textLink('View progress', '#progress')}</div>
      </section>
    </div>
    <section class="quick-section" aria-labelledby="learn-heading"><div class="quick-head"><div><p class="eyebrow"><span></span> THE ACADEMY</p><h2 id="learn-heading">Keep learning</h2></div>${textLink('View all lessons', '#lessons')}</div>
      <div class="quick-grid">
        <a class="quick-card featured-quick" href="#lessons${next ? `/${next.id}` : ''}">${box('book')}<div><p class="eyebrow">${next ? `LESSON ${String(lessons.indexOf(next) + 1).padStart(2, '0')} · ${next.level.toUpperCase()}` : 'CURRICULUM'}</p><h3>${next?.title || 'Revisit a lesson'}</h3><span>${next?.description || 'Return to any part of the learning path.'}</span></div>${icon('arrow', 20)}</a>
        <a class="quick-card" href="#tuning/tuner">${box('gauge')}<div><p class="eyebrow">${am('ቅኝት')} · TUNER</p><h3>Tune your krar</h3><span>Microphone tuner and ten qenet charts.</span></div>${icon('arrow', 18)}</a>
        <a class="quick-card" href="#mezmur">${box('music')}<div><p class="eyebrow">${am('መዝሙር')} · LIBRARY</p><h3>Mezmur library</h3><span>${libraryCounts()}</span></div>${icon('arrow', 18)}</a>
      </div>
    </section>
    ${qenetTrack()}
    ${aboutKrar()}
    <section class="panel goals" aria-labelledby="goals-heading"><div><p class="eyebrow">FROM FIRST NOTE TO MEZMUR</p><h2 id="goals-heading">Learning goals</h2></div><div class="goal-links">${[['first-strings', 'Play six clear notes'], ['sing-and-play', 'Sing while you play'], ['accompaniment', 'Accompany a congregation']].map(([id, title], index) => `<a href="#lessons/${id}"><span class="step-count ${completed.has(id) ? 'is-done' : ''}"${completed.has(id) ? ' aria-label="Completed"' : ''}>${completed.has(id) ? icon('check', 15) : String(index + 1).padStart(2, '0')}</span><strong>${title}</strong>${icon('chevron', 14)}</a>`).join('')}</div></section>
    <aside class="scripture">${progressCross(1, 1, 48)}<div><p lang="am" class="amharic">ሁሉን ለእግዚአብሔር ክብር አድርጉ።</p><p>“Do all to the glory of God.” <cite>— 1 Corinthians 10:31</cite></p></div></aside>`;
}

function stepHref(tool) {
  if (!tool) return '';
  if (tool.startsWith('lesson:')) return `#lessons/${tool.split(':')[1]}`;
  return { tuning: '#tuning', ear: '#tuning/ear', library: '#mezmur' }[tool];
}

function selectStep(index) {
  if (index < 0 || index >= routine.length) return;
  currentStep = index;
  timerEnd = 0;
  remaining = routine[index].minutes * 60;
  clearInterval(timerInterval);
}

function timeText() {
  const seconds = timerEnd ? Math.max(0, Math.ceil((timerEnd - timestamp()) / 1000)) : remaining;
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function tick() {
  const display = byId('timer');
  if (display) display.textContent = timeText();
  if (timerEnd && timestamp() >= timerEnd) {
    timerEnd = 0;
    remaining = 0;
    clearInterval(timerInterval);
    if (activeSequence) return;
    if (current[0] === 'practice') render(true);
    notify('Timer finished. Mark the step complete when you’re ready.');
  }
}

function practice() {
  const done = todaySteps();
  const step = routine[currentStep];
  return `${heading('30-MINUTE DAILY ROUTINE', 'Today’s practice', dateLabel(new Date(), { weekday: 'long', month: 'long', day: 'numeric' }), badge(`${done.size} / ${routine.length} steps`))}${storageStatus()}
    <div class="detail-grid"><section class="panel timer-panel"><p class="eyebrow">STEP ${String(currentStep + 1).padStart(2, '0')} / ${String(routine.length).padStart(2, '0')}</p><h2>${step.title}</h2><p>${step.description}</p><div id="timer" class="timer" aria-label="Time remaining">${timeText()}</div>${remaining === 0 && !timerEnd ? '<p class="quiet">Time is up. Finish this step when you’re ready.</p>' : ''}<div class="actions centered">
    <button type="button" class="button button-primary" data-action="timer">${icon(timerEnd ? 'pause' : 'play', 17)} ${timerEnd ? 'Pause timer' : remaining === 0 ? 'Restart timer' : remaining === step.minutes * 60 ? 'Start timer' : 'Resume timer'}</button>
    <button type="button" class="button button-outline" data-action="complete-step" data-id="${step.id}">${icon('check', 17)} ${done.has(step.id) ? 'Undo completion' : 'Mark complete'}</button></div>
    ${stepHref(step.tool) ? `<div class="timer-tool">${textLink('Open practice tool', stepHref(step.tool))}</div>` : ''}</section>
    <section class="panel practice-list"><div class="section-label">${box('calendar')}<div><p class="eyebrow">YOUR PLAN</p><h2>Session steps</h2></div></div><div class="meter" role="progressbar" aria-label="Steps completed" aria-valuenow="${done.size}" aria-valuemax="${routine.length}"><span style="--fill:${pct(done.size, routine.length)}%"></span></div><ol>${routine.map((item, index) => `<li><button type="button" data-action="choose-step" data-id="${index}" class="practice-step ${index === currentStep ? 'chosen' : ''}" ${index === currentStep ? 'aria-current="step"' : ''}><span class="step-count ${done.has(item.id) ? 'is-done' : ''}">${done.has(item.id) ? icon('check', 16) : String(index + 1).padStart(2, '0')}</span><strong>${item.title}</strong><span>${item.minutes} min</span></button></li>`).join('')}</ol>${done.size === routine.length ? textLink('See today’s progress', '#progress') : ''}</section></div>`;
}

function lessonList() {
  const done = lessonsDone();
  return `${heading('THE LEARNING PATH', 'Krar lessons', 'From your first pluck to singing and accompanying mezmur.', badge(`${done.size} / ${lessons.length} complete`))}${storageStatus()}
    <div class="filters" aria-label="Lesson level">${['All', 'Beginner', 'Intermediate', 'Advanced', 'Qenet'].map((item) => `<button class="filter ${item === level ? 'active' : ''}" type="button" data-action="level" data-id="${item}" aria-pressed="${item === level}">${item}</button>`).join('')}</div>
    <div class="lesson-grid">${lessons.filter((lesson) => level === 'All' || lesson.level === level).map((lesson) => `<a class="panel lesson-card" href="#lessons/${lesson.id}"><div class="panel-head"><span class="step-count ${done.has(lesson.id) ? 'is-done' : ''}">${done.has(lesson.id) ? icon('check', 18) : String(lessons.indexOf(lesson) + 1).padStart(2, '0')}</span>${badge(lesson.level)}</div><h2>${lesson.title}</h2><p>${lesson.description}</p><span class="text-link">${done.has(lesson.id) ? 'Review lesson' : 'Open lesson'} ${icon('arrow', 17)}</span></a>`).join('')}</div>`;
}

function lessonDetail(lesson) {
  const done = lessonsDone().has(lesson.id);
  const next = lessons[lessons.indexOf(lesson) + 1];
  const marks = lessonMarks(lesson.id);
  const tempo = marks.tempo || lesson.bpm;
  const qenet = lesson.qenet && tunings.find((item) => item.id === lesson.qenet);
  const qenetKey = qenet && tuningId === qenet.id ? key : qenet?.root;
  const letters = qenet ? qenetLetters(qenet, qenetKey).join(' ') : '';
  const focus = lesson.focus.map((instruction, index) => qenet && index === 0 ? `Tune your krar to ${qenet.name} (${am(qenet.am)}) in ${noteNames[qenetKey]}: strings 1–6 are ${letters}. Use the tuner on the Tuning page, string by string.` : instruction);
  const groups = (pattern, scope) => pattern.split(' ').map((group) => `<span class="pattern-group">${[...group].map((note) => `<span class="pattern-note"${scope ? ` data-scope="${scope}"` : ''}>${note}</span>`).join('')}</span>`).join('');
  const variations = lesson.variations ? `<ol class="variation-list">${lesson.variations.map((variation, index) => { const ticked = marks.variations.includes(variation.id); return `<li class="variation${ticked ? ' ticked' : ''}"><div class="variation-head"><strong>${String(index + 1).padStart(2, '0')} · ${variation.name}</strong><button type="button" class="button-icon small-play" data-action="play-variation" data-id="${index}" aria-label="Play ${variation.name}">${icon('play', 14)}</button><label class="check-label"><input type="checkbox" data-variation="${variation.id}"${ticked ? ' checked' : ''}> Clean</label></div><div class="notation pattern" aria-label="${variation.name}, numbered pattern">${groups(variation.pattern, `v${index}`)}</div></li>`; }).join('')}</ol><p class="quiet variation-count" id="variation-count">${marks.variations.length} of ${lesson.variations.length} variations clean</p>` : `<div class="notation pattern" aria-label="Numbered practice exercise">${groups(lesson.pattern, 'main')}</div>`;
  return `<a href="#lessons" class="back-link">${icon('left', 17)} All lessons</a>${heading(`${lesson.level.toUpperCase()} · LESSON ${String(lessons.indexOf(lesson) + 1).padStart(2, '0')}`, lesson.title, lesson.description, done ? badge(`${icon('check', 16)} Completed`, 'green-box') : '')}${storageStatus()}
    <div class="detail-grid"><section class="panel padded"><div class="section-label">${box('book')}<div><p class="eyebrow">PRACTICE GUIDE</p><h2>What to do</h2></div></div><ol class="lesson-directions">${focus.map((instruction, index) => `<li><span class="step-count">${String(index + 1).padStart(2, '0')}</span><span>${instruction}</span></li>`).join('')}</ol>${qenet ? `<p>${textLink(`Tune to ${qenet.name}`, '#tuning/tuner')}</p>` : ''}<div class="actions">
    <button class="button ${done ? 'button-outline' : 'button-primary'}" type="button" data-action="complete-lesson" data-id="${lesson.id}">${icon('check', 17)} ${done ? 'Undo completion' : 'Mark lesson complete'}</button>${next ? textLink('Next lesson', `#lessons/${next.id}`) : ''}</div></section>
    <section class="panel padded"><div class="section-label">${box('music')}<div><p class="eyebrow">${lesson.variations ? 'FINGER VARIATIONS' : 'ORIGINAL EXERCISE'}</p><h2>${lesson.variations ? 'Play each variation' : 'Play the pattern'}</h2></div></div>${qenet ? `<div class="settings lesson-key"><label>Key (any of 12)<select id="key-select">${noteNames.map((name, index) => `<option value="${index}"${picked(key === index)}>${name}${index === qenet.root ? ' · book' : ''}</option>`).join('')}</select></label><p class="quiet">${letters}</p></div>` : `<p class="quiet">${selectedTuning().name} · ${noteNames[key]}${octave} · <a href="#tuning">Change tuning</a></p>`}${variations}<div class="settings lesson-settings"><label>Tempo (BPM)<input type="number" id="tempo" min="40" max="180" step="1" value="${tempo}"></label><label>Notes per beat<select id="subdivision"><option value="1">1 note</option><option value="2">2 notes</option></select></label></div>
    <div class="settings metronome-settings"><div><label class="check-label"><input type="checkbox" id="click-track"${clickMuted ? '' : ' checked'}> Metronome click</label><span class="quiet metronome-beat" id="exercise-beat">Beat — / 4</span></div><label>Metronome volume<input type="range" id="click-volume" min="0" max="100" value="${clickVolume}"></label></div>
    <div class="actions"><button class="button button-primary" type="button" data-action="play-exercise" data-id="${lesson.id}">${icon('play', 16)} ${lesson.variations ? 'Play all variations' : 'Play exercise'}</button><button class="button button-icon" type="button" aria-label="Stop playback" data-action="stop">${icon('stop', 17)}</button></div>
    ${tempoGoal(lesson, marks)}
    ${lesson.id === 'ear-training' ? textLink('Open the ear quiz', '#tuning/ear') : ['mezmur-phrasing', 'accompaniment'].includes(lesson.id) ? textLink('Open the mezmur library', '#mezmur') : ''}</section></div>
    ${lessonPlayAlong(lesson)}
    <div class="detail-grid lesson-extras">${lessonCheck(lesson, marks)}${lessonMezmur(lesson)}</div>`;
}

// Play-along check (playalong.mjs): the learner plays the exercise on a real krar and
// the microphone grades it against these expected notes, in the lesson's tuning and key.
function lessonPlayAlong(lesson) {
  const parts = lesson.variations ? [{ id: 'all', name: 'All variations' }, ...lesson.variations.map((variation, index) => ({ id: String(index), name: `${String(index + 1).padStart(2, '0')} · ${variation.name}` }))] : null;
  return playAlongPanel({
    key: `lesson:${lesson.id}`,
    noun: lesson.variations ? 'the variations' : 'the exercise',
    parts,
    part: lessonEvalPart[lesson.id] || 'all',
    goal: goalFor(lesson),
    build(part) {
      lessonEvalPart[lesson.id] = part;
      // While the page is being built, the tempo fields on screen may belong to another page.
      const live = byId('playalong')?.dataset.key === `lesson:${lesson.id}`;
      const tempo = (live && Number(byId('tempo')?.value)) || lessonMarks(lesson.id).tempo || lesson.bpm;
      const subdivision = (live && Number(byId('subdivision')?.value)) || 1;
      const pattern = lesson.variations ? (part !== 'all' && lesson.variations[Number(part)] ? lesson.variations[Number(part)].pattern : lesson.variations.map((variation) => variation.pattern).join(' ')) : lesson.pattern;
      const stringMidis = pitches();
      const expected = expectedFromPattern(pattern, { bpm: tempo, subdivision, stringMidis });
      return { expected, bpm: tempo * subdivision, part, stringMidis, names: stringNames(), range: [Math.min(...stringMidis) - 14, Math.max(...stringMidis) + 14], clickTimes: (plan) => Array.from({ length: Math.ceil(plan.length / plan.beat - 1e-6) }, (_, index) => index * plan.beat) };
    },
    setTempo(bpm) {
      const subdivision = Number(byId('subdivision')?.value) || 1;
      const value = Math.max(40, Math.min(180, Math.round(bpm / subdivision)));
      const tempo = byId('tempo');
      if (tempo) tempo.value = value;
      saveLessonMarks(lesson.id, { tempo: value });
      notify(`Tempo set to ${value} BPM.`);
    },
    beforeStart() { stopSequence(); stopMelody(); if (tunerActive()) stopTuner(); },
  });
}
const lessonEvalPart = {};

// Tempo goal: the exercise counts toward it only when it plays through to the end.
const goalFor = (lesson) => Math.min(140, lesson.bpm + 20);
function recordTempo(lesson, bpm) {
  const marks = lessonMarks(lesson.id);
  if (bpm <= marks.best) return;
  const saved = saveLessonMarks(lesson.id, { best: bpm });
  const goal = byId('tempo-goal');
  if (goal) goal.outerHTML = tempoGoal(lesson, saved);
  notify(bpm >= goalFor(lesson) ? `Tempo goal reached: ${bpm} BPM.` : `New best tempo: ${bpm} BPM.`);
}
function tempoGoal(lesson, marks) {
  const goal = goalFor(lesson);
  return `<div class="tempo-goal" id="tempo-goal"><div><strong>Tempo goal ${goal} BPM</strong><span>${marks.best ? `Best so far: ${marks.best} BPM${marks.best >= goal ? ' · goal reached' : ''}` : 'Play the whole exercise through to record your tempo.'}</span></div><div class="meter" role="progressbar" aria-label="Tempo goal progress" aria-valuenow="${Math.min(marks.best, goal)}" aria-valuemin="0" aria-valuemax="${goal}"><span style="--fill:${pct(Math.max(0, marks.best - lesson.bpm + 1), goal - lesson.bpm + 1)}%"></span></div></div>`;
}

// Listening check: hear one group from the lesson, pick which one it was.
const checkGroups = (lesson) => [...new Set((lesson.variations ? lesson.variations.map((variation) => variation.pattern).join(' ') : lesson.pattern).split(' '))];
function lessonCheck(lesson, marks) {
  if (checkGroups(lesson).length < 3) return '';
  const options = checkTarget?.lesson === lesson.id ? checkTarget.options : [];
  return `<section class="panel padded lesson-check"><div class="section-label">${box('wave', 'green-box')}<div><p class="eyebrow">CHECK YOURSELF</p><h2>Which pattern did you hear?</h2></div></div>
    <p class="quiet">Listen to one group from this lesson, hum it, then choose the numbers you heard.</p>
    <div class="actions"><button type="button" class="button button-primary" data-action="check-new" data-id="${lesson.id}">${icon('volume', 16)} ${options.length ? 'New phrase' : 'Play a phrase'}</button><button type="button" class="button button-outline" data-action="check-repeat" data-id="${lesson.id}"${options.length ? '' : ' disabled'}>Hear again</button></div>
    <div class="check-options">${options.map((group, index) => `<button type="button" class="button button-outline check-option" data-action="check-answer" data-id="${index}">${[...group].join(' ')}</button>`).join('')}</div>
    <p class="quiet" id="check-status" aria-live="polite">${checkTarget?.lesson === lesson.id && checkTarget.message ? checkTarget.message : marks.tries ? `${marks.right} of ${marks.tries} right so far.` : 'Three right in a row is a good sign the lesson is sinking in.'}</p></section>`;
}

// Real mezmur lines that use the move this lesson drills.
function lessonMezmur(lesson) {
  const label = lessonMove(lesson.id);
  if (!label) return '';
  const { ready, error } = libraryState();
  const lines = ready ? lessonLines(libraryData(), lesson.id) : [];
  const body = !ready ? `<p class="quiet">${error ? 'The mezmur library is not available offline yet.' : 'Loading the mezmur library…'}</p>`
    : lines.length ? `<ul class="lesson-lines">${lines.map(({ song, line, digits }) => { const qenet = tunings.find((item) => item.id === song.qenet); return `<li><a href="#mezmur/${song.id}/line-${line + 1}"><span class="lesson-line-head"><strong class="amharic" lang="${song.language === 'gez' ? 'gez' : 'am'}">${safe(song.title)}</strong><small>Line ${line + 1}${qenet ? ` · ${qenet.number}. ${safe(qenet.name)}` : ''}</small></span><span class="lesson-line-notes" aria-label="Strings ${[...digits].join(' ')}">${digits}</span>${icon('chevron', 15)}</a></li>`; }).join('')}</ul>` : '<p class="quiet">No matching lines yet.</p>';
  const intro = lesson.qenet ? 'These lines from the textbook are written in this qenet.' : `These lines from the textbook use ${label}.`;
  return `<section class="panel padded lesson-mezmur"><div class="section-label">${box('music', 'green-box')}<div><p class="eyebrow">${am('መዝሙር')} · IN THE LIBRARY</p><h2>Try it in a mezmur</h2></div></div>
    <p class="quiet">${intro} Each opens the song with that line set to repeat. Use the practice tools to slow it down.</p>${body}</section>`;
}

function pianoKeys() {
  const black = new Set([1, 3, 6, 8, 10]);
  const notes = Array.from({ length: 25 }, (_, index) => (octave + 1) * 12 + index);
  let whiteCount = 0;
  return notes.map((note) => {
    const raised = black.has(note % 12);
    if (!raised) whiteCount += 1;
    const related = pitches().map((pitch, index) => pitch % 12 === note % 12 ? index + 1 : 0).filter(Boolean);
    return `<button type="button" class="piano-key ${raised ? 'black-key' : 'white-key'} ${related.length ? 'scale-key' : ''}" ${raised ? `style="--position:${whiteCount}"` : ''} data-action="piano-note" data-id="${note}" aria-label="${noteName(note)}${related.length ? ', krar string ' + related.join(' or ') : ''}"><span>${raised ? pitchClass(note) : noteName(note)}</span>${related.length ? '<i></i>' : ''}</button>`;
  }).join('');
}

// ---- microphone tuner readout ----
// A dial from -50 to +50 cents with green (±5), gold (±15) and terracotta zones, a
// needle that glides to each reading, the note in large type with its cents, and a
// plain tighten or loosen instruction. Holding within ±5 cents for a moment locks
// the readout green. Strings that lock are ticked on the string buttons until the
// qenet, key or octave changes.
const dial = { cx: 130, cy: 132, r: 108, sweep: 64 };
const dialPoint = (cents, radius) => {
  const angle = (Math.max(-50, Math.min(50, cents)) / 50) * dial.sweep * Math.PI / 180;
  return [dial.cx + radius * Math.sin(angle), dial.cy - radius * Math.cos(angle)].map((value) => value.toFixed(1));
};
const dialArc = (from, to, radius) => { const [x1, y1] = dialPoint(from, radius); const [x2, y2] = dialPoint(to, radius); return `M${x1} ${y1}A${radius} ${radius} 0 0 1 ${x2} ${y2}`; };
const tunerState = { lastString: -1, target: 0, shown: 0, frame: 0, lastHeard: 0, goodSince: 0, locked: false, phrase: '', tuned: new Set(), tunedFor: '' };

function tunerDial() {
  const zones = [[-50, -15, 'far'], [-15, -5, 'near'], [-5, 5, 'good'], [5, 15, 'near'], [15, 50, 'far']];
  const ticks = Array.from({ length: 21 }, (_, index) => index * 5 - 50).map((cents) => {
    const major = cents % 25 === 0;
    const [x1, y1] = dialPoint(cents, dial.r - 16); const [x2, y2] = dialPoint(cents, dial.r - (major ? 30 : 23));
    return `<line class="tick${major ? ' major' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  const labels = [[-50, '−50'], [50, '+50']].map(([cents, text]) => { const [x, y] = dialPoint(cents, dial.r + 2); return `<text x="${x}" y="${Number(y) + 24}">${text}</text>`; }).join('');
  return `<svg class="tuner-dial" viewBox="0 0 260 140" aria-hidden="true" focusable="false">
    ${zones.map(([from, to, zone]) => `<path class="zone zone-${zone}" d="${dialArc(from, to, dial.r)}"/>`).join('')}
    ${ticks}${labels}<text class="flat-sign" x="${dialPoint(-50, dial.r)[0] - 10}" y="${Number(dialPoint(-50, dial.r)[1]) + 40}">♭</text><text class="sharp-sign" x="${Number(dialPoint(50, dial.r)[0]) + 10}" y="${Number(dialPoint(50, dial.r)[1]) + 40}">♯</text>
    <g id="tuner-needle" class="needle" transform="rotate(0 ${dial.cx} ${dial.cy})"><line x1="${dial.cx}" y1="${dial.cy - dial.r + 26}" x2="${dial.cx}" y2="${dial.cy - dial.r - 9}"/><path d="M${dial.cx - 6} ${dial.cy - dial.r - 15}h12l-6 8z"/></g>
  </svg>`;
}

function tunerPanel(tuning) {
  const on = tunerActive();
  syncTunedStrings();
  Object.assign(tunerState, { target: 0, shown: 0, lastHeard: 0, goodSince: 0, locked: false, phrase: '' });
  return `<section class="panel padded tuner-panel" id="tuner-tool"><div class="section-label">${box('wave', 'green-box')}<div><p class="eyebrow">MICROPHONE TUNER</p><h2>Tune your krar</h2></div></div>
    <p class="quiet">${tuning.name} (${am(tuning.am)}) in ${noteNames[key]}: ${stringNames().map((name, index) => `${index + 1} = ${name}`).join(' · ')}. Pluck one string near the microphone. The sound stays on this device and is never recorded or sent.</p>
    <div class="tuner-strings" role="group" aria-label="String to tune">${[-1, 0, 1, 2, 3, 4, 5].map((index) => { const tuned = tunerState.tuned.has(index); const working = index >= 0 && index === (tunerString >= 0 ? tunerString : tunerState.lastString); return `<button type="button" class="tuner-choice${tunerString === index ? ' active' : ''}${tuned ? ' tuned' : ''}${working ? ' current' : ''}" data-action="tuner-string" data-id="${index}" aria-pressed="${tunerString === index}" aria-label="${index < 0 ? 'Auto: nearest string' : `String ${index + 1}, ${stringNames()[index]}${tuned ? ', in tune' : ''}`}">${index < 0 ? 'Auto' : `${index + 1}<small>${stringNames()[index]}</small>`}</button>`; }).join('')}</div>
    <div class="tuner-readout" id="tuner-readout" data-state="${on ? 'listening' : 'idle'}">
      <div class="tuner-gauge">${tunerDial()}
      <div class="tuner-face">${tunerFace(on)}</div></div>
      <p class="tuner-pill" id="tuner-pill">${on ? 'Listening' : 'Off'}</p>
      <p class="tuner-note visually-hidden" id="tuner-note">${on ? 'Listening…' : '—'}</p>
      <p class="tuner-hint" id="tuner-hint" aria-live="polite">${on ? 'Pluck a string and let it ring.' : 'Start the tuner, then pluck a string.'}</p>
      <div class="tuner-level" title="Microphone level" aria-hidden="true"><i id="tuner-level"></i></div>
    </div>
    <div class="actions"><button type="button" class="button ${on ? 'button-outline' : 'button-primary'}" data-action="tuner-toggle">${icon(on ? 'stop' : 'volume', 16)} ${on ? 'Stop tuner' : 'Start tuner'}</button></div></section>`;
}

// The string being tuned, large: its number in a badge and its target note. In Auto it
// follows the nearest string heard (and keeps the last one between plucks); a chosen
// string always shows that string.
function tunerFace(on) {
  const index = tunerString >= 0 ? tunerString : tunerState.lastString;
  const known = index >= 0;
  const label = !on ? 'Tuner off' : tunerString >= 0 ? 'Tuning string' : known ? 'Auto · tuning string' : 'Auto · pluck any string';
  return `<p class="tuner-target" id="tuner-target">${label}</p><p class="tuner-letter${known ? '' : ' empty'}" id="tuner-letter"><span class="tuner-num" id="tuner-num">${known ? index + 1 : '?'}</span><span class="tuner-pitch" id="tuner-pitch">${known ? stringNames()[index] : '…'}</span></p><p class="tuner-cents" id="tuner-cents">&nbsp;</p>`;
}

function showTarget(index) {
  const letter = byId('tuner-letter');
  if (!letter) return;
  const known = index >= 0;
  letter.classList.toggle('empty', !known);
  byId('tuner-num').textContent = known ? index + 1 : '?';
  byId('tuner-pitch').textContent = known ? stringNames()[index] : '…';
  byId('tuner-target').textContent = tunerString >= 0 ? 'Tuning string' : known ? 'Auto · tuning string' : 'Auto · pluck any string';
  view.querySelectorAll('.tuner-choice').forEach((chip) => chip.classList.toggle('current', known && Number(chip.dataset.id) === index));
}

// Ticks belong to one set of six target pitches; a new qenet, key or octave clears them.
function syncTunedStrings() {
  const signature = pitches().join(',');
  if (tunerState.tunedFor !== signature) { tunerState.tuned.clear(); tunerState.tunedFor = signature; tunerState.lastString = -1; }
}

function moveNeedle() {
  const needle = byId('tuner-needle');
  if (!needle || !tunerActive()) { tunerState.frame = 0; return; }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  tunerState.shown += (tunerState.target - tunerState.shown) * (still ? 1 : 0.28);
  if (Math.abs(tunerState.target - tunerState.shown) < 0.05) tunerState.shown = tunerState.target;
  needle.setAttribute('transform', `rotate(${(tunerState.shown / 50 * dial.sweep).toFixed(2)} ${dial.cx} ${dial.cy})`);
  tunerState.frame = requestAnimationFrame(moveNeedle);
}

function tunerSay(text) {
  // The hint is a live region: only change it when the advice changes, not on every reading.
  const hint = byId('tuner-hint');
  if (hint && tunerState.phrase !== text) { tunerState.phrase = text; hint.textContent = text; }
}

function farAdvice(heard, target, string, cents) {
  const steps = Math.round(Math.abs(cents) / 100);
  const distance = steps >= 1 ? `about ${steps} semitone${steps > 1 ? 's' : ''} ${cents < 0 ? 'higher' : 'lower'}` : (cents < 0 ? 'higher' : 'lower');
  const action = cents < 0 ? 'tighten the string a lot' : 'loosen the string a lot';
  return heard === target ? `Far off: ${action} (${distance}).` : `You are playing ${heard}. String ${string + 1} needs ${target}, ${distance}: ${action}.`;
}

function showTuning(reading, level = 0) {
  const readout = byId('tuner-readout');
  if (!readout) return;
  const levelBar = byId('tuner-level');
  if (levelBar) levelBar.style.transform = `scaleX(${level.toFixed(3)})`;
  if (!tunerState.frame) tunerState.frame = requestAnimationFrame(moveNeedle);
  const now = performance.now();
  if (!reading) {
    // Keep the last reading on screen briefly as the string fades, then reset.
    if (now - tunerState.lastHeard < 1400 && readout.dataset.state !== 'listening') { readout.classList.add('held'); return; }
    readout.classList.remove('held');
    readout.dataset.state = 'listening';
    tunerState.target = 0; tunerState.goodSince = 0; tunerState.locked = false;
    showTarget(tunerString >= 0 ? tunerString : tunerState.lastString);
    byId('tuner-cents').innerHTML = '&nbsp;';
    byId('tuner-pill').textContent = 'Listening';
    byId('tuner-note').textContent = 'Listening…';
    tunerSay('Pluck a string and let it ring.');
    return;
  }
  tunerState.lastHeard = now;
  readout.classList.remove('held');
  const strings = pitches();
  const match = nearestString(reading.hz, strings, tunerString);
  const cents = Math.round(match.cents);
  const target = stringNames()[match.string];
  const heardClass = ((Math.round(midiFromHz(reading.hz)) % 12) + 12) % 12;
  const heard = heardClass === strings[match.string] % 12 ? target : pitchClass(heardClass);
  let zone = centsZone(cents);
  // Lock-in: stay within ±5 cents for 0.35 s. Once locked, allow ±7 before letting go.
  if (zone === 'good' || (tunerState.locked && Math.abs(cents) <= 7)) {
    if (!tunerState.goodSince) tunerState.goodSince = now;
    if (!tunerState.locked && now - tunerState.goodSince >= 350 && reading.steady) {
      tunerState.locked = true;
      tunerState.tuned.add(match.string);
      const chip = view.querySelector(`.tuner-choice[data-id="${match.string}"]`);
      if (chip) { chip.classList.add('tuned'); chip.setAttribute('aria-label', `String ${match.string + 1}, ${target}, in tune`); }
      try { navigator.vibrate?.(25); } catch {}
    }
    zone = tunerState.locked ? 'locked' : 'good';
  } else { tunerState.goodSince = 0; tunerState.locked = false; }
  readout.dataset.state = zone;
  readout.dataset.side = cents < 0 ? 'flat' : 'sharp';
  tunerState.target = Math.max(-50, Math.min(50, cents));
  const signed = `${cents > 0 ? '+' : cents < 0 ? '−' : '±'}${Math.abs(cents)}`;
  tunerState.lastString = match.string;
  showTarget(match.string);
  const distance = Math.abs(cents) >= 100 ? `${(Math.abs(cents) / 100).toFixed(1)} semitones ${cents < 0 ? 'low' : 'high'}` : `${signed} cents`;
  byId('tuner-cents').innerHTML = zone === 'far' ? (heard === target ? distance : `Hearing ${heard} · ${distance}`) : `${signed}<small> cents</small>`;
  byId('tuner-note').textContent = `String ${match.string + 1} · ${target} · ${cents > 0 ? '+' : ''}${cents} cents`;
  const pill = { locked: 'In tune ✓', good: 'Hold it…', near: cents < 0 ? 'Tighten a touch ↑' : 'Loosen a touch ↓', off: cents < 0 ? 'Tighten ↑' : 'Loosen ↓', far: cents < 0 ? 'Tighten a lot ↑' : 'Loosen a lot ↓' }[zone];
  byId('tuner-pill').textContent = pill;
  tunerSay({
    locked: `String ${match.string + 1} is in tune.${tunerState.tuned.size < 6 && tunerString < 0 ? ' Pluck the next string.' : ''}`,
    good: 'Almost there. Let it ring.',
    near: cents < 0 ? 'A little flat: tighten the string slightly.' : 'A little sharp: loosen the string slightly.',
    off: cents < 0 ? 'Flat: tighten the string.' : 'Sharp: loosen the string.',
    far: farAdvice(heard, target, match.string, cents),
  }[zone]);
}

async function toggleTuner() {
  if (tunerActive()) { stopTuner(); if (current[0] === 'tuning') render(true); return; }
  stopSequence();
  stopMelody();
  try {
    const started = startTuner(showTuning);
    await started;
    if (current[0] === 'tuning') render(true); else stopTuner();
  } catch (error) {
    const hint = byId('tuner-hint');
    if (hint) hint.textContent = error?.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it for this site in your browser settings, then try again.' : `The tuner could not start: ${error?.message || 'microphone unavailable'}.`;
  }
}

function tuningPage() {
  const tuning = selectedTuning();
  return `${heading('THE TUNING STUDIO', `Tuning <span class="title-am">${am('ቅኝት')}</span>`, 'Set a qenet, hear the six strings and find the same pitches on the piano.')}
    <section class="panel padded tuning-controls"><div class="section-label">${box('sliders')}<div><p class="eyebrow">YOUR INSTRUMENT</p><h2>Choose a qenet</h2></div></div><div class="settings tuning-settings"><label>Qenet (tuning)<select id="tuning-select">${tunings.map((item) => `<option value="${item.id}"${picked(item.id === tuningId)}>${item.number}. ${item.am} · ${item.name}</option>`).join('')}</select></label><label>Key<select id="key-select">${noteNames.map((name, index) => `<option value="${index}"${picked(key === index)}>${name}</option>`).join('')}</select></label><label>Octave<select id="octave-select">${[2,3,4,5].map((value) => `<option${picked(octave === value)}>${value}</option>`).join('')}</select></label><label>String sound<select id="voice-select"><option value="krar"${picked(voice === 'krar')}>Krar-like</option><option value="piano"${picked(voice === 'piano')}>Piano-like</option></select></label></div><p class="quiet">Choosing a qenet sets the textbook’s default key. Reference pitches are equal-tempered; for a physical krar, use a safe register and take guidance from a teacher.</p></section>
    ${tunerPanel(tuning)}
    <div class="instrument-grid"><section class="panel padded krar-panel"><div class="section-label">${box('music')}<div><p class="eyebrow">${am(tuning.am)}</p><h2>Six-string krar</h2></div></div><p class="quiet">Tap a string or use keyboard numbers 1–6.</p><div class="strings">${pitches().map((pitch, index) => `<button type="button" class="string" data-action="string-note" data-id="${index}" aria-label="String ${index + 1}: ${stringNoteName(index)}"><span class="string-number">${index + 1}</span><span class="string-wire"></span><strong>${stringNoteName(index)}</strong></button>`).join('')}</div><div class="actions"><button type="button" class="button button-primary" data-action="play-scale">${icon('play', 16)} Play scale</button><button class="button button-icon" type="button" aria-label="Stop playback" data-action="stop">${icon('stop', 17)}</button></div></section>
    <section class="panel padded piano-panel"><div class="section-label">${box('piano')}<div><p class="eyebrow">PITCH REFERENCE</p><h2>Interactive piano</h2></div></div><p class="quiet">Gold dots mark pitches in the selected qenet. Swipe for higher notes.</p><div class="piano-scroll" tabindex="0" aria-label="Scrollable two-octave piano"><div class="piano-board">${pianoKeys()}</div></div><p id="piano-reading" class="quiet" aria-live="polite">Tap a key to hear its pitch. Reference: A4 = 440 Hz.</p></section></div>
    <section class="panel padded ear-panel" id="ear-tool"><div class="section-label">${box('wave', 'green-box')}<div><p class="eyebrow">EAR & VOICE</p><h2>Find the mystery string</h2></div></div><p>Listen, hum the note softly, then choose the string you heard.</p><div class="actions"><button type="button" class="button button-primary" data-action="ear-new">${icon('volume', 17)} New mystery note</button><button type="button" class="button button-outline" data-action="ear-repeat">Hear again</button></div><div class="quiz-answers">${pitches().map((pitch, index) => `<button class="button button-outline" type="button" data-action="ear-answer" data-id="${index}" aria-label="Guess string ${index + 1}">${index + 1}</button>`).join('')}</div><p class="quiet" id="quiz-status" aria-live="polite">${quizMessage || 'Start with a mystery note.'}</p></section>
    <section class="panel padded recap" id="qenet-recap"><div class="section-label">${box('book')}<div><p class="eyebrow">${am('የቅኝቶች ማጠቃለያ')}</p><h2>Qenet recap</h2></div></div><p class="quiet">All ten qenet from Tizita Major. Steps are in whole tones between strings 1–6.</p>
      <div class="recap-table" role="table">${tunings.map((item) => `<button type="button" class="recap-row${item.id === tuningId ? ' current' : ''}" data-action="recap-tuning" data-id="${item.id}" role="row"><span role="cell">${item.number}</span><strong role="cell">${am(item.am)}<small>${item.name}</small></strong><span role="cell" class="recap-steps">${item.intervals}</span><span role="cell" class="recap-notes">${qenetLetters(item, item.root).join(' ')}</span></button>`).join('')}</div></section>`;
}

function progressPage() {
  const done = lessonsDone();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    return { date, day: dayKey(date), minutes: tally(dayKey(date)) };
  });
  const ceiling = Math.max(30, ...days.map((day) => day.minutes));
  const grouped = new Map();
  for (const entry of entries.filter((item) => item.minutes > 0)) {
    if (!grouped.has(entry.day)) grouped.set(entry.day, []);
    grouped.get(entry.day).push(entry);
  }
  const history = [...grouped].sort(([first], [second]) => second.localeCompare(first));
  const stat = (value) => loadState === 'ready' ? value : '—';
  return `${heading('YOUR PRACTICE JOURNAL', 'Learning progress', 'Track your practice time, build a streak and see how far you’ve come.')}${storageStatus()}
    <div class="stats-grid">${[['clock', 'Minutes practiced', minutesTotal()], ['book', 'Lessons complete', `${done.size} / ${lessons.length}`], ['flame', 'Day streak', streak()]].map(([name, title, value]) => `<section class="panel stat-card">${box(name)}<div><strong>${stat(value)}</strong><span>${title}</span></div></section>`).join('')}</div>
    <div class="detail-grid progress-grid"><section class="panel padded"><div class="panel-head"><div><p class="eyebrow">PRACTICE ACTIVITY</p><h2>The last seven days</h2></div>${badge(`${stat(tally(dayKey()))} min today`)}</div><div class="bar-chart" aria-label="Daily practice minutes">${days.map(({ date, minutes }) => `<div class="chart-day" aria-label="${dateLabel(date, { weekday: 'long', month: 'long', day: 'numeric' })}: ${minutes} minutes"><span>${minutes ? `${minutes}m` : '–'}</span><div class="chart-track"><i style="--fill:${pct(minutes, ceiling)}%"></i></div><small>${dateLabel(date, { weekday: 'short' })}</small></div>`).join('')}</div><div class="lesson-meter"><div><strong>Curriculum</strong><span>${stat(pct(done.size, lessons.length))}% complete</span></div><div class="meter" role="progressbar" aria-label="Curriculum completed" aria-valuenow="${done.size}" aria-valuemax="${lessons.length}"><span style="--fill:${pct(done.size, lessons.length)}%"></span></div>${textLink('Browse lessons', '#lessons')}</div></section>
    <section class="panel padded"><div class="section-label">${box('plus', 'green-box')}<div><p class="eyebrow">PRACTICE LOG</p><h2>Log extra practice</h2></div></div><p class="quiet">Guided steps count when you mark them complete. Use this form for practice outside those steps.</p><form id="log-form" class="log-form"><label>Minutes practiced<input type="number" name="minutes" min="1" max="300" value="15" required></label><label>Reflection <span class="quiet">(optional)</span><textarea name="note" rows="3" maxlength="350" placeholder="What improved? What needs work?"></textarea></label><button class="button button-primary" type="submit">${icon('plus', 17)} Save practice</button></form></section></div>
    <section class="panel padded history"><h2>Practice history</h2>${history.length ? history.map(([day, records]) => `<div class="history-row"><div><strong>${dateLabel(dateFromDay(day), { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</strong><span>${records.filter((entry) => entry.kind === 'step').length} guided steps · ${records.filter((entry) => entry.kind === 'log').length} extra sessions</span>${records.filter((entry) => entry.note).map((entry) => `<p>${safe(entry.note)}</p>`).join('')}</div>${badge(`${records.reduce((total, entry) => total + entry.minutes, 0)} min`)}</div>`).join('') : '<p class="quiet">Your practice history appears here once you complete a guided step or log a session.</p>'}<p class="quiet small">Progress is saved in this browser on this device and works offline. Clearing site data or using another browser starts a separate journal.</p></section>
    <section class="panel padded history"><h2>Mezmur practice</h2>${historyMarkup()}</section>`;
}

function render(preserveFocus = false) {
  const active = preserveFocus ? document.activeElement : null;
  const [page, detail] = current;
  navigation.innerHTML = routes.map(([id, label, name]) => `<a href="#${id}" ${id === page || (id === 'home' && page === 'practice') ? 'aria-current="page"' : ''}>${icon(name, 18)}<span>${label}</span></a>`).join('');
  if (page === 'practice') view.innerHTML = practice();
  else if (page === 'progress') view.innerHTML = progressPage();
  else if (page === 'tuning') view.innerHTML = tuningPage();
  else if (page === 'lessons') {
    const lesson = lessons.find((item) => item.id === detail);
    view.innerHTML = lesson ? lessonDetail(lesson) : lessonList();
  } else if (page === 'mezmur') {
    const entry = detail && findEntry(decodeURIComponent(detail));
    if (entry) enterSong(entry); else leaveSong();
    view.innerHTML = entry ? songView(entry) : libraryView();
    const line = /^line-(\d+)$/.exec(current[2] || '');
    if (entry && line) armLine(Number(line[1]) - 1);
  } else view.innerHTML = home();
  if (page !== 'mezmur') leaveSong();
  if (!view.querySelector('#playalong')) stopPlayAlong();

  if (active?.id) byId(active.id)?.focus({ preventScroll: true });
  else if (active?.dataset.action) [...view.querySelectorAll('[data-action]')].find((item) => item.dataset.action === active.dataset.action && item.dataset.id === active.dataset.id)?.focus({ preventScroll: true });

  const hero = view.querySelector('.hero-art');
  if (hero) {
    const fallback = () => { hero.removeAttribute('srcset'); hero.src = '/img/krar-hero-fallback.webp'; };
    hero.addEventListener('error', fallback, { once: true });
    if (hero.complete && !hero.naturalWidth) fallback();
  }
  const audio = view.querySelector('audio');
  audio?.addEventListener('play', () => { stopSequence(); stopMelody(); });
  audio?.addEventListener('error', () => {
    const status = byId('audio-status');
    if (status) status.firstChild.textContent = 'The archive player couldn’t load this recording. Try to ';
  });
}

function route(moveFocus = true) {
  if (location.hash === '#main') return;
  const [page, detail = '', sub = ''] = location.hash.slice(1).split('/');
  stopSequence();
  if (page !== 'tuning' && tunerActive()) stopTuner();
  current = [routes.some(([id]) => id === page) || page === 'practice' ? page : 'home', detail, sub];
  if (page === 'practice') {
    const today = dayKey();
    if (practiceDay !== today) {
      practiceDay = today;
      selectStep(0);
    }
    if (detail) {
      const index = routine.findIndex((step) => step.id === detail);
      if (index !== currentStep) selectStep(index);
    } else if (!timerEnd && todaySteps().has(routine[currentStep].id)) {
      selectStep(Math.max(0, routine.findIndex((step) => !todaySteps().has(step.id))));
    }
  }
  if (page === 'lessons') {
    const lesson = lessons.find((item) => item.id === detail);
    if (lesson?.qenet && tuningId !== lesson.qenet) { tuningId = lesson.qenet; key = selectedTuning().root; }
    if (checkTarget && checkTarget.lesson !== detail) checkTarget = null;
    if (lesson) recordVisit('lesson', lesson.id);
  }
  if (page === 'mezmur' && detail) recordVisit('mezmur', decodeURIComponent(detail));
  render();
  if (moveFocus) {
    window.scrollTo(0, 0);
    const target = page === 'tuning' && detail === 'ear' ? byId('ear-tool') : page === 'tuning' && detail === 'tuner' ? byId('tuner-tool') : view.querySelector('h1');
    if (target) {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (target.id === 'ear-tool' || target.id === 'tuner-tool') target.scrollIntoView({ block: 'start' });
    }
  }
}

function highlight(element, duration = 260) {
  if (!element) return;
  element.classList.add('sounding');
  setTimeout(() => element.classList.remove('sounding'), duration);
}

function stopSequence() {
  sequenceRun += 1;
  activeSequence = false;
  cancelAnimationFrame(sequenceFrame);
  if (testTimer !== undefined) {
    clearTimeout(testTimer);
    testTimer = undefined;
    if (!soundHint) updateSoundStatus();
  }
  stopNotes();
  view.querySelectorAll('.sounding').forEach((element) => element.classList.remove('sounding'));
  const beat = byId('exercise-beat');
  if (beat) beat.textContent = 'Beat — / 4';
}

function updateSoundStatus() {
  const { state, initialized, starting, sessionMode, lastError } = soundStatus();
  const label = initialized && state === 'running' ? 'Test sound' : 'Enable sound';
  const failedToStart = lastError?.phase === 'initialization';
  const text = `AudioContext: ${state} · Initialization: ${starting ? 'starting' : initialized ? 'ready' : failedToStart ? 'failed' : 'not ready'} · Audio session: ${sessionMode}`;
  const detail = lastError ? `${failedToStart ? 'Audio initialization failed' : 'Playback failed'}: ${lastError.message} Tap Enable sound to retry.`
    : starting ? 'Starting audio…' : soundHint || (testTimer !== undefined ? 'Playing a short test tone…' : 'Tap to play a short test tone.');
  for (const [id, value] of [['sound-button-label', label], ['sound-status', text], ['sound-detail', detail]]) {
    const element = byId(id);
    if (element.textContent !== value) element.textContent = value;
  }
}

function playSafely(play) {
  try { play(); return true; }
  catch (error) { stopSequence(); reportSoundError(error); return false; }
}

async function testSound() {
  stopSequence();
  soundHint = '';
  const run = sequenceRun;
  const audio = await enableSound();
  if (!audio || run !== sequenceRun) return;
  playSafely(() => {
    const end = playTestTone();
    testTimer = setTimeout(() => {
      testTimer = undefined;
      if (audio.currentTime < end) {
        reportSoundError(new Error(`Test tone did not finish (${audio.state}).`));
        return;
      }
      soundHint = 'Test tone sent. If you didn’t hear it, check media volume, Silent Mode, and the selected audio output.';
      updateSoundStatus();
    }, 900);
    updateSoundStatus();
  });
}

async function singleNote(note, instrument, element) {
  if (activeSequence) stopSequence();
  soundHint = '';
  const run = sequenceRun;
  if (!await enableSound() || run !== sequenceRun) return;
  if (playSafely(() => playNote(note, { instrument }))) highlight(element);
}

function updateClickLevel() {
  setClickLevel(clickMuted ? 0 : clickVolume / 100);
}

async function sequence(notes, interval, { selector, subdivision = 1, exercise = false, onDone }) {
  stopSequence();
  soundHint = '';
  const run = sequenceRun;
  activeSequence = true;
  const audio = await enableSound();
  if (run !== sequenceRun) return;
  if (!audio) { stopSequence(); return; }
  const start = audio.currentTime + 0.06;
  const stepLength = interval / 1000;
  const instrument = voice;
  const stringPitches = pitches();
  if (!playSafely(() => {
    if (exercise) updateClickLevel();
    for (let index = 0; index < notes.length; index += 1) {
      const when = start + index * stepLength;
      const note = Number(notes[index]);
      if (note) {
        let held = 0;
        while (notes[index + held + 1] === '-') held += 1;
        playNote(stringPitches[note - 1], { instrument, start: when, duration: Math.min(3, Math.max(0.14, stepLength * (1 + held))) });
      }
      if (exercise && index % subdivision === 0) playClick(when, index % (4 * subdivision) === 0);
    }
  })) return;

  let litNote;
  let litIndex = -1;
  const draw = () => {
    if (run !== sequenceRun) return;
    const currentTime = audio.currentTime;
    const latency = (audio.baseLatency || 0) + (audio.outputLatency || 0);
    const stamp = audio.getOutputTimestamp?.();
    const outputTime = stamp?.performanceTime ? stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000 : NaN;
    const lag = currentTime - outputTime;
    const audioTime = lag >= -0.05 && lag <= Math.max(0.25, latency + 0.05)
      ? Math.min(currentTime, outputTime)
      : currentTime - latency;
    const position = (audioTime - start) / stepLength;
    const index = Math.floor(position);
    if (index >= notes.length) { stopSequence(); onDone?.(); return; }
    const nextLit = index >= 0 && position - index < 0.83 ? index : -1;
    if (nextLit !== litIndex || (nextLit >= 0 && !litNote?.isConnected)) {
      litNote?.classList.remove('sounding');
      litIndex = nextLit;
      litNote = nextLit >= 0 ? view.querySelectorAll(selector)[nextLit] : null;
      litNote?.classList.add('sounding');
    }
    const beat = exercise && byId('exercise-beat');
    const beatLabel = `Beat ${index < 0 ? '—' : Math.floor(index / subdivision) % 4 + 1} / 4`;
    if (beat && beat.textContent !== beatLabel) beat.textContent = beatLabel;
    sequenceFrame = requestAnimationFrame(draw);
  };
  sequenceFrame = requestAnimationFrame(draw);
}

function updateQuiz(message) {
  quizMessage = message;
  if (byId('quiz-status')) byId('quiz-status').textContent = message;
}

function setPracticeStep(index) {
  selectStep(index);
  if (current[0] === 'practice' && current[1]) {
    current[1] = routine[currentStep].id;
    history.replaceState(history.state, '', `#practice/${current[1]}`);
  }
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (soundActions.has(action) && !event.isTrusted) return;
  if (action === 'install') {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      try { await prompt.prompt(); } catch { byId('install-dialog').showModal(); }
    } else byId('install-dialog').showModal();
  } else if (action === 'close-install') byId('install-dialog').close();
  else if (action === 'retry') requestProgress();
  else if (action === 'timer') {
    if (timerEnd) {
      remaining = Math.max(0, Math.ceil((timerEnd - timestamp()) / 1000));
      timerEnd = 0;
      clearInterval(timerInterval);
    } else {
      if (!remaining) remaining = routine[currentStep].minutes * 60;
      timerEnd = timestamp() + remaining * 1000;
      timerInterval = setInterval(tick, 250);
    }
    render(true);
  } else if (action === 'choose-step') {
    if (Number(id) !== currentStep) { setPracticeStep(Number(id)); render(true); }
  } else if (action === 'complete-step' || action === 'complete-lesson') {
    if (saving) return;
    const isStep = action === 'complete-step';
    const done = !(isStep ? todaySteps() : lessonsDone()).has(id);
    button.disabled = true;
    const saved = await saveProgress({ kind: isStep ? 'step' : 'lesson', id, done });
    button.disabled = false;
    if (!saved) return;
    if (isStep && done && routine[currentStep].id === id) {
      const next = routine.findIndex((step, index) => index > currentStep && !todaySteps().has(step.id));
      const first = routine.findIndex((step) => !todaySteps().has(step.id));
      setPracticeStep(next !== -1 ? next : first !== -1 ? first : currentStep);
    }
    if (['home', 'practice', 'lessons', 'progress'].includes(current[0])) {
      render(true);
      if (isStep && current[0] === 'practice') view.querySelector('[data-action="complete-step"]')?.focus({ preventScroll: true });
    }
    notify(done ? isStep && todaySteps().size === routine.length ? 'Your daily practice is complete.' : 'Progress saved.' : 'Completion removed.');
  } else if (action === 'level') { level = id; render(true); }
  else if (action === 'recap-tuning') { const tuning = tunings.find((item) => item.id === id); tuningId = id; key = tuning.root; quizTarget = null; quizMessage = ''; stopSequence(); render(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  else if (action.startsWith('eval-') && action !== 'eval-open') playAlongAction(action, id);
  else if (action === 'retry-library') loadLibrary(() => { if (current[0] === 'mezmur') render(); });
  else if (['mezmur-collection', 'mezmur-category', 'clear-search', 'toggle-favorite', 'melody-toggle', 'melody-restart', 'loop-line', 'song-string', 'practice-tools', 'record-take', 'discard-take', 'melody-continue', 'edit-pauses', 'toggle-pause', 'reset-pauses', 'eval-open', 'lyric-layout', 'sing-verse', 'sing-show-guess', 'sing-hide-guess', 'sing-edit', 'sing-reset'].includes(action)) {
    if (['melody-toggle', 'melody-restart', 'song-string', 'loop-line'].includes(action)) stopSequence();
    const result = mezmurAction(action, id, button);
    if (result === 'render') { render(true); if (action === 'clear-search') byId('song-search')?.focus(); }
    else if (typeof result === 'string') notify(result);
  }
  else if (action === 'song-tuning') { const tuning = tunings.find((item) => item.id === id); tuningId = id; key = tuning?.root ?? key; quizTarget = null; quizMessage = ''; location.hash = '#tuning'; }
  else if (action === 'load-video') {
    const song = findEntry(id);
    if (song?.video) {
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${song.video}`;
      frame.title = `${song.title} source recording`;
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      button.replaceWith(frame);
      frame.focus();
    }
  }
  else if (action === 'stop') stopSequence();
  else if (action === 'tuner-toggle') toggleTuner();
  else if (action === 'tuner-string') {
    tunerString = Number(id);
    view.querySelectorAll('.tuner-choice').forEach((item) => { const on = Number(item.dataset.id) === tunerString; item.classList.toggle('active', on); item.setAttribute('aria-pressed', on); });
    showTarget(tunerString >= 0 ? tunerString : tunerState.lastString);
    if (tunerString >= 0 && !tunerActive()) singleNote(pitches()[tunerString], voice, button);
  }
  else if (action === 'test-sound') testSound();
  else if (action === 'play-scale') sequence('123456', 480, { selector: '.string' });
  else if (action === 'play-exercise') {
    const lesson = lessons.find((item) => item.id === id);
    const tempo = byId('tempo');
    if (!tempo.reportValidity()) return;
    const bpm = Number(tempo.value) || lesson.bpm;
    const subdivision = Number(byId('subdivision').value);
    const pattern = lesson.variations ? lesson.variations.map((variation) => variation.pattern).join('') : lesson.pattern;
    sequence(pattern.replace(/\s/g, ''), 60_000 / bpm / subdivision, { subdivision, exercise: true, selector: '.pattern-note', onDone: () => recordTempo(lesson, bpm * subdivision) });
  } else if (action === 'play-variation') {
    const lesson = lessons.find((item) => item.id === current[1]);
    const variation = lesson?.variations?.[Number(id)];
    const tempo = byId('tempo');
    if (!variation || !tempo.reportValidity()) return;
    const subdivision = Number(byId('subdivision').value);
    sequence(variation.pattern.replace(/\s/g, ''), 60_000 / (Number(tempo.value) || lesson.bpm) / subdivision, { subdivision, exercise: true, selector: `.pattern-note[data-scope="v${id}"]` });
  } else if (action === 'check-new' || action === 'check-repeat') {
    const lesson = lessons.find((item) => item.id === id);
    if (!lesson) return;
    if (action === 'check-new' || checkTarget?.lesson !== lesson.id) {
      const groups = checkGroups(lesson);
      const answer = groups[Math.floor(Math.random() * groups.length)];
      const similar = groups.filter((group) => group !== answer && group.length === answer.length);
      const pool = (similar.length >= 2 ? similar : groups.filter((group) => group !== answer)).sort(() => Math.random() - 0.5).slice(0, 2);
      const options = [answer, ...pool].sort(() => Math.random() - 0.5);
      checkTarget = { lesson: lesson.id, options, answer: options.indexOf(answer), message: 'Listen, hum it back, then choose.' };
      render(true);
    }
    const tempo = Number(byId('tempo')?.value) || lesson.bpm;
    sequence(checkTarget.options[checkTarget.answer], 60_000 / tempo, { selector: '.check-none' });
  } else if (action === 'check-answer') {
    if (!checkTarget) return;
    const lesson = lessons.find((item) => item.id === checkTarget.lesson);
    const right = Number(id) === checkTarget.answer;
    const marks = lessonMarks(lesson.id);
    const saved = saveLessonMarks(lesson.id, { right: marks.right + (right ? 1 : 0), tries: marks.tries + 1 });
    const pattern = [...checkTarget.options[checkTarget.answer]].join(' ');
    checkTarget = { lesson: lesson.id, options: [], answer: -1, message: `${right ? 'Right' : `Not this time. It was ${pattern}`}. ${saved.right} of ${saved.tries} right so far.` };
    render(true);
    view.querySelector('[data-action="check-new"]')?.focus({ preventScroll: true });
  } else if (action === 'string-note') singleNote(pitches()[Number(id)], voice, button);
  else if (action === 'piano-note') {
    const note = Number(id);
    singleNote(note, 'piano', button);
    const related = pitches().map((pitch, index) => pitch % 12 === note % 12 ? index + 1 : 0).filter(Boolean);
    byId('piano-reading').textContent = `${noteName(note)} · ${frequency(note).toFixed(1)} Hz${related.length ? ` · Krar ${related.length === 1 ? 'string' : 'strings'} ${related.join(' / ')}` : ''}`;
  } else if (action === 'ear-new' || action === 'ear-repeat') {
    if (action === 'ear-repeat' && quizTarget === null) { updateQuiz('Choose “New mystery note” to start.'); return; }
    if (action === 'ear-new') quizTarget = Math.floor(Math.random() * 6);
    singleNote(pitches()[quizTarget], voice);
    updateQuiz('Hum the pitch, then choose a string below.');
  } else if (action === 'ear-answer') {
    if (quizTarget === null) { updateQuiz('Choose “New mystery note” to start.'); return; }
    if (quizTarget === Number(id)) {
      updateQuiz(`Correct! String ${quizTarget + 1} is ${stringNoteName(quizTarget)}.`);
      quizTarget = null;
    } else updateQuiz('Not quite. Hear the mystery note again and try another string.');
  }
});

document.addEventListener('change', (event) => {
  const { id, value } = event.target;
  if (id === 'click-track') {
    clickMuted = !event.target.checked;
    updateClickLevel();
  }
  if (playAlongChange(event.target)) return;
  if (mezmurChange(event.target)) return;
  if (event.target.dataset?.variation && current[0] === 'lessons') {
    const lesson = lessons.find((item) => item.id === current[1]);
    const ticked = new Set(lessonMarks(lesson.id).variations);
    if (event.target.checked) ticked.add(event.target.dataset.variation); else ticked.delete(event.target.dataset.variation);
    const variations = lesson.variations.map((variation) => variation.id).filter((item) => ticked.has(item));
    saveLessonMarks(lesson.id, { variations });
    event.target.closest('.variation')?.classList.toggle('ticked', event.target.checked);
    const count = byId('variation-count');
    if (count) count.textContent = `${variations.length} of ${lesson.variations.length} variations clean${variations.length === lesson.variations.length ? '. Mark the lesson complete when you are ready.' : ''}`;
    return;
  }
  if (id === 'tempo' && current[0] === 'lessons' && Number(value) >= 40 && Number(value) <= 180) { saveLessonMarks(current[1], { tempo: Number(value) }); refreshPlayAlong(); return; }
  if (id === 'subdivision' && current[0] === 'lessons') { refreshPlayAlong(); return; }
  if (!['tuning-select', 'key-select', 'octave-select', 'voice-select'].includes(id)) return;
  if (id === 'tuning-select') { tuningId = value; key = selectedTuning().root; }
  if (id === 'key-select') key = Number(value);
  if (id === 'octave-select') octave = Number(value);
  if (id === 'voice-select') voice = value;
  quizTarget = null;
  quizMessage = '';
  stopSequence();
  render(true);
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'click-volume') {
    clickVolume = Number(event.target.value);
    updateClickLevel();
  }
  mezmurInput(event.target);
  if (event.target.closest('#log-form')) logId = undefined;
});

document.addEventListener('submit', async (event) => {
  if (event.target.id !== 'log-form') return;
  event.preventDefault();
  if (saving) return;
  const form = event.target;
  const data = new FormData(form);
  const submit = form.querySelector('button[type="submit"]');
  logId ??= crypto.randomUUID();
  submit.disabled = true;
  const saved = await saveProgress({ kind: 'log', id: logId, minutes: Number(data.get('minutes')), note: String(data.get('note')) });
  submit.disabled = false;
  if (saved) { logId = undefined; if (current[0] === 'progress') render(true); notify('Practice logged.'); }
});

window.addEventListener('keydown', (event) => {
  if (event.isTrusted && current[0] === 'mezmur' && !byId('install-dialog').open && mezmurKeyboard(event)) return;
  if (event.isTrusted && current[0] === 'tuning' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && /^[1-6]$/.test(event.key) && !event.target.closest('input, select, textarea, [contenteditable], dialog') && !byId('install-dialog').open) {
    const index = Number(event.key) - 1;
    const button = view.querySelector(`[data-action="string-note"][data-id="${index}"]`);
    if (button) singleNote(pitches()[index], voice, button);
  }
});

function parkAudio() {
  stopPlayAlong();
  if (tunerActive()) { stopTuner(); if (current[0] === 'tuning') render(true); }
  const { state, starting } = soundStatus();
  if (state === 'not created' && !starting) return;
  soundHint = 'Tap any practice sound to restart audio after returning.';
  stopSequence();
  stopMelody();
  suspendSound();
}

// Safari (iPhone, iPad and installed PWAs) only starts or resumes Web Audio inside the
// call stack of a user gesture, so every trusted tap unlocks audio before any await.
for (const type of ['pointerdown', 'touchend', 'keydown']) {
  document.addEventListener(type, (event) => {
    if (!event.isTrusted) return;
    if (type === 'keydown' && !['Enter', ' ', '1', '2', '3', '4', '5', '6', 'k'].includes(event.key)) return;
    const target = event.target.closest?.('[data-action], .string, .piano-key, .tune-string');
    if (target) unlockAudio();
  }, { capture: true, passive: true });
}

window.addEventListener('hashchange', () => route());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) parkAudio();
});
window.addEventListener('pagehide', parkAudio);
soundEvents.addEventListener('change', updateSoundStatus);
soundEvents.addEventListener('interruption', () => {
  soundHint = 'Audio paused or was interrupted. Tap a practice sound to resume.';
  stopSequence();
});
window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt = event; });
window.addEventListener('appinstalled', () => { installPrompt = null; byId('install-button').hidden = true; });
window.addEventListener('online', () => { if (!serverSync) requestProgress(); });

byId('install-button').innerHTML = `${icon('download', 17)} <span>Install app</span>`;
view.insertAdjacentHTML('beforebegin', `<div class="sound-check">
  <button class="button button-outline" type="button" data-action="test-sound" aria-describedby="sound-detail">${icon('volume', 17)} <span id="sound-button-label"></span></button>
  <div class="sound-readout" role="status"><p id="sound-detail"></p><p id="sound-status"></p></div>
</div>`);
updateSoundStatus();
byId('install-icon').innerHTML = icon('download');
byId('close-install').innerHTML = icon('close');
if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) byId('install-button').hidden = true;
initMezmur({ icon, am, safe, badge, box, heading });
initPlayAlong({ icon, safe, box });
requestProgress();
route(Boolean(location.hash));
loadLibrary(() => { if (current[0] === 'home' || current[0] === 'mezmur' || current[0] === 'progress' || (current[0] === 'lessons' && current[1])) render(true); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
