// Finds lines in the verified mezmur library that use the same move a lesson drills,
// so each skill can be practised in a real hymn. Matching works on the printed string
// numbers only; nothing about the songs is inferred beyond what the notation shows.
import { parseNotation } from './melody.mjs';

const moves = {
  'first-strings': { re: /123|234|345|456|654|543|432|321/g, label: 'stepwise runs' },
  'adjacent-strings': { re: /(12|21|23|32|34|43|45|54|56|65)\1/g, label: 'neighbouring strings back and forth' },
  'finger-pairs': { re: /343|434|454|545|353|535/g, label: 'strings 3–4–5 moving together' },
  'steady-pulse': { re: /(\d)\1\1/g, label: 'repeated notes' },
  'wide-jumps': { re: /15|51|26|62|16|61|14|41|25|52|36|63/g, label: 'wide jumps' },
  'ear-training': { re: /1[2-6]1/g, label: 'returns to string 1' },
  'sing-and-play': { re: /123|321|345|543/g, label: 'short singable steps' },
  'melodic-memory': { short: true, label: 'short lines to learn by heart' },
};

const qenetMove = { qenet: true, label: 'this qenet' };
const moveFor = (lessonId) => moves[lessonId] || (lessonId?.startsWith('qenet-') ? { ...qenetMove, id: lessonId.slice(6) } : null);
export const lessonMove = (lessonId) => moveFor(lessonId)?.label || '';

const lineDigits = (line) => line.tokens.filter((token) => token.type === 'notes').map((token) => token.digits.join('')).join('');

// Best-matching lines, at most one per song, preferring songs with complete lyrics and
// lines of a practical length (8–26 notes).
export function lessonLines(library, lessonId, limit = 3) {
  const move = moveFor(lessonId);
  if (!move || !library?.songs) return [];
  const hits = [];
  for (const song of library.songs) {
    if (!song.notation?.length || (move.qenet && song.qenet !== move.id)) continue;
    parseNotation(song.notation).forEach((line, index) => {
      const digits = lineDigits(line);
      if (digits.length < 8 || digits.length > 26) return;
      const count = move.short || move.qenet ? 1 : (digits.match(move.re) || []).length;
      if (!count) return;
      const score = move.short || move.qenet ? 30 - digits.length : count / Math.sqrt(digits.length);
      hits.push({ song, line: index, digits, score: score + (song.lyricsStatus === 'complete' ? 0.25 : 0) });
    });
  }
  hits.sort((first, second) => second.score - first.score || first.song.id.localeCompare(second.song.id));
  const seen = new Set();
  return hits.filter((hit) => !seen.has(hit.song.id) && seen.add(hit.song.id)).slice(0, limit);
}
