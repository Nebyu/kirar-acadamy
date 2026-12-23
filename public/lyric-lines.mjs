// Lyrics under notation lines: which printed lyric line is sung to which printed
// notation line.
//
// The textbook prints the notation and the words as separate blocks and never says
// which words go with which line of numbers. This module works that out line by line
// (never syllable by syllable) from what the print does show:
//   * chorus and verse blocks, in the order they are printed;
//   * every verse is sung to the same verse tune, every chorus to the chorus tune;
//   * a "[bracket ×2]" group of notation lines is played twice, and the second time
//     can carry new words (or repeat the same words);
//   * a lyric line ending in /2/ is sung twice; when the notation has no repeat mark
//     there, the two times are two printed notation lines that start the same way
//     (first and second ending).
// When the counts only fit one way the match is kept; when they fit no way, or more
// than one way, it is a guess and the app says so. Learners can fix a match by hand;
// that is saved per song on this device.

import { tokenizeLine } from './melody.mjs';

const STORE = 'krar-academy:v3:lyric-lines';
const REPEAT_END = /\/\s*(\d)\s*\/\s*:*\s*$/;
const ETHIOPIC = /[ሀ-፿]/g;

function readStore() {
  try { const value = JSON.parse(localStorage.getItem(STORE)); return value && typeof value === 'object' ? value : {}; } catch { return {}; }
}
function writeStore(value) {
  try { localStorage.setItem(STORE, JSON.stringify(value)); return true; } catch { return false; }
}

// Sung syllables in a printed lyric line: one Ge'ez letter is one syllable. A word
// repeat mark inside the line (ሙሽራዬ/3/ or ሚካኤል /2/) repeats the word before it; a
// mark at the end means the whole line is sung again, which the notation shows
// separately, so it is not counted.
export function syllables(line) {
  const text = String(line).replace(/\[[^\]]*\]/g, '').replace(REPEAT_END, '');
  let count = 0;
  let previous = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const mark = word.match(/\/(\d)\//);
    const letters = (word.match(ETHIOPIC) || []).length;
    const times = mark ? Number(mark[1]) : 1;
    if (!letters && mark) { count += previous * (times - 1); continue; }
    count += letters * times;
    previous = letters;
  }
  return count;
}

// Chorus and verse blocks. Verses printed as one long block that is an exact multiple
// of the usual verse length (8 lines where verses have 4) are split into stanzas.
export function stanzasOf(entry) {
  const sections = (entry.lyrics || []).filter((section) => section.part === 'chorus' || section.part === 'verse');
  const verseLengths = sections.filter((section) => section.part === 'verse').map((section) => section.lines.length);
  const tally = new Map();
  verseLengths.forEach((length) => tally.set(length, (tally.get(length) || 0) + 1));
  const base = verseLengths.length ? [...tally].sort((a, b) => b[1] - a[1] || verseLengths.indexOf(a[0]) - verseLengths.indexOf(b[0]))[0][0] : 0;
  const result = { chorus: [], verse: [], order: [], base, irregular: [] };
  for (const section of sections) {
    if (!result.order.includes(section.part)) result.order.push(section.part);
    const list = result[section.part];
    const lines = section.lines;
    if (section.part === 'verse' && base && lines.length > base && lines.length % base === 0) {
      for (let start = 0; start < lines.length; start += base) list.push({ lines: lines.slice(start, start + base), split: true });
    } else list.push({ lines });
  }
  result.chorus.forEach((stanza, index) => { stanza.label = result.chorus.length > 1 ? `Chorus ${index + 1}` : 'Chorus'; stanza.short = 'C'; });
  result.verse.forEach((stanza, index) => {
    stanza.label = `Verse ${index + 1}`; stanza.short = String(index + 1);
    if (base && stanza.lines.length !== base) result.irregular.push({ index, lines: stanza.lines.length, base });
  });
  return result;
}

// Printed notation lines with their bracket groups and repeat marks.
function notationInfo(entry) {
  return entry.notation.map((text, index) => {
    const line = tokenizeLine(text);
    const digits = line.tokens.filter((token) => token.type === 'notes').map((token) => token.digits.join('')).join(' ');
    return {
      index,
      bracket: line.bracket,
      repeat: line.tokens.some((token) => token.type === 'repeat'),
      chorusMark: line.tokens.some((token) => token.type === 'text' && /አዝማች/.test(token.text)),
      notes: digits.replace(/\s/g, '').length,
      head: digits.replace(/\s/g, '').slice(0, 5),
    };
  });
}

// The order the printed lines are sung in. With expand, a bracket group appears once
// per time it is played and each time is a separate slot for words.
export function notationSlots(entry, expand) {
  const info = notationInfo(entry);
  const slots = [];
  for (let index = 0; index < info.length; index += 1) {
    if (expand && info[index].bracket > 1) {
      let end = index;
      while (end + 1 < info.length && info[end + 1].bracket) end += 1;
      for (let pass = 0; pass < info[index].bracket; pass += 1) for (let line = index; line <= end; line += 1) slots.push({ line, pass });
      index = end;
    } else slots.push({ line: index, pass: 0 });
  }
  return slots;
}

