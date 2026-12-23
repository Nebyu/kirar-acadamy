// Mezmur library views and the numbered-notation melody player.
import { libraryUrl, qenetLetters, tunings } from './catalog.mjs';
import { MelodyPlayer, RAMP_STEP, assignPitches, buildEvents, effectiveBpm, parseNotation } from './melody.mjs';
import { playNote, enableSound, soundEvents } from './sound.mjs';
import { PAUSE_LENGTHS, gapKey, longLines, normalizeLength, pauseLabel, pauseMap, pausesEdited, resetPauses, songPauseKeys, togglePause } from './pauses.mjs';
import { midiFromHz, startTuner, stopTuner, tunerActive } from './tuner.mjs';
import { expectedFromEvents } from './evaluate.mjs';
import { playAlongPanel, stopPlayAlong } from './playalong.mjs';
import { clearSung, handleSing, handleSingChange, initSing, leaveSing, lightSung, nextVerse, studyMarkup, sungRows } from './sing-along.mjs';
import { favorites, mezmurHistory, playerPrefs, recordMezmurPractice, savePlayerPrefs, saveSongPrefs, songPrefs, toggleFavorite } from './store.mjs';

let library = null;
let versions = [];
let loadError = '';
let loading;
const state = { query: '', collection: 'all', category: 'all' };
const player = new MelodyPlayer();
let activeSong = null;
let practiceStart = 0;
let ui;

export const libraryState = () => ({ ready: Boolean(library), error: loadError });
export const libraryData = () => library;

export function loadLibrary(onReady) {
  loading ??= fetch(libraryUrl).then((response) => {
    if (!response.ok) throw new Error(`Library request failed (${response.status}).`);
    return response.json();
  }).then((data) => { library = data; versions = songVersions(data); }).catch((error) => { loadError = error.message; loading = undefined; }).finally(onReady);
  return loading;
}

const qenetOf = (id) => tunings.find((tuning) => tuning.id === id);
const allEntries = () => library ? [...library.songs, ...library.recommended, ...library.lyricsOnly] : [];
// A second notation of a song already in the library (library.versions). It shares the
// song's words and has its own page, but is not listed or counted as another mezmur.
const songVersions = (data) => (data.versions || []).flatMap((version) => {
  const song = data.songs.find((entry) => entry.id === version.versionOf);
  return song ? [{ ...song, verification: undefined, ...version }] : [];
});
export const findEntry = (id) => allEntries().find((entry) => entry.id === id) || versions.find((entry) => entry.id === id)
  || allEntries().find((entry) => entry.aliases?.includes(id));
const favoriteId = (entry) => entry.versionOf || entry.id;
function versionSwitch(entry) {
  const song = entry.versionOf ? findEntry(entry.versionOf) : entry;
  const set = [song, ...versions.filter((version) => version.versionOf === song.id)];
  if (set.length < 2) return '';
  return `<nav class="version-switch" aria-label="Notation versions">${set.map((version, index) => `<a class="chip${version.id === entry.id ? ' active' : ''}" href="#mezmur/${version.id}"${version.id === entry.id ? ' aria-current="page"' : ''}>Version ${index + 1} · ${ui.am(qenetOf(version.qenet).am)}</a>`).join('')}</nav>`;
}
const lyricText = (entry) => (entry.lyrics || []).flatMap((section) => section.lines).join(' ');
const partLabel = { chorus: 'Chorus · አዝማች', verse: 'Verse', translation: 'Translation · ትርጉም' };
// Thematic categories (library.categories): every entry carries one category id.
export const categoryOf = (id) => library?.categories?.find((category) => category.id === id);
const lyricEntries = () => library ? [...library.songs, ...library.lyricsOnly] : [];
const haystacks = new WeakMap();

function haystackOf(entry) {
  let text = haystacks.get(entry);
  if (text === undefined) {
    const qenet = qenetOf(entry.qenet);
    const category = categoryOf(entry.category);
    text = [entry.title, entry.titleLatin, entry.composer, lyricText(entry), qenet?.name, qenet?.am, qenet?.bookName, `${qenet?.number ?? ''}`, category?.name, category?.nameEn].join(' ').toLocaleLowerCase();
    haystacks.set(entry, text);
  }
  return text;
}

function matches(entry, term) {
  if (!term) return true;
  const haystack = haystackOf(entry);
  return term.split(/\s+/).every((word) => haystack.includes(word));
}

function collectionEntries(collection) {
  if (!library) return [];
  if (collection === 'all') return library.songs;
  if (collection === 'favorites') { const set = favorites(); return allEntries().filter((entry) => set.has(entry.id) || entry.aliases?.some((id) => set.has(id))); }
  if (collection === 'recent') {
    const seen = new Set();
    return mezmurHistory().map((item) => item.id).filter((id) => !seen.has(id) && seen.add(id)).map(findEntry).filter(Boolean);
  }
  if (collection === 'pending') return library.songs.filter((song) => song.lyricsStatus !== 'complete');
  if (collection === 'recommended') return library.recommended;
  if (collection === 'lyrics-only') return library.lyricsOnly;
  return [...library.songs, ...library.recommended].filter((entry) => entry.qenet === collection);
}

function row(entry) {
  const { am, icon } = ui;
  const qenet = qenetOf(entry.qenet);
  const fav = favorites().has(entry.id);
  const recordingOnly = entry.collection === 'lyrics-only' && !entry.lyrics?.length;
  const kind = entry.collection === 'recommended' ? 'Title only' : recordingOnly ? 'Recording' : entry.collection === 'lyrics-only' ? 'Lyrics only' : entry.lyricsStatus !== 'complete' ? 'Lyrics pending' : entry.notationStatus === 'partial' ? 'Opening notes' : '';
  return `<a class="song-row" href="#mezmur/${entry.id}">
    <span class="song-num">${entry.number ? String(entry.number).padStart(2, '0') : icon(recordingOnly ? 'volume' : 'book', 16)}</span>
    <span class="song-row-main"><strong class="amharic" lang="am">${ui.safe(entry.title)}</strong><small>${ui.safe(entry.titleLatin || entry.composer || '')}</small></span>
    <span class="song-row-meta">${qenet ? `<span class="qenet-tag">${qenet.number} · ${am(qenet.am)}</span>` : ''}${kind ? `<span class="status-tag">${kind}</span>` : ''}${fav ? `<span class="fav-dot" aria-label="Favorite">★</span>` : ''}</span>
  </a>`;
}

