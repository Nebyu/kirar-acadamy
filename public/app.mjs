import { lessons, routine, songs, tunings } from './catalog.mjs';
import { enableSound, frequency, noteName, noteNames, pitchClass, playClick, playNote, playTestTone, releaseSound, reportSoundError, setClickLevel, soundEvents, soundStatus, stopNotes } from './sound.mjs';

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
const soundActions = new Set(['test-sound', 'play-scale', 'play-exercise', 'string-note', 'piano-note', 'ear-new', 'ear-repeat']);

let current = ['home', ''];
let entries = [];
let loadState = 'loading';
let saving = false;
let tuningId = tunings[0].id;
let key = 0;
let octave = 4;
let voice = 'krar';
let query = '';
let filter = 'all';
let level = 'All';
let quizTarget = null;
let quizMessage = '';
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
const lessonsDone = () => new Set(entries.filter((entry) => entry.kind === 'lesson').map((entry) => entry.item));
const todaySteps = () => new Set(entries.filter((entry) => entry.kind === 'step' && entry.day === dayKey()).map((entry) => entry.item.split(':')[1]));
const minutesTotal = () => entries.reduce((total, entry) => total + entry.minutes, 0);
const tally = (day) => entries.filter((entry) => entry.day === day).reduce((total, entry) => total + entry.minutes, 0);
const textLink = (label, href) => `<a class="text-link" href="${href}">${label}${icon('arrow', 16)}</a>`;
const box = (name, variant = '') => `<span class="icon-box ${variant}">${icon(name)}</span>`;
const badge = (label, variant = '') => `<span class="badge ${variant}">${label}</span>`;
const pct = (currentValue, max) => Math.min(100, Math.round((currentValue / max) * 100));
const picked = (condition) => condition ? ' selected' : '';
const hasRecording = (song) => Boolean(song.audio || song.video);

function notify(message) {
  const toast = byId('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 4200);
}

function streak() {
  const date = new Date();
  const practiced = new Set(entries.filter((entry) => entry.minutes > 0).map((entry) => entry.day));
  if (!practiced.has(dayKey(date))) date.setDate(date.getDate() - 1);
  let days = 0;
  while (practiced.has(dayKey(date))) {
    days += 1;
    date.setDate(date.getDate() - 1);
  }
  return days;
}

function requestProgress() {
  loadState = 'loading';
  fetch('/api/progress', { cache: 'no-store' }).then(async (response) => {
    if (!response.ok) throw new Error('Progress service unavailable.');
    const result = await response.json();
    if (!Array.isArray(result.entries)) throw new Error('Progress service unavailable.');
    entries = result.entries;
    loadState = 'ready';
    if (!timerEnd && !current[1] && todaySteps().has(routine[currentStep].id)) selectStep(Math.max(0, routine.findIndex((step) => !todaySteps().has(step.id))));
  }).catch(() => { loadState = 'error'; }).finally(() => {
    if (['home', 'progress', 'practice', 'lessons'].includes(current[0]) && !activeSequence) render(true);
  });
}

async function saveProgress(input) {
  if (loadState !== 'ready') {
    notify('Reconnect or reload progress before saving.');
    return false;
  }
  if (saving) return false;
  saving = true;
  try {
    const response = await fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day: dayKey(), ...input }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not save progress.');
    const item = result.entry?.item || result.removed;
    entries = entries.filter((entry) => entry.kind !== input.kind || entry.item !== item);
    if (result.entry) entries.unshift(result.entry);
    return true;
  } catch (error) {
    notify(error.message === 'Failed to fetch' ? 'Could not save offline. Try again when you’re connected.' : error.message);
    return false;
  } finally { saving = false; }
}

function storageStatus() {
  if (loadState === 'loading') return '<p class="quiet storage" role="status">Loading your practice journal…</p>';
  if (loadState === 'error') return '<p class="storage error" role="status">Progress couldn’t load. You can still use the practice tools. <button class="text-button" type="button" data-action="retry">Retry</button></p>';
  return '';
}

function heading(eyebrow, title, description, extra = '') {
  return `<header class="page-heading"><div><p class="eyebrow"><span></span>${eyebrow}</p><h1>${title}</h1><p class="page-deck">${description}</p></div>${extra}</header>`;
}

