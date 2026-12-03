// Sing along: the words of each line printed right under its line of krar numbers,
// hymnal style, with the line being played lit in both. The match of words to
// numbers comes from lyric-lines.mjs; guessed matches are marked and can be fixed.

import { lineMap, lyricLayout, lyricText, mapEdited, notationSlots, resetMap, saveMap, setLyricLayout, setShowGuess, showGuess } from './lyric-lines.mjs';

let ui;
let hooks;
let current = null; // { id, map }
let editing = false;
const verseChoice = {}; // song id -> stanza index or 'all'

export function initSing(helpers, callbacks) { ui = helpers; hooks = callbacks; }

function mapFor(entry) {
  if (current?.id !== entry.id) current = { id: entry.id, map: lineMap(entry) };
  return current.map;
}
const forget = () => { current = null; };

// Verses that are the usual length go under the lines; an irregular one (5 lines
// where the others have 4) is listed after the score rather than squeezed in.
const placedVerses = (map) => map.stanzas.verse.map((stanza, index) => ({ stanza, index })).filter(({ stanza }) => stanza.lines.length === map.stanzas.base);
const verseOf = (entry, map) => {
  const placed = placedVerses(map);
  const choice = verseChoice[entry.id];
  if (choice === 'all' || !placed.length) return 'all';
  return placed.some(({ index }) => index === choice) ? choice : placed[0].index;
};

// Stacked when the learner prefers it and the match is not a guess (or they chose
// to see the guess, or matched it themselves).
export function isStacked(entry) {
  if (!entry?.notation?.length || lyricLayout() !== 'stacked') return false;
  const map = mapFor(entry);
  if (map.status === 'none') return false;
  return map.status !== 'guess' || showGuess(entry) || editing;
}

const lyricHtml = (text) => ui.safe(String(text).replace(/\s*\[bracket ×(\d)\]/g, ' ×$1')).replace(/\[(gutter|\?)\]/g, '<span class="gap" title="Unreadable in the source">[…]</span>');
const passLabel = (pass, of) => of > 1 ? `<span class="sung-pass" title="${pass ? 'Second time through' : 'First time through'}">${pass ? '2nd' : '1st'}</span>` : '';

// The rows of words under printed line lineIndex.
export function sungRows(entry, lineIndex) {
  if (!isStacked(entry)) return '';
  const map = mapFor(entry);
  const slotIds = map.slots.map((slot, index) => slot.line === lineIndex ? index : -1).filter((index) => index >= 0);
  if (editing) return `<div class="sung-edit" data-line="${lineIndex}">${slotIds.map((slot) => editSlot(entry, map, slot, slotIds.length)).join('')}</div>`;
  const verse = verseOf(entry, map);
  const rows = [];
  const times = slotIds.reduce((sum, slot) => sum + Math.max(1, map.assign[slot].length), 0);
  let time = 0;
  for (const slot of slotIds) {
    const items = map.assign[slot];
    const unsure = map.status === 'guess' || map.suspect.includes(slot);
    if (!items.length) { rows.push(`<p class="sung sung-none${unsure ? ' unsure' : ''}" data-line="${lineIndex}" data-slot="${slot}" data-item="0"><span class="sung-tag">–</span><span class="quiet">No words matched to this line${map.status === 'guess' ? ' (guess)' : ''}</span></p>`); time += 1; continue; }
    items.forEach((item, itemIndex) => {
      const pass = time; time += 1;
      const stanzas = item.part === 'chorus'
        ? map.stanzas.chorus.map((stanza, index) => ({ stanza, index }))
        : placedVerses(map).filter(({ index }) => verse === 'all' || index === verse);
      for (const { stanza, index } of stanzas) {
        const text = stanza.lines[item.idx];
        if (text === undefined) continue;
        rows.push(`<p class="sung ${item.part}${unsure ? ' unsure' : ''}" data-line="${lineIndex}" data-slot="${slot}" data-item="${itemIndex}" data-part="${item.part}" data-stanza="${index}">
          <span class="sung-tag" title="${stanza.label}">${item.part === 'chorus' ? (map.stanzas.chorus.length > 1 ? `C${index + 1}` : 'C') : stanza.short}</span>${passLabel(pass, times)}<span class="sung-text amharic" lang="${entry.language === 'gez' ? 'gez' : 'am'}">${lyricHtml(text)}</span>${unsure ? '<span class="sung-flag" title="This match is a guess. Check it against the book.">?</span>' : ''}</p>`);
      }
    });
  }
  return rows.length ? `<div class="sung-rows" data-line="${lineIndex}">${rows.join('')}</div>` : '';
}

