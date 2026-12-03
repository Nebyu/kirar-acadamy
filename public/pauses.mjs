// Pauses between phrases for the melody player.
//
// The textbook prints no phrase marks or rests, so a pause can only sit in a gap the
// book does print: after a group of string numbers (the spaces between groups). By
// default a song pauses where the print clearly ends a phrase:
//   * at the end of each printed line;
//   * right before a repeat mark (/2/), so each pass of the repeated phrase ends
//     with a breath.
// The learner can add or remove a pause at any group gap of a song (stored locally),
// and sets one pause length for every song: Off, ½ / 1 / 2 / 4 beats, or "wait for
// me", where playback stops at each pause until a tap or the next note is heard.
//
// Shared form (also read by the play-along evaluation, which treats pauses as rests,
// not hesitations): pausePlan(entry) returns
//   { song, length, points: [{ line, token, beats, source }] }
// where (line, token) is the printed notes group the pause follows (indices into
// parseNotation(entry.notation)), beats is a number of beats at the practice tempo or
// 'wait', and source is 'book' (default) or 'learner' (added by the learner). Played
// events carry the same information as event.rest (beats) and event.wait (true).

import { parseNotation } from './melody.mjs';
import { pauseEdits, playerPrefs, savePauseEdits } from './store.mjs';

// Pause length choices, in beats at the practice tempo ('wait' = wait for me).
export const PAUSE_LENGTHS = [0, 0.5, 1, 2, 4, 'wait'];
export const DEFAULT_PAUSE_LENGTH = 0.5; // the book-layout breath the player always had
export const pauseLabel = (length) => length === 'wait' ? 'Wait for me' : length === 0 ? 'Off' : length === 0.5 ? '½ beat' : `${length} beat${length === 1 ? '' : 's'}`;
export const normalizeLength = (value) => value === 'wait' ? 'wait' : PAUSE_LENGTHS.includes(Number(value)) ? Number(value) : DEFAULT_PAUSE_LENGTH;

export const gapKey = (line, token) => `${line}-${token}`;

// Every gap a pause can sit in: one after each printed group of string numbers.
export function pauseGaps(parsed) {
  const gaps = [];
  parsed.forEach((line, lineIndex) => {
    const notes = line.tokens.map((token, index) => token.type === 'notes' ? index : -1).filter((index) => index >= 0);
    notes.forEach((tokenIndex, order) => {
      const next = line.tokens.slice(tokenIndex + 1).find((token) => token.type !== 'text');
      gaps.push({ line: lineIndex, token: tokenIndex, key: gapKey(lineIndex, tokenIndex), lineEnd: order === notes.length - 1, beforeRepeat: next?.type === 'repeat' });
    });
  });
  return gaps;
}

export const defaultPauseKeys = (parsed) => new Set(pauseGaps(parsed).filter((gap) => gap.lineEnd || gap.beforeRepeat).map((gap) => gap.key));

// The song's pause positions: the defaults plus the learner's additions, minus removals.
export function songPauseKeys(entry, parsed = parseNotation(entry.notation || [])) {
  const keys = defaultPauseKeys(parsed);
  const valid = new Set(pauseGaps(parsed).map((gap) => gap.key));
  const edits = pauseEdits(entry.id);
  edits.remove.forEach((key) => keys.delete(key));
  edits.add.forEach((key) => { if (valid.has(key)) keys.add(key); });
  return keys;
}

export function togglePause(entry, key) {
  const parsed = parseNotation(entry.notation || []);
  const defaults = defaultPauseKeys(parsed);
  const on = !songPauseKeys(entry, parsed).has(key);
  const edits = pauseEdits(entry.id);
  const add = new Set(edits.add); const remove = new Set(edits.remove);
  if (on) { remove.delete(key); if (!defaults.has(key)) add.add(key); }
  else { add.delete(key); if (defaults.has(key)) remove.add(key); }
  savePauseEdits(entry.id, { add: [...add], remove: [...remove] });
  return on;
}

export const resetPauses = (entry) => savePauseEdits(entry.id, null);
export const pausesEdited = (entry) => { const edits = pauseEdits(entry.id); return edits.add.length + edits.remove.length > 0; };

// Map of gap key → beats or 'wait', for buildEvents.
export function pauseMap(entry, length = normalizeLength(playerPrefs().pauseLength), parsed = parseNotation(entry.notation || [])) {
  const map = new Map();
  if (!length) return map;
  songPauseKeys(entry, parsed).forEach((key) => map.set(key, length));
  return map;
}

export function pausePlan(entry, length = normalizeLength(playerPrefs().pauseLength)) {
  const parsed = parseNotation(entry.notation || []);
  const defaults = defaultPauseKeys(parsed);
  const keys = songPauseKeys(entry, parsed);
  const points = length ? pauseGaps(parsed).filter((gap) => keys.has(gap.key)).map((gap) => ({ line: gap.line, token: gap.token, beats: length, source: defaults.has(gap.key) ? 'book' : 'learner' })) : [];
  return { song: entry.id, length, points };
}

// Printed lines with many notes and no pause inside them. The book prints no phrase
// marks, so a long line may hold more than one sung phrase: the learner is told
// where to look rather than the app guessing a break.
export const LONG_LINE = 24;
export function longLines(entry) {
  const parsed = parseNotation(entry.notation || []);
  const keys = songPauseKeys(entry, parsed);
  const gaps = pauseGaps(parsed);
  return parsed.map((line, index) => ({ line: index, notes: line.tokens.reduce((sum, token) => sum + (token.type === 'notes' ? token.digits.length : 0), 0) }))
    .filter(({ line, notes }) => notes > LONG_LINE && !gaps.some((gap) => gap.line === line && !gap.lineEnd && keys.has(gap.key)));
}
