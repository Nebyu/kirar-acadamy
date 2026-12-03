// Local-first storage for practice progress, favourites, mezmur history and tempo
// preferences. Everything lives in this browser (localStorage), so the app works on
// any static host. When the optional /api/progress service exists (Netlify), entries
// from the server journal are merged in and new entries are mirrored to it.

const keys = {
  entries: 'krar-academy:v3:entries',
  favorites: 'krar-academy:v3:favorites',
  history: 'krar-academy:v3:mezmur-history',
  prefs: 'krar-academy:v3:mezmur-prefs',
  player: 'krar-academy:v3:player-prefs',
  lessonMarks: 'krar-academy:v3:lesson-marks',
  visits: 'krar-academy:v3:last-visits',
  pauses: 'krar-academy:v3:pauses',
  evaluations: 'krar-academy:v3:evaluations',
};

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch { return fallback; }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const storageAvailable = (() => {
  try { localStorage.setItem('krar-academy:probe', '1'); localStorage.removeItem('krar-academy:probe'); return true; } catch { return false; }
})();

const entryKey = (entry) => `${entry.kind}|${entry.item}`;
const validEntry = (entry) => entry && typeof entry.kind === 'string' && typeof entry.item === 'string' && typeof entry.day === 'string' && Number.isFinite(entry.minutes);

export function loadEntries() {
  const entries = read(keys.entries, []);
  return Array.isArray(entries) ? entries.filter(validEntry) : [];
}

export function saveEntries(entries) {
  return write(keys.entries, entries);
}

// Union by kind+item: keeps every local entry and adds server entries not yet stored here.
export function mergeEntries(local, remote) {
  const seen = new Set(local.map(entryKey));
  const merged = [...local];
  for (const entry of remote.filter(validEntry)) {
    if (!seen.has(entryKey(entry))) { merged.push({ kind: entry.kind, item: entry.item, day: entry.day, minutes: entry.minutes, note: entry.note || '' }); seen.add(entryKey(entry)); }
  }
  return merged.sort((first, second) => second.day.localeCompare(first.day));
}

export const favorites = () => new Set(read(keys.favorites, []));
export function toggleFavorite(id) {
  const set = favorites();
  if (set.has(id)) set.delete(id); else set.add(id);
  write(keys.favorites, [...set]);
  return set.has(id);
}

export const mezmurHistory = () => {
  const history = read(keys.history, []);
  return Array.isArray(history) ? history : [];
};
// One entry per song visit: a repeated call with the same visit id updates the entry.
export function recordMezmurPractice(id, seconds, visit = '') {
  if (!id || seconds < 3) return;
  const history = mezmurHistory();
  const entry = { id, at: new Date().toISOString(), seconds: Math.round(seconds), visit };
  if (visit && history[0]?.visit === visit) history[0] = entry; else history.unshift(entry);
  write(keys.history, history.slice(0, 300));
}

export const songPrefs = (id) => ({ bpm: 72, speed: 1, instrument: 'krar', transpose: 0, octave: 4, ...(read(keys.prefs, {})[id] || {}) });
export function saveSongPrefs(id, changes) {
  const all = read(keys.prefs, {});
  all[id] = { ...(all[id] || {}), ...changes };
  write(keys.prefs, all);
}

// Practice-tool settings shared by every song: count-in beats, speed build-up, pause
// length between phrases (beats or 'wait'), whether "wait for me" listens for the next
// note, and whether the practice row of the player is open.
export const playerPrefs = () => ({ countIn: 0, rampUp: false, toolsOpen: false, pauseLength: 0.5, pauseListen: false, ...(read(keys.player, {}) || {}) });
export function savePlayerPrefs(changes) {
  write(keys.player, { ...playerPrefs(), ...changes });
}

// The learner's pause edits per song, relative to the default pauses (see pauses.mjs):
// { [songId]: { add: ['line-token', …], remove: [...] } }.
export function pauseEdits(id) {
  const edits = read(keys.pauses, {})[id] || {};
  return { add: Array.isArray(edits.add) ? edits.add : [], remove: Array.isArray(edits.remove) ? edits.remove : [] };
}
export function savePauseEdits(id, edits) {
  const all = read(keys.pauses, {});
  if (edits && (edits.add.length || edits.remove.length)) all[id] = edits; else delete all[id];
  return write(keys.pauses, all);
}

// Local days (YYYY-MM-DD) with at least `minSeconds` of melody-player practice.
export function mezmurPracticeDays(dayKey, minSeconds = 60) {
  const totals = new Map();
  for (const item of mezmurHistory()) {
    const time = Date.parse(item?.at);
    if (!Number.isFinite(time) || !Number.isFinite(item.seconds)) continue;
    const day = dayKey(new Date(time));
    totals.set(day, (totals.get(day) || 0) + item.seconds);
  }
  return new Set([...totals].filter(([, seconds]) => seconds >= minSeconds).map(([day]) => day));
}

// Per-lesson practice marks kept on this device: variations ticked, best clean tempo
// and the listening-check score.
export function lessonMarks(id) {
  const mark = read(keys.lessonMarks, {})[id] || {};
  return { variations: Array.isArray(mark.variations) ? mark.variations : [], best: Number(mark.best) || 0, right: Number(mark.right) || 0, tries: Number(mark.tries) || 0, tempo: Number(mark.tempo) || 0 };
}
export function saveLessonMarks(id, changes) {
  const all = read(keys.lessonMarks, {});
  all[id] = { ...lessonMarks(id), ...changes };
  write(keys.lessonMarks, all);
  return all[id];
}

// The last lesson and the last mezmur opened on this device ({ id, at } each), for the
// home page's "Continue where you left off" shortcut.
export function lastVisits() {
  const visits = read(keys.visits, {});
  return visits && typeof visits === 'object' ? visits : {};
}
export function recordVisit(kind, id) {
  if (!id) return;
  write(keys.visits, { ...lastVisits(), [kind]: { id, at: new Date().toISOString() } });
}

// Play-along check results per lesson or mezmur (newest first, up to 30 each):
// { at, mode: 'timed' | 'wait', bpm, part, pass, scores: { accuracy, timing?, fluency } }.
export function evaluations(key) {
  const list = read(keys.evaluations, {})[key];
  return Array.isArray(list) ? list.filter((item) => item && item.scores && Number.isFinite(item.bpm)) : [];
}
export function saveEvaluation(key, attempt) {
  const all = read(keys.evaluations, {});
  all[key] = [attempt, ...(Array.isArray(all[key]) ? all[key] : [])].slice(0, 30);
  return write(keys.evaluations, all);
}