const statusText = {
  clean: ['Lines match one to one', 'Each line of words is printed for one line of numbers.'],
  likely: ['Matched automatically', ''],
  guess: ['Guessed match', ''],
  yours: ['Your match', ''],
};

function matchNote(entry, map) {
  const [title] = statusText[map.status] || ['', ''];
  const flagged = map.suspect.length && map.status !== 'guess' ? ` ${map.suspect.length === 1 ? 'One line is' : `${map.suspect.length} lines are`} much longer or shorter than ${map.suspect.length === 1 ? 'its' : 'their'} words and marked ?.` : '';
  const cls = map.status === 'guess' ? 'match-note guess' : map.status === 'clean' ? 'match-note clean' : 'match-note';
  const detail = map.status === 'clean' ? statusText.clean[1] : map.reason;
  const check = map.status === 'likely' ? ' The book does not print this, so check it while you sing.' : map.status === 'guess' ? ' Lines marked ? may sit under the wrong numbers.' : '';
  return `<p class="${cls}" id="match-note"><strong>${title}.</strong> ${ui.safe(detail)}${check}${flagged}</p>`;
}

function leftovers(entry, map) {
  const out = [];
  const irregular = map.stanzas.verse.map((stanza, index) => ({ stanza, index })).filter(({ stanza }) => stanza.lines.length !== map.stanzas.base);
  const lang = entry.language === 'gez' ? 'gez' : 'am';
  if (map.chorusOnly && map.stanzas.verse.length) out.push(`<p class="quiet">The book prints notation for the chorus only, so the verses are listed here without numbers.</p>${map.stanzas.verse.map((stanza) => `<section class="lyric-section verse"><p class="lyric-label">${stanza.label}</p>${stanza.lines.map((line) => `<p class="amharic" lang="${lang}">${lyricHtml(line)}</p>`).join('')}</section>`).join('')}`);
  else if (irregular.length) out.push(...irregular.map(({ stanza }) => `<section class="lyric-section verse"><p class="lyric-label">${stanza.label} · ${stanza.lines.length} lines</p><p class="quiet">The other verses have ${map.stanzas.base} lines, so this one is not placed under the numbers.</p>${stanza.lines.map((line) => `<p class="amharic" lang="${lang}">${lyricHtml(line)}</p>`).join('')}</section>`));
  for (const section of (entry.lyrics || []).filter((part) => part.part === 'translation')) out.push(`<section class="lyric-section translation" lang="am"><p class="lyric-label">Translation · ትርጉም</p>${section.lines.map((line) => `<p class="amharic">${lyricHtml(line)}</p>`).join('')}</section>`);
  return out.length ? `<div class="sing-leftovers lyrics-block">${out.join('')}</div>` : '';
}

function versePicker(entry, map) {
  const placed = placedVerses(map);
  if (placed.length < 2 || editing) return '';
  const verse = verseOf(entry, map);
  const chip = (id, label) => `<button type="button" class="chip${String(verse) === String(id) ? ' active' : ''}" data-action="sing-verse" data-id="${id}" aria-pressed="${String(verse) === String(id)}">${label}</button>`;
  return `<div class="chip-row sing-verses" role="group" aria-label="Verse to sing">${placed.map(({ stanza, index }) => chip(index, stanza.label)).join('')}${chip('all', 'All verses')}</div>
    ${verse !== 'all' ? '<p class="quiet sing-hint">With Loop on, each time the song repeats it moves to the next verse.</p>' : ''}`;
}

function layoutSwitch(stacked) {
  return `<div class="layout-switch" role="group" aria-label="Lyrics layout"><button type="button" data-action="lyric-layout" data-id="stacked" aria-pressed="${stacked}" class="${stacked ? 'on' : ''}">Words under lines</button><button type="button" data-action="lyric-layout" data-id="split" aria-pressed="${!stacked}" class="${stacked ? '' : 'on'}">Side by side</button></div>`;
}