function home() {
  const completed = lessonsDone();
  const next = lessons.find((lesson) => !completed.has(lesson.id));
  const checked = todaySteps().size;
  const dailyLabel = checked === routine.length ? 'Review today’s practice' : checked || timerEnd || remaining < routine[currentStep].minutes * 60 ? 'Resume practice' : 'Start today’s practice';
  return `
    <section class="hero" aria-labelledby="hero-heading">
      <picture><img class="hero-art" src="/.netlify/images?url=/img/krar-hero.png&w=1240&fm=webp" srcset="/.netlify/images?url=/img/krar-hero.png&w=720&fm=webp 720w, /.netlify/images?url=/img/krar-hero.png&w=1240&fm=webp 1240w" sizes="(max-width: 680px) 100vw, 69vw" alt="A wooden Ethiopian krar beside an ivory netela with woven tibeb bands" fetchpriority="high"></picture>
      <div class="hero-content"><p class="eyebrow hero-kicker"><span></span> ETHIOPIAN ORTHODOX HERITAGE EDITION</p>
        <h1 id="hero-heading">Krar Academy</h1>
        <p class="motto amharic" lang="am">ተማር <b>•</b> ተለማመድ <b>•</b> ዘምር</p>
        <p class="motto-en">Learn <i>·</i> Practice <i>·</i> Sing</p>
        <p class="hero-deck">Learn the Ethiopian six-string krar and carry the tradition of Orthodox mezmur into your daily practice.</p>
        <a class="button button-gold" href="#practice">${icon('play', 17)} ${dailyLabel} ${icon('arrow', 17)}</a>
      </div><div class="hero-edge" aria-hidden="true"></div>
    </section>
    <div class="dashboard">
      <section class="panel daily-card" aria-labelledby="daily-title">
        <div class="panel-head"><div class="section-label">${box('calendar')}<div><p class="eyebrow">DAILY ROUTINE</p><h2 id="daily-title">Today’s practice</h2></div></div>${badge(`${icon('clock', 15)} 30 min`, 'duration')}</div>
        <p class="section-intro">A guided session for your hands, ear and voice.</p>
        <div class="home-steps">${[['01', 'Tune & warm up', '7 min', 0, 2], ['02', 'Build technique', '16 min', 2, 5], ['03', 'Mezmur & reflection', '7 min', 5, 7]].map(([number, title, duration, start, end]) => `<a href="#practice/${routine[start].id}" class="home-step"><span class="step-count">${routine.slice(start, end).every((step) => todaySteps().has(step.id)) ? icon('check', 16) : number}</span><strong>${title}</strong><span>${duration}</span>${icon('chevron', 15)}</a>`).join('')}</div>
        ${checked ? `<p class="quiet home-progress">${checked} of ${routine.length} steps completed today</p>` : ''}
      </section>
      <section class="panel progress-card" aria-labelledby="home-progress-title">
        <div class="panel-head"><div class="section-label">${box('chart', 'green-box')}<div><p class="eyebrow">YOUR JOURNEY</p><h2 id="home-progress-title">Learning progress</h2></div></div></div>
        <div class="home-stats"><div><strong>${loadState === 'ready' ? completed.size : '—'}<small> / ${lessons.length}</small></strong><span>Lessons complete</span></div><div><strong>${loadState === 'ready' ? streak() : '—'}</strong><span>Day streak</span></div></div>
        <div class="meter" role="progressbar" aria-label="Curriculum completed" aria-valuenow="${completed.size}" aria-valuemax="${lessons.length}"><span style="--fill:${pct(completed.size, lessons.length)}%"></span></div>
        <div class="progress-bottom"><span>${loadState === 'ready' ? pct(completed.size, lessons.length) + '% complete' : 'Practice journal'}</span>${textLink('View progress', '#progress')}</div>
      </section>
    </div>
    <section class="quick-section" aria-labelledby="learn-heading"><div class="quick-head"><div><p class="eyebrow"><span></span> THE ACADEMY</p><h2 id="learn-heading">Keep learning</h2></div>${textLink('View all lessons', '#lessons')}</div>
      <div class="quick-grid">
        <a class="quick-card featured-quick" href="#lessons${next ? `/${next.id}` : ''}">${box('book')}<div><p class="eyebrow">${next ? `LESSON ${String(lessons.indexOf(next) + 1).padStart(2, '0')} · ${next.level.toUpperCase()}` : 'CURRICULUM'}</p><h3>${next?.title || 'Revisit a lesson'}</h3><span>${next?.description || 'Return to any part of the learning path.'}</span></div>${icon('arrow', 20)}</a>
        <a class="quick-card" href="#tuning">${box('sliders')}<div><p class="eyebrow">${am('ቅኝት')}</p><h3>Tuning studio</h3><span>Explore ten qenet charts.</span></div>${icon('arrow', 18)}</a>
        <a class="quick-card" href="#mezmur">${box('music')}<div><p class="eyebrow">${am('መዝሙር')}</p><h3>Mezmur library</h3><span>Study and listen to hymns.</span></div>${icon('arrow', 18)}</a>
      </div>
    </section>
    <section class="panel goals" aria-labelledby="goals-heading"><div><p class="eyebrow">FROM FIRST NOTE TO MEZMUR</p><h2 id="goals-heading">Learning goals</h2></div><div class="goal-links">${[['first-strings', 'Play six clear notes'], ['sing-and-play', 'Sing while you play'], ['accompaniment', 'Accompany a congregation']].map(([id, title], index) => `<a href="#lessons/${id}"><span class="step-count ${completed.has(id) ? 'is-done' : ''}"${completed.has(id) ? ' aria-label="Completed"' : ''}>${completed.has(id) ? icon('check', 15) : String(index + 1).padStart(2, '0')}</span><strong>${title}</strong>${icon('chevron', 14)}</a>`).join('')}</div></section>
    <aside class="scripture"><img src="/img/cross.svg" alt="" width="48" height="48"><div><p lang="am" class="amharic">ሁሉን ለእግዚአብሔር ክብር አድርጉ።</p><p>“Do all to the glory of God.” <cite>— 1 Corinthians 10:31</cite></p></div></aside>`;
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
    <div class="filters" aria-label="Lesson level">${['All', 'Beginner', 'Intermediate', 'Advanced'].map((item) => `<button class="filter ${item === level ? 'active' : ''}" type="button" data-action="level" data-id="${item}" aria-pressed="${item === level}">${item}</button>`).join('')}</div>
    <div class="lesson-grid">${lessons.filter((lesson) => level === 'All' || lesson.level === level).map((lesson) => `<a class="panel lesson-card" href="#lessons/${lesson.id}"><div class="panel-head"><span class="step-count ${done.has(lesson.id) ? 'is-done' : ''}">${done.has(lesson.id) ? icon('check', 18) : String(lessons.indexOf(lesson) + 1).padStart(2, '0')}</span>${badge(lesson.level)}</div><h2>${lesson.title}</h2><p>${lesson.description}</p><span class="text-link">${done.has(lesson.id) ? 'Review lesson' : 'Open lesson'} ${icon('arrow', 17)}</span></a>`).join('')}</div>`;
}

function lessonDetail(lesson) {
  const done = lessonsDone().has(lesson.id);
  const next = lessons[lessons.indexOf(lesson) + 1];
  return `<a href="#lessons" class="back-link">${icon('left', 17)} All lessons</a>${heading(`${lesson.level.toUpperCase()} · LESSON ${String(lessons.indexOf(lesson) + 1).padStart(2, '0')}`, lesson.title, lesson.description, done ? badge(`${icon('check', 16)} Completed`, 'green-box') : '')}${storageStatus()}
    <div class="detail-grid"><section class="panel padded"><div class="section-label">${box('book')}<div><p class="eyebrow">PRACTICE GUIDE</p><h2>What to do</h2></div></div><ol class="lesson-directions">${lesson.focus.map((instruction, index) => `<li><span class="step-count">${String(index + 1).padStart(2, '0')}</span><span>${instruction}</span></li>`).join('')}</ol><div class="actions">
    <button class="button ${done ? 'button-outline' : 'button-primary'}" type="button" data-action="complete-lesson" data-id="${lesson.id}">${icon('check', 17)} ${done ? 'Undo completion' : 'Mark lesson complete'}</button>${next ? textLink('Next lesson', `#lessons/${next.id}`) : ''}</div></section>
    <section class="panel padded"><div class="section-label">${box('music')}<div><p class="eyebrow">ORIGINAL EXERCISE</p><h2>Play the pattern</h2></div></div><p class="quiet">${selectedTuning().name} · ${noteNames[key]}${octave} · <a href="#tuning">Change tuning</a></p><div class="notation pattern" aria-label="Numbered practice exercise">${lesson.pattern.split(' ').map((group) => `<span class="pattern-group">${[...group].map((note) => `<span class="pattern-note">${note}</span>`).join('')}</span>`).join('')}</div><div class="settings lesson-settings"><label>Tempo (BPM)<input type="number" id="tempo" min="40" max="180" step="1" value="${lesson.bpm}"></label><label>Notes per beat<select id="subdivision"><option value="1">1 note</option><option value="2">2 notes</option></select></label></div>
    <div class="settings metronome-settings"><div><label class="check-label"><input type="checkbox" id="click-track"${clickMuted ? '' : ' checked'}> Metronome click</label><span class="quiet metronome-beat" id="exercise-beat">Beat — / 4</span></div><label>Metronome volume<input type="range" id="click-volume" min="0" max="100" value="${clickVolume}"></label></div>
    <div class="actions"><button class="button button-primary" type="button" data-action="play-exercise" data-id="${lesson.id}">${icon('play', 16)} Play exercise</button><button class="button button-icon" type="button" aria-label="Stop playback" data-action="stop">${icon('stop', 17)}</button></div>
    ${lesson.id === 'ear-training' ? textLink('Open the ear quiz', '#tuning/ear') : ['mezmur-phrasing', 'accompaniment'].includes(lesson.id) ? textLink('Open the mezmur library', '#mezmur') : ''}</section></div>`;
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

function tuningPage() {
  const tuning = selectedTuning();
  return `${heading('THE TUNING STUDIO', `Tuning <span class="title-am">${am('ቅኝት')}</span>`, 'Set a qenet, hear the six strings and find the same pitches on the piano.')}
    <section class="panel padded tuning-controls"><div class="section-label">${box('sliders')}<div><p class="eyebrow">YOUR INSTRUMENT</p><h2>Choose a qenet</h2></div></div><div class="settings tuning-settings"><label>Qenet (tuning)<select id="tuning-select">${tunings.map((item) => `<option value="${item.id}"${picked(item.id === tuningId)}>${item.name} · ${item.am}</option>`).join('')}</select></label><label>Key<select id="key-select">${noteNames.map((name, index) => `<option value="${index}"${picked(key === index)}>${name}</option>`).join('')}</select></label><label>Octave<select id="octave-select">${[2,3,4,5].map((value) => `<option${picked(octave === value)}>${value}</option>`).join('')}</select></label><label>String sound<select id="voice-select"><option value="krar"${picked(voice === 'krar')}>Krar-like</option><option value="piano"${picked(voice === 'piano')}>Piano-like</option></select></label></div><p class="quiet">The ten supplied teaching charts use equal-tempered reference pitches and include variants. For a physical krar, use a safe register and take guidance from a teacher.</p></section>
    <div class="instrument-grid"><section class="panel padded krar-panel"><div class="section-label">${box('music')}<div><p class="eyebrow">${am(tuning.am)}</p><h2>Six-string krar</h2></div></div><p class="quiet">Tap a string or use keyboard numbers 1–6.</p><div class="strings">${pitches().map((pitch, index) => `<button type="button" class="string" data-action="string-note" data-id="${index}" aria-label="String ${index + 1}: ${noteName(pitch)}"><span class="string-number">${index + 1}</span><span class="string-wire"></span><strong>${noteName(pitch)}</strong></button>`).join('')}</div><div class="actions"><button type="button" class="button button-primary" data-action="play-scale">${icon('play', 16)} Play scale</button><button class="button button-icon" type="button" aria-label="Stop playback" data-action="stop">${icon('stop', 17)}</button></div></section>
    <section class="panel padded piano-panel"><div class="section-label">${box('piano')}<div><p class="eyebrow">PITCH REFERENCE</p><h2>Interactive piano</h2></div></div><p class="quiet">Gold dots mark pitches in the selected qenet. Swipe for higher notes.</p><div class="piano-scroll" tabindex="0" aria-label="Scrollable two-octave piano"><div class="piano-board">${pianoKeys()}</div></div><p id="piano-reading" class="quiet" aria-live="polite">Tap a key to hear its pitch. Reference: A4 = 440 Hz.</p></section></div>
    <section class="panel padded ear-panel" id="ear-tool"><div class="section-label">${box('wave', 'green-box')}<div><p class="eyebrow">EAR & VOICE</p><h2>Find the mystery string</h2></div></div><p>Listen, hum the note softly, then choose the string you heard.</p><div class="actions"><button type="button" class="button button-primary" data-action="ear-new">${icon('volume', 17)} New mystery note</button><button type="button" class="button button-outline" data-action="ear-repeat">Hear again</button></div><div class="quiz-answers">${pitches().map((pitch, index) => `<button class="button button-outline" type="button" data-action="ear-answer" data-id="${index}" aria-label="Guess string ${index + 1}">${index + 1}</button>`).join('')}</div><p class="quiet" id="quiz-status" aria-live="polite">${quizMessage || 'Start with a mystery note.'}</p></section>`;
}

function songCards() {
  const term = query.trim().toLocaleLowerCase();
  const visible = songs.filter((song) => (filter === 'all' || (filter === 'scores' ? song.notation : hasRecording(song))) && `${song.title} ${song.am} ${tunings.find((item) => item.id === song.tuning)?.name || ''}`.toLocaleLowerCase().includes(term));
  if (!visible.length) return `<div class="panel padded empty">${box('search')}<h2>No hymns found</h2><p>Try a different title or change the library filter.</p><button type="button" class="button button-outline" data-action="clear-search">Clear search</button></div>`;
  return visible.map((song) => `<a class="panel song-card" href="#mezmur/${song.id}"><div class="panel-head">${box(hasRecording(song) ? 'volume' : 'music', hasRecording(song) ? 'green-box' : '')}${badge(hasRecording(song) ? 'Source recording' : 'Numbered score', hasRecording(song) ? 'green-box' : '')}</div><h2 class="amharic" lang="am">${song.am}</h2><p>${song.title}</p><div class="song-card-bottom"><span>${tunings.find((item) => item.id === song.tuning)?.name || 'Church archive'}</span>${icon('arrow', 20)}</div></a>`).join('');
}

function library() {
  return `${heading('HYMNS & REPERTOIRE', `Mezmur library <span class="title-am">${am('መዝሙር')}</span>`, 'Study numbered krar scores from the teaching notebook and listen to source recordings from the church archive.')}
    <div class="library-controls"><div class="filters" aria-label="Library collection">${[['all','All hymns'],['scores','Numbered scores'],['recordings','Source recordings']].map(([id, label]) => `<button type="button" class="filter ${id === filter ? 'active' : ''}" data-action="song-filter" data-id="${id}" aria-pressed="${id === filter}">${label}</button>`).join('')}</div><label class="search">${icon('search', 18)}<input id="song-search" type="search" placeholder="Search hymns…" value="${safe(query)}" aria-label="Search hymns"></label></div>
    <div id="song-results" class="lesson-grid">${songCards()}</div><p class="library-note quiet">Notebook scores group notes and repeat marks but don’t specify every duration. The academy does not synthesize these scores as if they were verified melodies.</p>`;
}

function songDetail(song) {
  const tuning = tunings.find((item) => item.id === song.tuning);
  const recording = hasRecording(song);
  const lyricStatus = !song.lyrics ? 'missing' : song.lyricStatus === 'complete' ? 'complete' : 'partial';
  const lyricLabels = { complete: 'Complete transcription', partial: 'Partial lyrics', missing: 'Lyrics missing' };
  const sourceNeeded = song.notation ? 'The original teaching-book page cited below, plus any continuation pages, is needed to verify the full text.' : 'A lyric sheet or booklet for this exact archive track is needed. The recording link is not a lyric source.';
  const lyrics = `<section class="panel padded" aria-labelledby="mezmur-lyrics"><div class="section-label">${box('book')}<div><p class="eyebrow">${lyricLabels[lyricStatus]}</p><h2 id="mezmur-lyrics">${song.lang === 'gez' ? 'Ge’ez lyrics' : song.lang === 'am' ? 'Amharic lyrics' : 'Lyrics'}</h2></div></div>
    ${song.lyrics ? `<div class="lyrics amharic" lang="${song.lang}">${safe(song.lyrics)}</div>` : ''}
    ${song.lyricSource ? `<p class="quiet lyric-source">${lyricStatus === 'complete' ? 'Lyric source' : 'Excerpt attribution'}: ${safe(song.lyricSource)}.</p>` : ''}
    ${lyricStatus !== 'complete' ? `<p class="quiet lyric-source">${sourceNeeded}</p>` : ''}</section>`;
  const score = !song.notation ? '' : `<section class="panel padded" aria-labelledby="mezmur-score"><div class="section-label">${box('music')}<div><p class="eyebrow">STRING NUMBERS 1–6</p><h2 id="mezmur-score">Krar notation</h2></div></div><pre class="notation source-notation"><span>${safe(song.notation)}</span></pre><p class="quiet">An underscore marks an underlined note in the transcription. Repeat marks are retained. The score doesn’t specify every duration.</p></section>`;
  const player = !recording ? '' : `<section class="panel padded source-player"><div class="section-label">${box('volume', 'green-box')}<div><p class="eyebrow">LISTEN</p><h2>Source recording</h2></div></div><p class="quiet">${safe(song.recordingCredit || song.source)}${song.notation ? ' · This recording has not been matched to the teaching score.' : ''}</p>
    ${song.audio ? `<audio controls preload="none" src="${song.audio}" aria-label="${song.title} source recording"></audio><p class="quiet" id="audio-status" aria-live="polite">If the player doesn’t load, <a href="${song.audio}" target="_blank" rel="noopener">open the recording directly</a>.</p>` : `<div class="actions" id="video-player"><button class="button button-primary" type="button" data-action="load-video" data-id="${song.id}">${icon('play', 16)} Load video</button><a href="${song.link}" target="_blank" rel="noopener" class="text-link">Watch on YouTube ${icon('external', 16)}</a></div>`}</section>`;
  return `<a href="#mezmur" class="back-link">${icon('left', 17)} Mezmur library</a>${heading(song.notation ? 'NUMBERED KRAR SCORE' : 'CHURCH ARCHIVE RECORDING', am(song.am), song.title, badge(recording ? 'Source recording' : 'Reading practice'))}
    <div class="mezmur-study${score ? ' detail-grid' : ''}">${lyrics}${score}</div>
    <div${player ? ' class="detail-grid"' : ''}><section class="panel padded"><div class="section-label">${box('sliders')}<div><p class="eyebrow">TUNING & SOURCE</p><h2>Study notes</h2></div></div><h3>Qenet</h3><p>${tuning ? `${tuning.name} · ${am(tuning.am)}` : 'Not identified in the source recording.'}</p>${tuning ? `<button type="button" class="button button-outline" data-action="song-tuning" data-id="${tuning.id}">${icon('sliders', 16)} Open in tuning studio</button>` : '<p class="quiet">A matching numbered krar transcription is not available yet.</p>'}${song.notation ? `<h3>Textbook score reference</h3><p>${safe(song.source)}</p>` : ''}${song.link ? `<h3>Recording reference</h3><p><a href="${song.link}" target="_blank" rel="noopener">${safe(song.recordingCredit || song.source)}</a></p>` : ''}</section>${player}</div>`;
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
    <section class="panel padded"><div class="section-label">${box('plus', 'green-box')}<div><p class="eyebrow">PRACTICE LOG</p><h2>Log extra practice</h2></div></div><p class="quiet">Guided steps count when you mark them complete. Use this form for practice outside those steps.</p><form id="log-form" class="log-form"><label>Minutes practiced<input type="number" name="minutes" min="1" max="300" value="15" required></label><label>Reflection <span class="quiet">(optional)</span><textarea name="note" rows="3" maxlength="350" placeholder="What improved? What needs work?"></textarea></label><button class="button button-primary" type="submit"${loadState !== 'ready' ? ' disabled' : ''}>${icon('plus', 17)} Save practice</button></form></section></div>
    <section class="panel padded history"><h2>Practice history</h2>${history.length ? history.map(([day, records]) => `<div class="history-row"><div><strong>${dateLabel(dateFromDay(day), { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</strong><span>${records.filter((entry) => entry.kind === 'step').length} guided steps · ${records.filter((entry) => entry.kind === 'log').length} extra sessions</span>${records.filter((entry) => entry.note).map((entry) => `<p>${safe(entry.note)}</p>`).join('')}</div>${badge(`${records.reduce((total, entry) => total + entry.minutes, 0)} min`)}</div>`).join('') : '<p class="quiet">Your practice history appears here once you complete a guided step or log a session.</p>'}<p class="quiet small">Progress is saved on this site for this browser. Clearing your site cookies or using another browser starts a separate journal.</p></section>`;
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
    const song = songs.find((item) => item.id === detail);
    view.innerHTML = song ? songDetail(song) : library();
  } else view.innerHTML = home();

  if (active?.id) byId(active.id)?.focus({ preventScroll: true });
  else if (active?.dataset.action) [...view.querySelectorAll('[data-action]')].find((item) => item.dataset.action === active.dataset.action && item.dataset.id === active.dataset.id)?.focus({ preventScroll: true });

  const hero = view.querySelector('.hero-art');
  if (hero) {
    const fallback = () => { hero.removeAttribute('srcset'); hero.src = '/img/krar-hero-fallback.webp'; };
    hero.addEventListener('error', fallback, { once: true });
    if (hero.complete && !hero.naturalWidth) fallback();
  }
  const audio = view.querySelector('audio');
  audio?.addEventListener('play', stopSequence);
  audio?.addEventListener('error', () => {
    const status = byId('audio-status');
    if (status) status.firstChild.textContent = 'The archive player couldn’t load this recording. Try to ';
  });
}

function route(moveFocus = true) {
  if (location.hash === '#main') return;
  const [page, detail = ''] = location.hash.slice(1).split('/');
  stopSequence();
  current = [routes.some(([id]) => id === page) || page === 'practice' ? page : 'home', detail];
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
  render();
  if (moveFocus) {
    window.scrollTo(0, 0);
    const target = page === 'tuning' && detail === 'ear' ? byId('ear-tool') : view.querySelector('h1');
    if (target) {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (target.id === 'ear-tool') target.scrollIntoView({ block: 'start' });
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

async function sequence(notes, interval, { selector, subdivision = 1, exercise = false }) {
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
    if (index >= notes.length) { stopSequence(); return; }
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
  else if (action === 'song-filter') { filter = id; render(true); }
  else if (action === 'clear-search') { query = ''; filter = 'all'; render(); byId('song-search')?.focus(); }
  else if (action === 'song-tuning') { tuningId = id; quizTarget = null; quizMessage = ''; location.hash = '#tuning'; }
  else if (action === 'load-video') {
    const song = songs.find((item) => item.id === id);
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
  else if (action === 'test-sound') testSound();
  else if (action === 'play-scale') sequence('123456', 480, { selector: '.string' });
  else if (action === 'play-exercise') {
    const lesson = lessons.find((item) => item.id === id);
    const tempo = byId('tempo');
    if (!tempo.reportValidity()) return;
    const bpm = Number(tempo.value) || lesson.bpm;
    const subdivision = Number(byId('subdivision').value);
    sequence(lesson.pattern.replace(/\s/g, ''), 60_000 / bpm / subdivision, { subdivision, exercise: true, selector: '.pattern-note' });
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
      updateQuiz(`Correct! String ${quizTarget + 1} is ${noteName(pitches()[quizTarget])}.`);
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
  if (!['tuning-select', 'key-select', 'octave-select', 'voice-select'].includes(id)) return;
  if (id === 'tuning-select') tuningId = value;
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
  if (event.target.id === 'song-search') {
    query = event.target.value;
    byId('song-results').innerHTML = songCards();
  }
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
  if (event.isTrusted && current[0] === 'tuning' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && /^[1-6]$/.test(event.key) && !event.target.closest('input, select, textarea, [contenteditable], dialog') && !byId('install-dialog').open) {
    const index = Number(event.key) - 1;
    const button = view.querySelector(`[data-action="string-note"][data-id="${index}"]`);
    if (button) singleNote(pitches()[index], voice, button);
  }
});

function parkAudio() {
  const { state, starting } = soundStatus();
  if (state === 'not created' && !starting) return;
  soundHint = 'Tap any practice sound to restart audio after returning.';
  stopSequence();
  releaseSound();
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
window.addEventListener('online', () => { if (loadState === 'error') requestProgress(); });

byId('install-button').innerHTML = `${icon('download', 17)} <span>Install app</span>`;
view.insertAdjacentHTML('beforebegin', `<div class="sound-check">
  <button class="button button-outline" type="button" data-action="test-sound" aria-describedby="sound-detail">${icon('volume', 17)} <span id="sound-button-label"></span></button>
  <div class="sound-readout" role="status"><p id="sound-detail"></p><p id="sound-status"></p></div>
</div>`);
updateSoundStatus();
byId('install-icon').innerHTML = icon('download');
byId('close-install').innerHTML = icon('close');
if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) byId('install-button').hidden = true;
route(Boolean(location.hash));
requestProgress();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