export function libraryResults() {
  const term = state.query.trim().toLocaleLowerCase();
  const byCategory = state.category !== 'all';
  // "All" lists the notated songs; with a search or a category it opens up to every mezmur with lyrics.
  const base = state.collection === 'all' ? (term ? allEntries() : byCategory ? lyricEntries() : library.songs) : collectionEntries(state.collection);
  const pool = byCategory ? base.filter((entry) => entry.category === state.category) : base;
  const visible = pool.filter((entry) => matches(entry, term));
  if (!visible.length) return `<div class="panel padded empty"><h2>No mezmur found</h2><p>Try another title, a lyric phrase, a qenet or a category.</p><button type="button" class="button button-outline" data-action="clear-search">Clear search</button></div>`;
  const note = state.collection === 'recommended' ? '<p class="quiet collection-note">Recommended by the textbook for each qenet. Lyrics and notation are not printed there yet; they stay here until verified.</p>'
    : state.collection === 'pending' ? '<p class="quiet collection-note">Notation and tuning are verified, but a few lyric words could not be read and are marked […]. They stay here until checked against a printed copy.</p>'
    : state.collection === 'lyrics-only' ? '<p class="quiet collection-note">Mezmur words for singing and reading. Their qenet and notation are not verified, so they have no melody playback. Most are not yet proofread.</p>' : '';
  const shown = visible.length > 300 && !term ? visible.slice(0, 300) : visible;
  const more = shown.length < visible.length ? `<p class="quiet collection-note">Showing 300 of ${visible.length}. Search or pick a category to narrow the list.</p>` : '';
  return `${note}<p class="quiet result-count" aria-live="polite">${visible.length} mezmur</p><div class="song-list">${shown.map(row).join('')}</div>${more}`;
}

export function libraryView() {
  const { heading, am, icon, safe } = ui;
  if (!library) return `${heading('HYMNS & REPERTOIRE', `Mezmur <span class="title-am">${am('መዝሙር')}</span>`, loadError ? 'The library could not load. Connect once to cache it for offline use.' : 'Loading the library…')}${loadError ? '<button class="button button-outline" type="button" data-action="retry-library">Try again</button>' : ''}`;
  const counts = (id) => library.songs.filter((song) => song.qenet === id).length;
  const chip = (id, label, count) => `<button type="button" class="chip ${state.collection === id ? 'active' : ''}" data-action="mezmur-collection" data-id="${id}" aria-pressed="${state.collection === id}">${label}${count !== undefined ? ` <b>${count}</b>` : ''}</button>`;
  const categories = library.categories || [];
  const catCount = (id) => lyricEntries().filter((entry) => entry.category === id).length;
  const catChip = (id, label, count) => `<button type="button" class="chip cat-chip ${state.category === id ? 'active' : ''}" data-action="mezmur-category" data-id="${id}" aria-pressed="${state.category === id}">${label}${count !== undefined ? ` <b>${count}</b>` : ''}</button>`;
  const withLyrics = library.lyricsOnly.filter((entry) => entry.lyrics?.length).length;
  return `<header class="compact-heading"><h1>Mezmur ${am('መዝሙር')}</h1><p class="quiet">${library.songs.length} mezmurs with krar notation · ${withLyrics} with lyrics only · ${library.recommended.length} recommended titles · 10 qenet</p></header>
    <label class="search">${icon('search', 18)}<input id="song-search" type="search" placeholder="Search title, lyrics, qenet or category…" value="${safe(state.query)}" aria-label="Search mezmur by title, lyrics, qenet or category" autocomplete="off"></label>
    ${categories.length ? `<div class="chip-row" role="group" aria-label="Categories">${catChip('all', 'All categories')}${categories.map((category) => { const count = catCount(category.id); return count ? catChip(category.id, `${am(category.name)} · ${safe(category.nameEn)}`, count) : ''; }).join('')}</div>` : ''}
    <div class="chip-row" aria-label="Qenet">${chip('all', 'All', library.songs.length)}${tunings.map((tuning) => chip(tuning.id, `${tuning.number}. ${am(tuning.am)}`, counts(tuning.id))).join('')}</div>
    <div class="chip-row" aria-label="Collections">${chip('favorites', '★ Favorites', favorites().size)}${chip('recent', 'Recently practiced')}${chip('pending', 'Lyrics pending', library.songs.filter((song) => song.lyricsStatus !== 'complete').length)}${chip('recommended', 'Recommended', library.recommended.length)}${chip('lyrics-only', 'Lyrics-only', library.lyricsOnly.length)}</div>
    <div id="song-results">${libraryResults()}</div>`;
}

// Pause marks sit after a group of string numbers. In edit mode every group gap is a
// button that adds or removes a pause there.
let editingPauses = false;
function pauseMarkup(on, lineIndex, tokenIndex, length) {
  const key = gapKey(lineIndex, tokenIndex);
  if (editingPauses) return `<button type="button" class="pause-gap${on ? ' on' : ''}" data-action="toggle-pause" data-id="${key}" aria-pressed="${on}" aria-label="${on ? 'Remove the pause' : 'Add a pause'} after group ${tokenIndex + 1} of line ${lineIndex + 1}"><i aria-hidden="true"></i></button>`;
  return on ? `<span class="pause-mark${length ? '' : ' off'}" data-pause="${key}" title="${length ? `Pause · ${pauseLabel(length)}` : 'Pause (pauses are off)'}" aria-label="pause"><i aria-hidden="true"></i></span>` : '';
}