// The study area of a notated song page: stacked or side by side.
export function studyMarkup(entry, scoreHtml, lyricsHtml, scoreExtra = '') {
  const map = entry.lyrics?.length ? mapFor(entry) : { status: 'none' };
  const lang = entry.language === 'gez' ? 'GE’EZ' : 'AMHARIC';
  if (map.status === 'none') return `<div class="study-grid" id="study-area"><section class="panel study-panel" id="score-panel"><p class="eyebrow">KRAR NOTATION · STRINGS 1–6</p>${scoreHtml}${scoreExtra}</section><section class="panel study-panel"><p class="eyebrow">${lang} LYRICS</p>${lyricsHtml}</section></div>`;
  if (isStacked(entry)) {
    return `<div id="study-area"><section class="panel study-panel sing-panel" id="score-panel">
      <div class="sing-head"><p class="eyebrow">NOTATION WITH ${lang} WORDS</p>${layoutSwitch(true)}</div>
      ${matchNote(entry, map)}${versePicker(entry, map)}
      ${scoreHtml}${scoreExtra}
      ${matchTools(entry, map)}
      ${leftovers(entry, map)}</section></div>`;
  }
  const guessBanner = map.status === 'guess' && lyricLayout() === 'stacked'
    ? `<div class="match-note guess" id="match-note"><p><strong>The words and numbers do not line up one to one in this song.</strong> ${ui.safe(map.reason)}</p><div class="actions"><button type="button" class="button button-outline small" data-action="sing-show-guess">Show words under lines (guess)</button><button type="button" class="button button-outline small" data-action="sing-edit">Match the lines myself</button></div></div>` : '';
  return `<div id="study-area"><div class="sing-bar">${layoutSwitch(false)}</div>${guessBanner}<div class="study-grid">
      <section class="panel study-panel" id="score-panel"><p class="eyebrow">KRAR NOTATION · STRINGS 1–6</p>${scoreHtml}${scoreExtra}</section>
      <section class="panel study-panel"><p class="eyebrow">${lang} LYRICS</p>${lyricsHtml}</section>
    </div></div>`;
}

// ---- fixing the match ----
function options(map, selected, allowNone = true) {
  const value = selected ? `${selected.part}:${selected.idx}` : '';
  const lines = (part) => {
    const stanza = part === 'verse' ? (placedVerses(map)[0]?.stanza || map.stanzas.verse[0]) : map.stanzas.chorus[0];
    return stanza ? stanza.lines.map((line, idx) => ({ part, idx, text: line })) : [];
  };
  const group = (part, label) => {
    const list = lines(part);
    return list.length ? `<optgroup label="${label}">${list.map(({ idx, text }) => `<option value="${part}:${idx}"${value === `${part}:${idx}` ? ' selected' : ''}>${label} line ${idx + 1} · ${ui.safe(String(text).replace(/\[(gutter|\?)\]/g, '[…]').slice(0, 46))}</option>`).join('')}</optgroup>` : '';
  };
  return `${allowNone ? `<option value=""${value ? '' : ' selected'}>No words</option>` : ''}${group('chorus', 'Chorus')}${group('verse', 'Verse')}`;
}

function editSlot(entry, map, slot, of) {
  const items = map.assign[slot];
  const line = map.slots[slot].line;
  const pass = map.slots[slot].pass;
  const repeat = map.info[line].repeat;
  return `<div class="sung-edit-slot">
    <label><span>${of > 1 ? `${pass ? '2nd' : '1st'} time` : 'Words'}</span><select data-sing-slot="${slot}" data-item="0" aria-label="Words for line ${line + 1}${of > 1 ? `, ${pass ? 'second' : 'first'} time` : ''}">${options(map, items[0])}</select></label>
    ${repeat ? `<label><span>Repeat</span><select data-sing-slot="${slot}" data-item="1" aria-label="Words for the repeat in line ${line + 1}">${`<option value=""${items[1] ? '' : ' selected'}>Same words</option>`}${options(map, items[1], false)}</select></label>` : ''}
  </div>`;
}

function matchTools(entry, map) {
  if (!editing) return `<div class="match-tools"><button type="button" class="text-button" data-action="sing-edit" aria-pressed="false">✎ Fix line matching</button>${map.status === 'yours' ? '<button type="button" class="text-button" data-action="sing-reset">Undo my matching</button>' : map.status === 'guess' && showGuess(entry) ? '<button type="button" class="text-button" data-action="sing-hide-guess">Hide the guess</button>' : ''}</div>`;
  return `<div class="match-tools editing"><p>Pick the words sung to each line of numbers. Verses follow the verse lines you pick; the chorus follows the chorus lines. Saved on this device for this song.</p>
    ${map.hasBrackets ? `<label class="check-label"><input type="checkbox" id="sing-expand"${map.expand ? ' checked' : ''}> Bracketed lines get new words the second time</label>` : ''}
    <div class="actions"><button type="button" class="button button-primary small" data-action="sing-edit" aria-pressed="true">Done</button>${mapEdited(entry) ? '<button type="button" class="button button-outline small" data-action="sing-reset">Back to automatic</button>' : ''}</div></div>`;
}

const parseItem = (value) => { const [part, idx] = String(value).split(':'); return part === 'chorus' || part === 'verse' ? { part, idx: Number(idx) } : null; };