// Every way the lyric lines of one sung pass can fill the slots, in order. Moves:
//   one   – one line of words under one line of numbers;
//   twice – a line marked /2/ sung over two printed lines that start the same way
//           (first and second ending);
//   pair  – two lines of words under one printed line that has a repeat mark (the
//           repeat is sung with new words).
function fits(template, slots, info) {
  const out = [];
  const walk = (lyric, slot, steps) => {
    if (out.length > 64) return;
    if (lyric === template.length) { if (slot === slots.length) out.push([...steps]); return; }
    if (slot >= slots.length) return;
    const item = template[lyric];
    const here = slots[slot]; const next = slots[slot + 1];
    steps.push({ move: 'one', lyrics: [item], slots: [slot] }); walk(lyric + 1, slot + 1, steps); steps.pop();
    if (item.repeated && next && next.line === here.line + 1 && !info[here.line].repeat && info[here.line].head && info[here.line].head === info[next.line].head) {
      steps.push({ move: 'twice', lyrics: [item], slots: [slot, slot + 1] }); walk(lyric + 1, slot + 2, steps); steps.pop();
    }
    const second = template[lyric + 1];
    if (info[here.line].repeat && second && second.part === item.part) {
      steps.push({ move: 'pair', lyrics: [item, second], slots: [slot] }); walk(lyric + 2, slot + 1, steps); steps.pop();
    }
  };
  walk(0, 0, []);
  return out;
}

// How well a fit's line lengths agree: the mean distance of notes-per-syllable from
// 1 (log scale), plus a small charge for every step that is not one-for-one so the
// plainest reading wins when the lengths say nothing.
function costOf(steps, slots, info, textOf) {
  let total = 0;
  let pairs = 0;
  let extra = 0;
  for (const step of steps) {
    const notes = step.slots.reduce((sum, slot) => sum + info[slots[slot].line].notes, 0) / (step.move === 'twice' ? 2 : 1);
    const sung = step.lyrics.reduce((sum, item) => sum + syllables(textOf(item)), 0) / step.lyrics.length;
    if (notes && sung) { total += Math.abs(Math.log(notes / sung)); pairs += 1; }
    if (step.move !== 'one') extra += 0.1;
  }
  return (pairs ? total / pairs : 1) + extra;
}

const describe = (steps, expand, hasBrackets, chorusOnly) => {
  const twice = steps.filter((step) => step.move === 'twice').length;
  const pair = steps.filter((step) => step.move === 'pair').length;
  return [expand ? 'bracketed lines carry new words the second time' : hasBrackets ? 'bracketed lines repeat the same words' : '',
    twice ? `${twice} line${twice > 1 ? 's' : ''} marked /2/ sung over a first and second ending` : '',
    pair ? `${pair} printed line${pair > 1 ? 's' : ''} with a repeat mark sung with new words the second time` : '',
    chorusOnly ? 'only the chorus has notation' : ''].filter(Boolean).join('; ');
};

// The automatic match. status: clean (one line of words per line of numbers, as
// printed, no brackets), likely (the print's marks and the line lengths point to one
// reading), guess (fits no way, or two readings are about as good), none (no notation
// or no words).
export function autoMap(entry) {
  if (!entry?.notation?.length || !entry.lyrics?.length) return { status: 'none' };
  const stanzas = stanzasOf(entry);
  if (!stanzas.chorus.length && !stanzas.verse.length) return { status: 'none' };
  const info = notationInfo(entry);
  const chorusOnly = info.every((line) => line.chorusMark) && stanzas.chorus.length > 0;
  const order = chorusOnly ? ['chorus'] : stanzas.order;
  const textOf = (item) => lyricText(stanzas, item) || '';
  const lengthOf = (part) => part === 'chorus' ? stanzas.chorus[0]?.lines.length || 0 : stanzas.base;
  const repeated = (part, idx) => stanzas[part].some((stanza) => REPEAT_END.test(stanza.lines[idx] || ''));
  const template = order.flatMap((part) => Array.from({ length: lengthOf(part) }, (_, idx) => ({ part, idx, repeated: repeated(part, idx) })));
  const hasBrackets = info.some((line) => line.bracket > 1);
  const candidates = [];
  for (const expand of hasBrackets ? [false, true] : [false]) {
    const slots = notationSlots(entry, expand);
    for (const steps of fits(template, slots, info)) candidates.push({ expand, slots, steps, cost: costOf(steps, slots, info, textOf) + (expand ? 0.05 : 0) });
  }
  const base = { stanzas, order, chorusOnly, info, template, hasBrackets };
  if (!candidates.length) {
    // No fit: line up in order as far as it goes, and say it is a guess.
    const slots = notationSlots(entry, false);
    const assign = slots.map((_, index) => template[index] ? [{ part: template[index].part, idx: template[index].idx }] : []);
    return finish({ ...base, status: 'guess', expand: false, slots, assign, confidence: 0,
      reason: entry.notationStatus === 'partial' ? 'Only the opening notes are written down so far, so most of the words have no numbers yet.' : `The counts do not fit: ${template.length} lines of words in one sung pass, ${slots.length} printed lines of numbers${hasBrackets ? ` (${notationSlots(entry, true).length} with the brackets played twice)` : ''}. Lined up in order.` });
  }
  candidates.sort((first, second) => first.cost - second.cost);
  const [best, runner] = candidates;
  const margin = runner ? runner.cost - best.cost : Infinity;
  const plain = !hasBrackets && !chorusOnly && best.steps.every((step) => step.move === 'one');
  const status = plain && !runner ? 'clean' : margin >= 0.08 ? 'likely' : 'guess';
  const assign = best.slots.map(() => []);
  best.steps.forEach((step) => step.slots.forEach((slot) => assign[slot].push(...step.lyrics.map(({ part, idx }) => ({ part, idx })))));
  const how = describe(best.steps, best.expand, hasBrackets, chorusOnly);
  return finish({ ...base, status, expand: best.expand, slots: best.slots, assign, readings: candidates.length, margin,
    reason: status === 'guess' ? `The lines fit more than one way and the line lengths do not settle it${how ? ` (best reading: ${how})` : ''}.`
      : status === 'clean' ? 'One line of words for each line of numbers.'
      : `Matched by the print's marks and line lengths: ${how || 'one line of words per line of numbers'}${runner ? ` (best of ${candidates.length} readings)` : ''}.` });
}