function notationMarkup(song) {
  const parsed = parseNotation(song.notation);
  const pauses = songPauseKeys(song, parsed);
  const length = normalizeLength(playerPrefs().pauseLength);
  return `<div class="score${editingPauses ? ' editing-pauses' : ''}" aria-label="Numbered krar notation">${parsed.map((line, lineIndex) => `<div class="score-line${line.bracket ? ' bracketed' : ''}" data-line="${lineIndex}">
      <button type="button" class="line-loop" data-action="loop-line" data-id="${lineIndex}" aria-label="Repeat line ${lineIndex + 1}" title="Repeat this phrase">↻</button>
      <span class="score-tokens">${line.tokens.map((token, tokenIndex) => token.type === 'notes'
        ? `<span class="group${token.underlined ? ' underlined' : ''}${token.uncertain ? ' uncertain' : ''}">${token.digits.map((digit, digitIndex) => `<span class="n" data-n="${lineIndex}-${tokenIndex}-${digitIndex}">${digit}</span>`).join('')}</span>${pauseMarkup(pauses.has(gapKey(lineIndex, tokenIndex)), lineIndex, tokenIndex, length)}`
        : token.type === 'repeat' ? `<span class="mark">/${token.times}/</span>` : `<span class="mark syl${token.underlined ? ' underlined' : ''}">${ui.safe(token.text)}</span>`).join('')}</span>
      ${line.bracket ? `<span class="bracket-mark" title="Repeat bracketed lines">×${line.bracket}</span>` : ''}</div>${sungRows(song, lineIndex)}`).join('')}</div>`;
}

function pauseTools(song) {
  if (!editingPauses) return `<div class="pause-tools"><button type="button" class="text-button" data-action="edit-pauses" aria-pressed="false"><span class="pause-glyph" aria-hidden="true"></span> Edit pauses</button>${pausesEdited(song) ? '<span class="quiet">Your pauses</span>' : ''}</div>`;
  const long = longLines(song);
  return `<div class="pause-tools editing"><p>Tap a gap between number groups to add or remove a pause. The book prints no phrase marks, so pauses start at each line end and before each repeat mark; move them to where you breathe.</p>
    ${long.length ? `<p class="pause-flag">${long.map(({ line, notes }) => `Line ${line + 1} (${notes} notes)`).join(', ')} ${long.length === 1 ? 'is' : 'are'} long with no pause inside. ${long.length === 1 ? 'It' : 'Each'} may hold more than one phrase: add a pause where the words break.</p>` : ''}
    <div class="actions"><button type="button" class="button button-primary small" data-action="edit-pauses" aria-pressed="true">Done</button>${pausesEdited(song) ? '<button type="button" class="button button-outline small" data-action="reset-pauses">Reset to line ends</button>' : ''}</div></div>`;
}

function refreshScore() {
  const panel = document.getElementById('score-panel');
  if (!panel || !activeSong) return;
  panel.querySelector('.score').outerHTML = notationMarkup(activeSong);
  panel.querySelector('.pause-tools').outerHTML = pauseTools(activeSong);
  if (player.range) document.querySelector(`.score-line[data-line="${player.events[player.range[0]]?.line}"]`)?.classList.add('looping');
  litElement = null;
}

function lyricsMarkup(entry) {
  if (!entry.lyrics?.length) return '<p class="quiet">Lyrics are not in the library yet.</p>';
  const lang = entry.language === 'gez' ? 'gez' : entry.language === 'om' ? 'om' : 'am';
  return `<div class="lyrics-block" lang="${lang}">${entry.lyrics.map((section) => `<section class="lyric-section ${section.part}"${section.part === 'translation' ? ' lang="am"' : ''}><p class="lyric-label">${partLabel[section.part] || ''}</p>${section.lines.map((line) => `<p class="amharic">${ui.safe(line).replace(/\[(gutter|\?)\]/g, '<span class="gap" title="Unreadable in the source">[…]</span>')}</p>`).join('')}</section>`).join('')}</div>`;
}

function tuningStrip(entry, prefs) {
  const tuning = entry.tuning;
  if (!tuning) return '';
  const base = ((prefs?.octave ?? 4) + 1) * 12 + (tuning.rootPitchClass || 0) + (prefs?.transpose || 0);
  // Transposed keys use the book's 12-key table spelling; the book key keeps the chart letters.
  const names = prefs?.transpose ? qenetLetters({ ...tuning, id: entry.qenet }, base) : tuning.letters;
  return `<div class="tuning-strip" aria-label="Six-string tuning">${tuning.offsets.map((offset, index) => `<button type="button" class="tune-string" data-action="song-string" data-id="${base + offset}" aria-label="String ${index + 1}, ${names[index]}${Math.floor((base + offset) / 12) - 1}"><b>${index + 1}</b><span>${names[index]}</span></button>`).join('')}</div>`;
}

const speeds = [1, 0.9, 0.75, 0.6, 0.5];