// ---- live highlight ----
let lit = { line: -1, key: '' };
export function clearSung() {
  document.querySelectorAll('.sung.now, .score-line.now').forEach((element) => element.classList.remove('now'));
  lit = { line: -1, key: '' };
}
// event: a melody event { line, repeat } (repeat counts bracket passes and /2/ times).
export function lightSung(entry, event) {
  if (!event || !current || current.id !== entry?.id || !document.querySelector('.sung-rows')) return;
  const map = current.map;
  const slotIds = map.slots.map((slot, index) => slot.line === event.line ? index : -1).filter((index) => index >= 0);
  if (!slotIds.length) return;
  const time = event.repeat || 0;
  const slot = slotIds[Math.min(slotIds.length - 1, map.expand ? time : 0)];
  const items = map.assign[slot] || [];
  const item = slotIds.length > 1 ? 0 : Math.min(Math.max(0, items.length - 1), time);
  const key = `${event.line}:${slot}:${item}`;
  if (key === lit.key) return;
  clearSung();
  lit = { line: event.line, key };
  document.querySelector(`.score-line[data-line="${event.line}"]`)?.classList.add('now');
  document.querySelectorAll(`.sung[data-slot="${slot}"][data-item="${item}"]`).forEach((element) => element.classList.add('now'));
}

// Loop on, whole song: move to the next verse. Returns the new verse label.
export function nextVerse(entry) {
  if (!current || current.id !== entry?.id || !isStacked(entry)) return '';
  const placed = placedVerses(current.map);
  const verse = verseOf(entry, current.map);
  if (verse === 'all' || placed.length < 2) return '';
  const at = placed.findIndex(({ index }) => index === verse);
  verseChoice[entry.id] = placed[(at + 1) % placed.length].index;
  hooks.refresh();
  return placed[(at + 1) % placed.length].stanza.label;
}

export function leaveSing() { editing = false; forget(); clearSung(); }

export function handleSing(action, id, entry) {
  if (!entry) return false;
  if (action === 'lyric-layout') {
    setLyricLayout(id); editing = false;
    if (id === 'stacked' && mapFor(entry).status === 'guess') setShowGuess(entry, true);
    hooks.refresh(); return id === 'split' ? 'Lyrics beside the notation.' : 'Words under each line of numbers.';
  }
  if (action === 'sing-verse') { verseChoice[entry.id] = id === 'all' ? 'all' : Number(id); hooks.refresh(); return true; }
  if (action === 'sing-show-guess') { setShowGuess(entry, true); hooks.refresh(); return 'Showing the guessed match. Lines marked ? may be wrong.'; }
  if (action === 'sing-hide-guess') { setShowGuess(entry, false); hooks.refresh(); return true; }
  if (action === 'sing-edit') {
    editing = !editing;
    if (editing) setLyricLayout('stacked');
    hooks.refresh();
    document.querySelector(editing ? '[data-sing-slot]' : '[data-action="sing-edit"]')?.focus({ preventScroll: true });
    return true;
  }
  if (action === 'sing-reset') { resetMap(entry); forget(); hooks.refresh(); return 'Back to the automatic match.'; }
  return false;
}

export function handleSingChange(target, entry) {
  if (!entry || !current) return false;
  const map = current.map;
  if (target.id === 'sing-expand') {
    const expand = target.checked;
    const slots = notationSlots(entry, expand);
    // Keep the words already chosen for each printed line's first time through.
    const firstByLine = new Map();
    map.slots.forEach((slot, index) => { if (!firstByLine.has(slot.line)) firstByLine.set(slot.line, map.assign[index]); });
    const assign = slots.map((slot) => slot.pass ? [] : (firstByLine.get(slot.line) || []).map((item) => ({ ...item })));
    saveMap(entry, expand, assign);
    forget(); hooks.refresh();
    return true;
  }
  if (target.dataset.singSlot === undefined) return false;
  const slot = Number(target.dataset.singSlot);
  const itemIndex = Number(target.dataset.item);
  const assign = map.assign.map((items) => items.map((item) => ({ ...item })));
  const chosen = parseItem(target.value);
  if (itemIndex === 0) assign[slot] = chosen ? [chosen, ...assign[slot].slice(1)] : [];
  else assign[slot] = assign[slot].length ? (chosen ? [assign[slot][0], chosen] : [assign[slot][0]]) : [];
  saveMap(entry, map.expand, assign);
  forget(); hooks.refresh();
  document.querySelector(`[data-sing-slot="${slot}"][data-item="${itemIndex}"]`)?.focus({ preventScroll: true });
  return true;
}

export { lyricText };