// Lyric text for a {part, idx}: from the first stanza of that part that is the usual
// length (an irregular verse does not stand for the verse tune).
export function lyricText(stanzas, item, stanzaIndex) {
  const list = stanzas[item.part] || [];
  if (stanzaIndex !== undefined) return list[stanzaIndex]?.lines[item.idx];
  const reference = item.part === 'verse' ? list.find((stanza) => stanza.lines.length === stanzas.base) : list[0];
  return (reference || list[0])?.lines[item.idx];
}

// Line-length check: notes per syllable far outside the usual range points to a
// mismatch (or a melisma), so the line is marked for a look.
function finish(map) {
  const { stanzas, info } = map;
  map.suspect = [];
  map.assign.forEach((items, slot) => {
    if (!items.length) return;
    const count = items.reduce((sum, item) => sum + syllables(lyricText(stanzas, item) || ''), 0) / items.length;
    const notes = info[map.slots[slot].line].notes;
    const ratio = count ? notes / count : 0;
    if (count && (ratio < 0.55 || ratio > 3.2)) map.suspect.push(slot);
  });
  return map;
}

// The match in use: the learner's own when saved and still valid, else automatic.
export function lineMap(entry) {
  const auto = autoMap(entry);
  if (auto.status === 'none') return auto;
  const saved = readStore()[entry.id];
  if (saved?.assign && typeof saved.expand === 'boolean') {
    const slots = notationSlots(entry, saved.expand);
    const okItem = (item) => item && (item.part === 'chorus' || item.part === 'verse') && Number.isInteger(item.idx) && item.idx >= 0 && auto.stanzas[item.part].some((stanza) => item.idx < stanza.lines.length);
    const valid = saved.assign.length === slots.length && saved.assign.every((items) => Array.isArray(items) && items.length <= 2 && items.every(okItem));
    if (valid) return finish({ ...auto, status: 'yours', auto: auto.status, autoReason: auto.reason, expand: saved.expand, slots, assign: saved.assign.map((items) => items.map(({ part, idx }) => ({ part, idx }))), reason: 'Matched by you on this device.' });
  }
  return auto;
}

export const mapEdited = (entry) => Boolean(readStore()[entry.id]?.assign);
export function saveMap(entry, expand, assign) {
  const store = readStore();
  store[entry.id] = { ...(store[entry.id] || {}), expand, assign };
  return writeStore(store);
}
export function resetMap(entry) {
  const store = readStore();
  if (store[entry.id]) { delete store[entry.id].assign; delete store[entry.id].expand; }
  return writeStore(store);
}
// Per-song choice to show a guessed match stacked anyway.
export const showGuess = (entry) => Boolean(readStore()[entry.id]?.showGuess);
export function setShowGuess(entry, on) {
  const store = readStore();
  store[entry.id] = { ...(store[entry.id] || {}), showGuess: on };
  return writeStore(store);
}
const LAYOUT = 'krar-academy:v3:lyric-layout';
export function lyricLayout() { try { return localStorage.getItem(LAYOUT) === 'split' ? 'split' : 'stacked'; } catch { return 'stacked'; } }
export function setLyricLayout(value) { try { localStorage.setItem(LAYOUT, value === 'split' ? 'split' : 'stacked'); } catch {} }