// Record yourself: kept in memory for this song only, never stored or uploaded.
let recording = null; // { recorder, stream, chunks }
let take = null; // { url, seconds }
const takeMarkup = () => `<span>Your take${take.seconds ? ` · ${take.seconds} s` : ''} <small>(not saved)</small></span><audio controls preload="auto" src="${take.url}"></audio><button type="button" class="text-button" data-action="discard-take">Discard</button>`;
function clearTake() {
  if (take) URL.revokeObjectURL(take.url);
  take = null;
}
function stopRecording() {
  if (!recording) return;
  try { if (recording.recorder.state !== 'inactive') recording.recorder.stop(); } catch {}
  recording.stream.getTracks().forEach((track) => track.stop());
}
function refreshRecordUi() {
  const button = document.querySelector('[data-action="record-take"]');
  if (button) { button.classList.toggle('on', Boolean(recording)); button.textContent = recording ? '■ Stop' : '● Record yourself'; button.setAttribute('aria-pressed', Boolean(recording)); }
  const body = document.getElementById('take-body');
  if (body) body.innerHTML = take ? takeMarkup() : '';
}
async function toggleRecording() {
  if (recording) { stopRecording(); return; }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setStatus('Recording is not available in this browser.'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (error) { setStatus(error?.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it for this site to record yourself.' : 'The microphone could not start.'); return; }
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  const started = Date.now();
  const song = activeSong?.id;
  recording = { recorder, stream, chunks };
  recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
  recorder.addEventListener('stop', () => {
    recording = null;
    if (chunks.length && activeSong?.id === song) {
      clearTake();
      take = { url: URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/mp4' })), seconds: Math.round((Date.now() - started) / 1000) };
      setStatus('Recorded. Listen back below, then play the melody again to compare.');
    }
    refreshRecordUi();
  });
  recorder.start();
  refreshRecordUi();
  setStatus('Recording… play along with the melody or on your own, then tap Stop.');
  setTimeout(() => { if (recording?.recorder === recorder) stopRecording(); }, 120_000);
}
const percent = (speed) => `${Math.round(speed * 100)}%`;
const speedText = () => player.speed < 1 ? ` · ${percent(player.speed)} = ${effectiveBpm(player.bpm, player.speed)}` : '';
const toolsActive = (prefs, tools) => prefs.speed < 1 || tools.rampUp || tools.countIn > 0;
const pauseSelect = (tools) => { const length = normalizeLength(tools.pauseLength); return `<label class="pause-label">Pauses <select id="melody-pause" aria-label="Pause length between phrases">${PAUSE_LENGTHS.map((value) => `<option value="${value}"${length === value ? ' selected' : ''}>${pauseLabel(value)}</option>`).join('')}</select></label>`; };
const listenToggle = (tools) => `<label class="check-label listen-label" title="With Wait for me: continue as soon as the microphone hears you play the next note"${normalizeLength(tools.pauseLength) === 'wait' ? '' : ' hidden'}><input type="checkbox" id="melody-listen"${tools.pauseListen ? ' checked' : ''}> Hear me (mic)</label>`;

function practiceRow(prefs, tools) {
  const options = speeds.includes(prefs.speed) ? speeds : [...speeds, prefs.speed].sort((a, b) => b - a);
  return `<div class="player-practice" id="practice-row"${tools.toolsOpen ? '' : ' hidden'}>
        <label>Speed <select id="melody-speed" aria-label="Practice speed, percent of the song tempo">${options.map((value) => `<option value="${value}"${prefs.speed === value ? ' selected' : ''}>${value === 1 ? 'Full' : percent(value)}</option>`).join('')}</select></label>
        <label class="check-label" title="Each time a line or the song repeats, play ${Math.round(RAMP_STEP * 100)}% faster until full tempo"><input type="checkbox" id="melody-ramp"${tools.rampUp ? ' checked' : ''}> Speed up on repeat</label>
        <label>Count-in <select id="melody-countin" aria-label="Count-in beats before the melody">${[0, 2, 3, 4].map((value) => `<option value="${value}"${tools.countIn === value ? ' selected' : ''}>${value || 'Off'}</option>`).join('')}</select></label>
        <p class="practice-hint">Tap ↻ beside a line to repeat it. Slow it down, then let it speed up each time. Record yourself to listen back.</p>
        <div class="take" id="take"><button type="button" class="record-button${recording ? ' on' : ''}" data-action="record-take" aria-pressed="${Boolean(recording)}">${recording ? '■ Stop' : '● Record yourself'}</button><span id="take-body" class="take-body">${take ? takeMarkup() : ''}</span></div>
      </div>`;
}

// A plain outbound link to a reference recording (no embed, no API). Offline it simply does not open.
// Only matches marked high-confidence get entry.youtube; the confidence itself stays in entry.internal.
function studyLink(entry) {
  const url = entry.youtube?.url;
  if (!url || !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(url)) return '';
  const { icon, safe } = ui;
  const channel = entry.youtube.channel ? ` · ${safe(entry.youtube.channel)}` : '';
  return `<p class="study-link"><a class="listen-link" href="${url}" target="_blank" rel="noopener noreferrer">${icon('play', 15)} Listen <span lang="am">· ያዳምጡ</span></a>
    <span class="quiet">Reference recording on YouTube${channel}. Opens in a new tab and needs internet; the singer’s version may differ from the book’s notation.</span></p>`;
}

export function songView(entry) {
  const { am, icon, safe } = ui;
  const qenet = qenetOf(entry.qenet);
  const fav = favorites().has(favoriteId(entry));
  const prefs = songPrefs(entry.id);
  const tools = playerPrefs();
  const head = `<a href="#mezmur" class="back-link">${icon('left', 16)} Mezmur</a>
    <header class="song-head"><div><h1 class="amharic" lang="${entry.language === 'gez' ? 'gez' : 'am'}">${safe(entry.title)}</h1>
      <p class="quiet">${[entry.titleLatin, entry.composer].filter(Boolean).map(safe).join(' · ')}</p></div>
      <button type="button" class="fav-button${fav ? ' on' : ''}" data-action="toggle-favorite" data-id="${favoriteId(entry)}" aria-pressed="${fav}" aria-label="${fav ? 'Remove from favorites' : 'Add to favorites'}">${fav ? '★' : '☆'}</button></header>
    ${categoryOf(entry.category) && entry.category !== 'other' ? `<p class="song-category"><a href="#mezmur" data-action="mezmur-category" data-id="${entry.category}" class="category-tag">${am(categoryOf(entry.category).name)} · ${safe(categoryOf(entry.category).nameEn)}</a></p>` : ''}
    ${qenet ? `<div class="song-qenet"><span class="qenet-tag">${qenet.number} · ${am(qenet.am)} · ${qenet.name}</span><button type="button" class="text-button" data-action="song-tuning" data-id="${qenet.id}">${icon('sliders', 15)} Tuning studio</button></div>${tuningStrip(entry, prefs)}` : entry.lyrics?.length ? '' : '<p class="quiet">Qenet not verified for this recording.</p>'}`;
  const issues = entry.verification?.issues?.length && entry.collection !== 'recommended' && entry.collection !== 'lyrics-only'
    ? `<p class="review-note">${entry.lyricsStatus !== 'complete' ? 'Lyrics pending: ' : 'Note: '}${safe(entry.verification.issues.join(' '))}</p>` : '';
  const recording = entry.recording || entry.video ? `<section class="panel padded source-player"><p class="eyebrow">LISTEN</p><p class="quiet">${safe(entry.recordingCredit || '')}${entry.recordingNote ? ` · ${safe(entry.recordingNote)}` : ''}</p>${entry.recording ? `<audio controls preload="none" src="${entry.recording}"></audio>` : `<div class="actions" id="video-player"><button class="button button-outline" type="button" data-action="load-video" data-id="${entry.id}">${icon('play', 16)} Load video</button></div>`}</section>` : '';
  const study = studyLink(entry);
  if (!entry.notation?.length) {
    if (entry.lyrics?.length) {
      const proof = entry.lyricsStatus === 'unproofread' ? ' These words are not yet proofread against a printed copy; spelling may differ.' : '';
      return `${head}${study}<p class="quiet lyrics-only-note">Lyrics only: no verified qenet or notation, so there is no melody playback.${proof}</p>
        <section class="panel padded study-panel"><p class="eyebrow">${entry.language === 'gez' ? 'GE’EZ' : entry.language === 'om' ? 'AFAAN OROMO' : 'AMHARIC'} LYRICS</p>${lyricsMarkup(entry)}</section>${recording}`;
    }
    return `${head}${study}<section class="panel padded"><p>${entry.collection === 'recommended' ? 'The textbook recommends this mezmur for practice in this qenet but prints no lyrics or notation for it. It will be filled in once a verified source is added.' : 'This recording is kept from the previous library. Its qenet, lyrics and notation are not verified, so there is no melody playback.'}</p></section>${recording}`;
  }
  return `${head}${versionSwitch(entry)}${issues}${study}
    <div class="player" id="player" role="group" aria-label="Melody player">
      <div class="player-main">
        <button type="button" class="play-button" data-action="melody-toggle" aria-label="${player.playing ? 'Pause' : 'Play'}">${icon(player.playing ? 'pause' : 'play', 20)}</button>
        <button type="button" class="button-icon small-icon" data-action="melody-restart" aria-label="Restart">↺</button>
        <button type="button" class="button-icon small-icon tools-toggle${toolsActive(prefs, tools) ? ' active' : ''}" data-action="practice-tools" aria-expanded="${tools.toolsOpen}" aria-controls="practice-row" aria-label="Practice tools: speed and count-in" title="Practice tools: speed and count-in">${ui.icon('gauge', 19)}</button>
        <button type="button" class="button-icon small-icon eval-toggle${tools.evalOpen ? ' active' : ''}" data-action="eval-open" aria-expanded="${Boolean(tools.evalOpen)}" aria-controls="playalong-wrap" aria-label="Score my playing" title="Score my playing: the app listens and grades you">${ui.icon('wave', 19)}</button>
        <label class="tempo"><span>Tempo <output id="bpm-out">${prefs.bpm}</output> BPM<span id="speed-out">${speedText()}</span></span><input id="bpm" type="range" min="30" max="180" step="1" value="${prefs.bpm}" aria-label="Tempo in beats per minute"></label>
      </div>
      <div class="player-rows"><div class="player-options">
        <label>Sound <select id="melody-voice"><option value="krar"${prefs.instrument === 'krar' ? ' selected' : ''}>Krar</option><option value="piano"${prefs.instrument === 'piano' ? ' selected' : ''}>Piano</option></select></label>
        <label>Key <select id="melody-key">${Array.from({ length: 13 }, (_, index) => index - 6).map((step) => `<option value="${step}"${prefs.transpose === step ? ' selected' : ''}>${step > 0 ? '+' : ''}${step || 'Book'}${step ? '' : ''}</option>`).join('')}</select></label>
        <label>Octave <select id="melody-octave">${[3, 4, 5].map((value) => `<option${prefs.octave === value ? ' selected' : ''}>${value}</option>`).join('')}</select></label>
        <label class="check-label"><input type="checkbox" id="melody-loop"${player.loop ? ' checked' : ''}> Loop</label>
      </div>
      <div class="player-options player-pauses">${pauseSelect(tools)}${listenToggle(tools)}</div></div>
      <div class="wait-bar" id="wait-bar" hidden><button type="button" class="continue-button" data-action="melody-continue"><span>Continue</span> <small id="wait-next"></small></button></div>
      ${practiceRow(prefs, tools)}
      <p class="rhythm-note"><strong>Simplified practice rhythm.</strong> The book gives no note lengths: one pulse per number, underlined endings held, repeat marks followed, pauses where marked.</p>
      <p class="player-status quiet" id="player-status" aria-live="polite">Press play to hear the melody in this song’s tuning.</p>
    </div>
    <div id="playalong-wrap"${tools.evalOpen ? '' : ' hidden'}>${playAlongPanel(songPlayAlong(entry))}</div>
    ${studyMarkup(entry, notationMarkup(entry), lyricsMarkup(entry), pauseTools(entry))}${recording}`;
}

// Play-along check for a notated song: the whole song or one printed line, at the
// practice tempo, graded against the same notes the melody player plays. Notes are
// marked on the score itself.
let evalEvents = [];
const songEvalPart = {};
function songPlayAlong(entry) {
  const lines = [...new Set(player.events.map((event) => event.line))];
  const looping = player.range ? player.events[player.range[0]]?.line : undefined;
  return {
    key: `mezmur:${entry.id}`,
    noun: 'the melody (or the chosen line)',
    clickLabel: 'Tick on every note',
    strip: false,
    follow: true,
    parts: [{ id: 'all', name: 'Whole song' }, ...lines.map((line) => ({ id: `line-${line}`, name: `Line ${line + 1}` }))],
    part: songEvalPart[entry.id] || (looping !== undefined ? `line-${looping}` : 'all'),
    get goal() { return songPrefs(entry.id).bpm; },
    build(part) {
      songEvalPart[entry.id] = part;
      const line = /^line-(\d+)$/.exec(part);
      const range = line ? lineRange(Number(line[1])) : null;
      evalEvents = range ? player.events.slice(range[0], range[1]) : player.events;
      const prefs = songPrefs(entry.id);
      const bpm = effectiveBpm(prefs.bpm, player.speed);
      const base = (prefs.octave + 1) * 12 + (entry.tuning.rootPitchClass || 0) + (prefs.transpose || 0);
      const stringMidis = entry.tuning.offsets.map((offset) => base + offset);
      const names = prefs.transpose ? qenetLetters({ ...entry.tuning, id: entry.qenet }, base) : entry.tuning.letters;
      return { expected: expectedFromEvents(evalEvents, { bpm }), bpm, part, stringMidis, names, range: [Math.min(...stringMidis) - 14, Math.max(...stringMidis) + 14], clickTimes: (plan) => plan.notes.map((note) => note.time) };
    },
    noteElements(index) {
      const event = evalEvents[index];
      const element = event && document.querySelector(`[data-n="${event.line}-${event.token}-${event.digit}"]`);
      return element ? [element] : [];
    },
    setTempo(bpm) {
      const prefs = songPrefs(entry.id);
      const speed = Math.min(1, Math.round((bpm / prefs.bpm) * 100) / 100);
      saveSongPrefs(entry.id, { speed });
      player.speed = speed;
      const select = document.getElementById('melody-speed');
      if (select) {
        if (![...select.options].some((option) => Number(option.value) === speed)) select.add(new Option(speed === 1 ? 'Full' : percent(speed), speed));
        select.value = String(speed);
      }
      refreshSpeed();
      setStatus(`Practice speed set to ${speed === 1 ? 'full tempo' : percent(speed)} (${effectiveBpm(prefs.bpm, speed)} BPM).`);
    },
    beforeStart() { if (player.playing) player.pause(); stopRecording(); },
  };
}

// ---- player wiring ----
function setStatus(text) {
  const status = document.getElementById('player-status');
  if (status) status.textContent = text;
}

const songEvents = (entry) => {
  const parsed = parseNotation(entry.notation);
  return assignPitches(buildEvents(parsed, { pauses: pauseMap(entry, normalizeLength(playerPrefs().pauseLength), parsed) }), entry.tuning, songPrefs(entry.id));
};

// Rebuild the events in place (key, octave or pauses changed), keeping the place.
function rebuildEvents() {
  const wasPlaying = player.playing;
  const position = player.position; const range = player.range;
  if (wasPlaying) player.pause();
  player.events = songEvents(activeSong); player.range = range; player.position = position;
  if (wasPlaying) { player.play(); if (listenWanted()) startListening(); }
}

function prepare(entry) {
  const prefs = songPrefs(entry.id);
  editingPauses = false;
  const events = songEvents(entry);
  player.load(events);
  player.bpm = prefs.bpm;
  player.speed = prefs.speed;
  player.instrument = prefs.instrument;
  const tools = playerPrefs();
  player.countIn = tools.countIn;
  player.rampUp = tools.rampUp;
}

// Build-up raises the live speed; starting over returns to the chosen practice speed.
function resetSpeed() {
  if (activeSong) player.speed = songPrefs(activeSong.id).speed;
  refreshSpeed();
}

function refreshSpeed() {
  const out = document.getElementById('speed-out');
  if (out) out.textContent = speedText();
  if (activeSong) {
    document.querySelector('.tools-toggle')?.classList.toggle('active', toolsActive(songPrefs(activeSong.id), playerPrefs()));
  }
}

function playingText() {
  const line = player.range ? player.events[player.range[0]]?.line : undefined;
  return `Playing · ${effectiveBpm(player.bpm, player.speed)} BPM${player.speed < 1 ? ` (${percent(player.speed)} speed)` : ''}${line !== undefined ? ` · repeating line ${line + 1}, tap ↻ to stop` : player.loop ? ' · looping' : ''}`;
}

export function enterSong(entry) {
  if (activeSong?.id !== entry?.id) {
    leaveSong();
    activeSong = entry;
    visitSeconds = 0;
    visitId = `${entry?.id}:${Date.now()}`;
    if (entry?.notation?.length) prepare(entry);
  }
}

export function leaveSong() {
  stopListening();
  stopRecording();
  if (activeSong) stopPlayAlong();
  clearTake();
  if (player.playing) logPractice();
  player.stop();
  leaveSing();
  activeSong = null;
}

// Practice time is added up per song visit; one history entry per visit once it
// passes a few seconds, updated as the learner keeps playing.
let visitSeconds = 0;
let visitId = '';
function logPractice() {
  if (practiceStart && activeSong) {
    visitSeconds += (Date.now() - practiceStart) / 1000;
    if (visitSeconds >= 3) recordMezmurPractice(activeSong.id, visitSeconds, visitId);
  }
  practiceStart = 0;
}
addEventListener('pagehide', () => { if (player.playing) logPractice(); });

function refreshButton() {
  const button = document.querySelector('[data-action="melody-toggle"]');
  if (button) { button.innerHTML = ui.icon(player.playing ? 'pause' : 'play', 20); button.setAttribute('aria-label', player.playing ? 'Pause' : 'Play'); }
}

let litElement;
player.addEventListener('note', (event) => {
  litElement?.classList.remove('sounding');
  litElement = null;
  const detail = event.detail;
  if (!detail) return;
  const { line, token, digit } = detail.event;
  litElement = document.querySelector(`[data-n="${line}-${token}-${digit}"]`);
  lightSung(activeSong, detail.event);
  litElement?.classList.add('sounding');
  if (litElement && document.documentElement.dataset.follow !== 'off') {
    const rect = litElement.getBoundingClientRect();
    if (rect.top < 80 || rect.bottom > window.innerHeight - 140) litElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
});
// ---- "wait for me" ----
// The optional microphone check: while playback waits, a clear, steady pitch on the
// next note's pitch class (any octave, within 60 cents) that starts with a fresh
// pluck (the level jumps above the quietest level heard during the wait) continues
// playback. Everything stays on the device; nothing is recorded.
let listening = false;
const heard = { floor: 1, hits: 0 };
function startListening() {
  if (listening || !activeSong) return;
  listening = true;
  startTuner(onHeard).catch((error) => {
    listening = false;
    setStatus(error?.name === 'NotAllowedError' ? 'Microphone access was blocked, so tap Continue at each pause.' : 'The microphone could not start; tap Continue at each pause.');
  });
}
function stopListening() {
  if (!listening) return;
  listening = false;
  if (tunerActive()) stopTuner();
}
function onHeard(reading, level) {
  const index = player.waitingFor();
  if (index < 0 || !player.waiting?.announced) { heard.floor = 1; heard.hits = 0; return; }
  heard.floor = Math.min(heard.floor, level);
  const target = player.events[index]?.midi;
  if (!reading || target === undefined) { heard.hits = 0; return; }
  const cents = (((midiFromHz(reading.hz) - target) * 100) % 1200 + 1200) % 1200;
  const near = Math.min(cents, 1200 - cents) <= 60;
  heard.hits = near && level >= heard.floor + 0.12 ? heard.hits + 1 : 0;
  if (heard.hits >= 2) { heard.hits = 0; heard.floor = 1; player.resume({ heard: true }); }
}
const listenWanted = () => { const tools = playerPrefs(); return normalizeLength(tools.pauseLength) === 'wait' && tools.pauseListen; };

function showWait(index) {
  const bar = document.getElementById('wait-bar');
  if (!bar) return;
  bar.hidden = index < 0;
  const next = player.events[index];
  const out = document.getElementById('wait-next');
  if (out) out.textContent = next ? `next: string ${next.string}${listening ? ' · or play it' : ''}` : '';
}
player.addEventListener('wait', (event) => {
  heard.floor = 1; heard.hits = 0;
  showWait(event.detail.index);
  setStatus(`Waiting for you · tap Continue${listening ? ', play the next note' : ''} or press Space.`);
  document.querySelector(`[data-n="${player.events[event.detail.index]?.line}-${player.events[event.detail.index]?.token}-${player.events[event.detail.index]?.digit}"]`)?.classList.add('next-up');
});
player.addEventListener('resume', () => {
  showWait(-1);
  document.querySelectorAll('.n.next-up').forEach((element) => element.classList.remove('next-up'));
  setStatus(playingText());
});

player.addEventListener('state', () => {
  if (!player.playing) { showWait(-1); document.querySelectorAll('.n.next-up').forEach((element) => element.classList.remove('next-up')); stopListening(); }
  refreshButton();
  if (player.playing) { practiceStart ||= Date.now(); setStatus(player.countEnd ? `Count-in · ${player.countIn} beats…` : playingText()); }
  else { logPractice(); clearSung(); setStatus('Paused. Press play to continue from this note.'); }
});
// Loop on: each pass of the whole song sings the next verse under the lines.
player.addEventListener('loop', () => {
  if (player.range || !activeSong) return;
  const verse = nextVerse(activeSong);
  if (verse) setStatus(`${playingText()} · now ${verse}`);
});
player.addEventListener('count', (event) => {
  const { beat, of } = event.detail;
  setStatus(beat ? `Count-in ${beat} of ${of}…` : playingText());
});
player.addEventListener('speed', () => {
  refreshSpeed();
  setStatus(player.speed < 1 ? `Speeding up · now ${percent(player.speed)} (${effectiveBpm(player.bpm, player.speed)} BPM)` : `Full tempo reached · ${player.bpm} BPM`);
});
player.addEventListener('ended', () => setStatus('Finished. Press play to start again.'));
player.addEventListener('error', () => setStatus('Audio stopped. Tap play to restart sound.'));
soundEvents.addEventListener('interruption', () => { if (player.playing) player.pause(); });

export function stopMelody() { if (player.playing) player.pause(); }

// Event range of the first contiguous run of a printed line.
function lineRange(line) {
  const indices = player.events.map((event, index) => event.line === line ? index : -1).filter((index) => index >= 0);
  if (!indices.length) return null;
  let end = indices[0];
  while (indices.includes(end + 1)) end += 1;
  return [indices[0], end + 1];
}

// Opened from a lesson link (#mezmur/<id>/line-N): set that line to repeat and show it.
// Playback still waits for the learner's tap, which iOS needs to start audio.
export function armLine(line) {
  const range = activeSong?.notation?.length ? lineRange(line) : null;
  const element = document.querySelector(`.score-line[data-line="${line}"]`);
  if (!range || !element) return false;
  if (!player.playing) { player.setRange(range); resetSpeed(); }
  document.querySelectorAll('.score-line.looping').forEach((item) => item.classList.remove('looping'));
  if (player.range?.[0] === range[0]) element.classList.add('looping');
  element.scrollIntoView({ block: 'center' });
  setStatus(`Line ${line + 1} is set to repeat. Press play to start; tap ↻ to stop repeating.`);
  return true;
}

export function handleAction(action, id, button) {
  if (action === 'mezmur-collection') { state.collection = id; state.query = state.collection === 'all' ? state.query : ''; return 'render'; }
  if (action === 'mezmur-category') {
    state.category = id;
    // From a song page the category tag is a link back to the library, which renders on navigation.
    return location.hash.startsWith('#mezmur/') ? true : 'render';
  }
  if (action === 'clear-search') { state.query = ''; state.collection = 'all'; state.category = 'all'; return 'render'; }
  if (action === 'toggle-favorite') {
    const on = toggleFavorite(id);
    button.classList.toggle('on', on); button.textContent = on ? '★' : '☆'; button.setAttribute('aria-pressed', on);
    return on ? 'Added to favorites.' : 'Removed from favorites.';
  }
  if (action === 'melody-toggle') {
    if (player.waiting?.announced) { player.resume(); return true; }
    if (player.playing) player.pause();
    else { player.play(); if (listenWanted()) startListening(); }
    return true;
  }
  if (action === 'melody-continue') { player.resume(); return true; }
  if (action === 'edit-pauses') { editingPauses = !editingPauses; refreshScore(); document.querySelector(editingPauses ? '.pause-gap' : '[data-action="edit-pauses"]')?.focus({ preventScroll: true }); return true; }
  if (action === 'toggle-pause' && activeSong) {
    const on = togglePause(activeSong, id);
    rebuildEvents();
    refreshScore();
    document.querySelector(`.pause-gap[data-id="${id}"]`)?.focus({ preventScroll: true });
    return on ? 'Pause added.' : 'Pause removed.';
  }
  if (action === 'reset-pauses' && activeSong) { resetPauses(activeSong); rebuildEvents(); refreshScore(); return 'Pauses reset to line ends and repeat marks.'; }
  if (action === 'melody-restart') { resetSpeed(); player.restart(); if (listenWanted()) startListening(); return true; }
  if (action === 'record-take') { toggleRecording(); return true; }
  if (action === 'discard-take') { clearTake(); refreshRecordUi(); return true; }
  if (action === 'eval-open') {
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', open);
    button.classList.toggle('active', open);
    document.getElementById('playalong-wrap').hidden = !open;
    savePlayerPrefs({ evalOpen: open });
    if (open) { player.pause(); stopListening(); document.getElementById('playalong')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } else stopPlayAlong();
    return true;
  }
  if (action === 'practice-tools') {
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', open);
    document.getElementById('practice-row').hidden = !open;
    savePlayerPrefs({ toolsOpen: open });
    return true;
  }
  if (action === 'loop-line') {
    const line = Number(id);
    const range = lineRange(line);
    const already = player.range && player.events[player.range[0]]?.line === line;
    document.querySelectorAll('.score-line.looping').forEach((element) => element.classList.remove('looping'));
    if (already || !range) { player.setRange(null); setStatus('Phrase repeat off.'); }
    else {
      player.setRange(range);
      button.closest('.score-line').classList.add('looping');
      resetSpeed();
      setStatus(`Repeating line ${line + 1}${player.speed < 1 ? ` at ${percent(player.speed)} speed` : ''}. Tap ↻ again to stop repeating.`);
      if (!player.playing) player.play(); else player.restart();
      if (listenWanted()) startListening();
    }
    return true;
  }
  if (action.startsWith('sing-') || action === 'lyric-layout') return handleSing(action, id, activeSong);
  if (action === 'song-string') {
    enableSound().then((audio) => { if (audio) { try { playNote(Number(id), { instrument: activeSong ? songPrefs(activeSong.id).instrument : 'krar' }); } catch {} } });
    return true;
  }
  return false;
}

export function handleChange(target) {
  if (!activeSong) return false;
  const { id, value } = target;
  if (id === 'melody-voice') { player.instrument = value; saveSongPrefs(activeSong.id, { instrument: value }); return true; }
  if (id === 'melody-loop') { player.loop = target.checked; return true; }
  if (id === 'melody-speed') { saveSongPrefs(activeSong.id, { speed: Number(value) }); player.speed = Number(value); refreshSpeed(); return true; }
  if (id === 'melody-ramp') { player.rampUp = target.checked; savePlayerPrefs({ rampUp: target.checked }); refreshSpeed(); return true; }
  if (id === 'melody-countin') { player.countIn = Number(value); savePlayerPrefs({ countIn: Number(value) }); refreshSpeed(); return true; }
  if (id === 'melody-key' || id === 'melody-octave') {
    saveSongPrefs(activeSong.id, id === 'melody-key' ? { transpose: Number(value) } : { octave: Number(value) });
    rebuildEvents();
    const strip = document.querySelector('.tuning-strip');
    if (strip) strip.outerHTML = tuningStrip(activeSong, songPrefs(activeSong.id));
    return true;
  }
  if (id === 'melody-pause') {
    const length = normalizeLength(value);
    savePlayerPrefs({ pauseLength: length });
    rebuildEvents();
    refreshScore();
    const listen = document.querySelector('.listen-label');
    if (listen) listen.hidden = length !== 'wait';
    if (listenWanted() && player.playing) startListening(); else if (!listenWanted()) stopListening();
    setStatus(length === 'wait' ? 'Wait for me: playback stops at each pause until you tap Continue or press Space.' : length ? `Pauses: ${pauseLabel(length)} at each marked pause${player.playing ? '' : '. Press play'}.` : 'Pauses off: phrases run straight on.');
    return true;
  }
  if (id === 'melody-listen') {
    savePlayerPrefs({ pauseListen: target.checked });
    if (target.checked && player.playing) startListening(); else if (!target.checked) stopListening();
    if (target.checked) setStatus('At each pause, play the next note on your krar to continue. The microphone is only used on this device.');
    return true;
  }
  return handleSingChange(target, activeSong);
}

export function handleInput(target) {
  if (target.id === 'song-search') {
    state.query = target.value;
    const results = document.getElementById('song-results');
    if (results) results.innerHTML = libraryResults();
    return true;
  }
  if (target.id === 'bpm' && activeSong) {
    player.bpm = Number(target.value);
    document.getElementById('bpm-out').textContent = target.value;
    saveSongPrefs(activeSong.id, { bpm: player.bpm });
    refreshSpeed();
    return true;
  }
  return false;
}

export function keyboard(event) {
  if (!activeSong?.notation?.length || event.target.closest('input, select, textarea')) return false;
  if (event.key === ' ' || event.key === 'k') { event.preventDefault(); handleAction('melody-toggle'); return true; }
  if (event.key === 'Enter' && player.waiting?.announced && !event.target.closest('button, a')) { event.preventDefault(); player.resume(); return true; }
  return false;
}

// Re-render the notation and words in place (layout, verse or line matching changed).
function refreshStudy() {
  const area = document.getElementById('study-area');
  if (!area || !activeSong) return;
  area.outerHTML = studyMarkup(activeSong, notationMarkup(activeSong), lyricsMarkup(activeSong), pauseTools(activeSong));
  if (player.range) document.querySelector(`.score-line[data-line="${player.events[player.range[0]]?.line}"]`)?.classList.add('looping');
  litElement = null;
}

export function initMezmur(helpers) { ui = helpers; initSing(helpers, { refresh: refreshStudy }); }

export function historyMarkup() {
  const history = mezmurHistory();
  if (!history.length || !library) return '<p class="quiet">Mezmur you play with the melody player appear here.</p>';
  return `<ul class="mezmur-history">${history.slice(0, 12).map((item) => { const entry = findEntry(item.id); return entry ? `<li><a href="#mezmur/${entry.id}" class="amharic">${ui.safe(entry.title)}</a><span class="quiet">${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(item.at))} · ${Math.max(1, Math.round(item.seconds / 60))} min</span></li>` : ''; }).join('')}</ul>`;
}
