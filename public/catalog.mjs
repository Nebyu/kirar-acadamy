// The ten qenet systems, verified against the krar textbook's interval formulas,
// 12-key tables and its letter chart. `root` is the book's default pitch class for string 1.
export const tunings = [
  ['tizita-major', 'Tizita Major', 'ትዝታ ማዠር', [0, 2, 4, 7, 9, 12], 0, 'የዓለምን በደል', '1 · 1 · 1½ · 1 · 1½'],
  ['anchihoye', 'Selechernetih (Anchihoye Lene)', 'ስለቸርነትህ', [0, 1, 5, 6, 9, 12], 0, 'አንቺ ሆዬ ለኔ', '½ · 2 · ½ · 1½ · 1½'],
  ['bati', 'Bati Major', 'ባቲ ማዠር', [0, 4, 5, 7, 11, 12], 0, 'ሐዘነ ልቡና', '2 · ½ · 1 · 2 · ½'],
  ['ambassel', 'Ambassel', 'አምባሰል', [0, 1, 5, 7, 8, 12], 0, 'ቤተ ስብሐት', '½ · 2 · 1 · ½ · 2'],
  ['tizita-minor', 'Tizita Minor', 'ትዝታ ማይነር', [0, 2, 3, 7, 8, 12], 0, 'ንኡስ የዓለምን በደል', '1 · ½ · 2 · ½ · 2'],
  ['tizita-second', 'Tizita 2nd (Dorian)', 'ትዝታ 2nd', [0, 2, 5, 7, 10, 12], 2, 'አንቺ ሆዬ ዶርያን', '1 · 1½ · 1 · 1½ · 1'],
  ['tizita-third', 'Tizita 3rd (Phrygian)', 'ትዝታ 3rd', [0, 3, 5, 8, 10, 12], 4, 'ትዝታ 3ኛ', '1½ · 1 · 1½ · 1 · 1'],
  ['ambassel-mix', 'Ambassel (Mixolydian)', 'አምባሰል', [0, 2, 5, 7, 9, 12], 7, 'አምባሰል ሜክሶሊድያን', '1 · 1½ · 1 · 1 · 1½'],
  ['bati-minor', 'Bati Minor', 'ባቲ ማይነር', [0, 3, 5, 7, 10, 12], 9, 'ባቲ ማይነር', '1½ · 1 · 1 · 1½ · 1'],
  ['bati-lydian', 'Bati (Lydian)', 'ባቲ', [0, 4, 6, 7, 11, 12], 0, 'ባቲ ሊድያን', '2 · 1 · ½ · 2 · ½'],
].map(([id, name, am, offsets, root, bookName, intervals], index) => ({ id, number: index + 1, name, am, offsets, root, bookName, intervals }));

// Letter names exactly as the textbook's 12-key tables print them (one row per string-1 note,
// C to B, strings 1-6; "#" = sharp, "b" = flat). Pitches are set by `offsets`; these rows only
// decide how each note is spelled. null = the printed row is ambiguous, so the generic spelling is used
// (B row of Bati Major p.73 prints "bE", "bG", "bB"; B row of Ambassel p.80 prints "bG").
// Tizita Minor in C follows the p.88 diagram and p.120 chart (Eb, Ab); its p.89 table row prints D#, G#.
const bookRows = {
  'tizita-major': ['C D E G A C', 'C# D# F G# A# C#', 'D E F# A B D', 'Eb F G Bb C Eb', 'E F# G# B C# E', 'F G A C D F', 'F# G# A# C# D# F#', 'G A B D E G', 'Ab Bb C Eb F Ab', 'A B C# E F# A', 'Bb C D F G Bb', 'B C# D# F# G# B'],
  'anchihoye': ['C C# F F# A C', 'C# D F# G A# C#', 'D D# G G# B D', 'Eb E Ab A C Eb', 'E F A A# C# E', 'F F# A# B D F', 'F# G B C D# F#', 'G G# C C# E G', 'Ab A Db D F Ab', 'A A# D D# F# A', 'Bb B Eb E G Bb', 'B C E F G# B'],
  'bati': ['C E F G B C', 'C# F F# G# C C#', 'D F# G A C# D', 'Eb G Ab Bb D Eb', 'E G# A B D# E', 'F A A# C E F', 'F# A# B C# F F#', 'G B C D F# G', 'Ab C Db Eb G Ab', 'A C# D E G# A', 'Bb D Eb F A Bb', null],
  'ambassel': ['C C# F G G# C', 'C# D F# G# A C#', 'D D# G A A# D', 'Eb E Ab Bb B Eb', 'E F A B C E', 'F F# A# C C# F', 'F# G B C# D F#', 'G G# C D D# G', 'Ab A Db Eb E Ab', 'A A# D E F A', 'Bb B Eb F Gb Bb', null],
  'tizita-minor': ['C D Eb G Ab C', 'C# D# E G# A C#', 'D E F A A# D', 'Eb F Gb Bb B Eb', 'E F# G B C E', 'F G G# C C# F', 'F# G# A C# D F#', 'G A A# D D# G', 'Ab Bb B Eb E Ab', 'A B C E F A', 'Bb C Db F Gb Bb', 'B C# D F# G B'],
  'tizita-second': ['C D F G A# C', 'C# D# F# G# B C#', 'D E G A C D', 'Eb F Ab Bb Db Eb', 'E F# A B D E', 'F G A# C D# F', 'F# G# B C# E F#', 'G A C D F G', 'Ab Bb Db Eb Gb Ab', 'A B D E G A', 'Bb C Eb F Ab Bb', 'B C# E F# A B'],
  'tizita-third': ['C D# F G# A# C', 'C# E F# A B C#', 'D F G A# C D', 'Eb Gb Ab B Db Eb', 'E G A C D E', 'F G# A# C# D# F', 'F# A B D E F#', 'G A# C D# F G', 'Ab B Db E Gb Ab', 'A C D F G A', 'Bb Db Eb Gb Ab Bb', 'B D E G A B'],
  'ambassel-mix': ['C D F G A C', 'C# D# F# G# A# C#', 'D E G A B D', 'Eb F Ab Bb C Eb', 'E F# A B C# E', 'F G A# C D F', 'F# G# B C# D# F#', 'G A C D E G', 'Ab Bb Db Eb F Ab', 'A B D E F# A', 'Bb C Eb F G Bb', 'B C# E F# G# B'],
  'bati-minor': ['C D# F G A# C', 'C# E F# G# B C#', 'D F G A C D', 'Eb Gb Ab Bb Db Eb', 'E G A B D E', 'F G# A# C D# F', 'F# A B C# E F#', 'G A# C D F G', 'Ab B Db Eb Gb Ab', 'A C D E G A', 'Bb Db Eb F Ab Bb', 'B D E F# A B'],
  'bati-lydian': ['C E F# G B C', 'C# F G G# C C#', 'D F# G# A C# D', 'Eb G A Bb D Eb', 'E G# A# B D# E', 'F A B C E F', 'F# A# C C# F F#', 'G B C# D F# G', 'Ab C D Eb G Ab', 'A C# D# E G# A', 'Bb D E F A Bb', 'B D# F F# A# B'],
};
const genericNames = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const display = (name) => name.replace('#', '♯').replace(/^([A-G])b$/, '$1♭');
// The six string names of `tuning` with string 1 on pitch class `key`, spelled as in the book.
export function qenetLetters(tuning, key) {
  const pc = ((key % 12) + 12) % 12;
  const row = bookRows[tuning.id]?.[pc];
  return row ? row.split(' ').map(display) : tuning.offsets.map((offset) => genericNames[(pc + offset) % 12]);
}

export const routine = [
  { id: 'tune', title: 'Tune & orient', minutes: 3, icon: 'sliders', description: 'Play strings 1–6 slowly. Listen for a clear tone and let the octave ring.', tool: 'tuning' },
  { id: 'voice', title: 'Warm up your voice', minutes: 4, icon: 'wave', description: 'Relax your jaw and shoulders. Hum gently, then sing “la” in a comfortable range.', tool: 'ear' },
  { id: 'fingers', title: 'Build finger independence', minutes: 5, icon: 'music', description: 'Alternate strings 3–4 and 4–5 at an easy pace. Rest whenever you feel tension.', tool: 'lesson:finger-pairs' },
  { id: 'rhythm', title: 'Find a steady pulse', minutes: 5, icon: 'clock', description: 'Count four beats aloud as you pluck. Listen for even spacing, not speed.', tool: 'lesson:steady-pulse' },
  { id: 'melody', title: 'Listen, play & sing', minutes: 6, icon: 'book', description: 'Play one short phrase, hum it back, then try singing it while you pluck.', tool: 'lesson:sing-and-play' },
  { id: 'mezmur', title: 'Study one mezmur phrase', minutes: 5, icon: 'music', description: 'Open a mezmur, play its melody slowly, then sing along while you read the string numbers.', tool: 'library' },
  { id: 'reflect', title: 'Cool down & reflect', minutes: 2, icon: 'chart', description: 'Rest your hands. Name one thing that improved and one thing to revisit tomorrow.' },
];

export const lessons = [
  { id: 'first-strings', level: 'Beginner', title: 'Your first six strings', description: 'Meet the krar and play your first scale.', bpm: 60, pattern: '123456 654321', focus: ['Rest the resonator securely and keep your wrist loose.', 'In Tizita Major, pluck each string softly from 1 to 6. String 6 repeats the root an octave higher.', 'Play back down without looking. Repeat until each note sounds clean.'] },
  { id: 'adjacent-strings', level: 'Beginner', title: 'Adjacent strings', description: 'Move between neighbors with a relaxed hand.', bpm: 60, pattern: '1212 2323 3434 4545 5656', focus: ['Place your hand comfortably over a nearby pair of strings.', 'Alternate one pluck on each beat. Notice how little movement is needed.', 'Move to the next pair only when both notes speak clearly.'] },
  { id: 'finger-pairs', level: 'Beginner', title: 'Finger independence', description: 'Give your quieter fingers time to develop.', bpm: 65, pattern: '3434 4545 3535 4543', focus: ['Begin with 3–4, then try 4–5. Let your hand rest between groups.', 'Repeat the groups with similar volume on both notes.', 'Try five relaxed repetitions at this tempo before speeding up.'] },
  { id: 'steady-pulse', level: 'Beginner', title: 'A steady pulse', description: 'Make repeated notes and rests feel even.', bpm: 65, pattern: '1111 2222 3434 5-1-', focus: ['Count “one, two, three, four” aloud before playing.', 'Give every number one beat and let a dash carry the previous note for one beat.', 'Play the phrase with the reference, then try it without audio.'] },
  { id: 'wide-jumps', level: 'Intermediate', title: 'Wide jumps', description: 'Find distant strings without reaching hard.', bpm: 70, pattern: '1515 2626 4141 531-', focus: ['Locate the destination string before plucking.', 'Use small, economical movements and keep the tone even.', 'Practice in two-note groups, then connect the whole line.'] },
  { id: 'ear-training', level: 'Intermediate', title: 'Recognize a string by ear', description: 'Hear the difference before you name it.', bpm: 70, pattern: '1213 1415 161-', focus: ['Play string 1 first to establish a home note.', 'Hum the second note of each pair before looking at its number.', 'Use the ear quiz to identify strings 1–6 from their pitches.'] },
  { id: 'subdivisions', level: 'Intermediate', title: 'Rhythm & subdivisions', description: 'Fit two notes inside the same beat.', bpm: 80, pattern: '1232 3432 4543 211-', focus: ['Clap four quarter notes and count “one and two and”.', 'Play the pattern with one note per beat, then select two notes per beat.', 'Keep your foot tapping at the original pace as your fingers move faster.'] },
  { id: 'sing-and-play', level: 'Intermediate', title: 'Sing while you play', description: 'Join a gentle voice to a simple krar line.', bpm: 70, pattern: '123- 321- 345- 543-', focus: ['Listen to one group, then hum it without playing.', 'Pluck only the first note while singing the rest.', 'Add the other plucks once the sung phrase feels easy. Transpose if the pitch is uncomfortable.'] },
  { id: 'melodic-memory', level: 'Advanced', title: 'Play from memory', description: 'Learn phrases by listening, not only reading.', bpm: 80, pattern: '1324 3543 1231 5-1-', focus: ['Listen to one group twice before lifting your hand.', 'Turn away from the numbers, hum the line and find it on the krar.', 'Connect the phrases, then record yourself and compare the phrasing.'] },
  { id: 'qenet-color', level: 'Advanced', title: 'Compare qenet colors', description: 'Hear how the same fingering changes character.', bpm: 75, pattern: '1234 5432 351-', focus: ['Play the exercise in Tizita Major, then keep the same key and switch to Tizita Minor.', 'Compare strings 3 and 5; sing each change before playing.', 'Repeat with Bati and Anchihoye and describe what you hear.'] },
  { id: 'mezmur-phrasing', level: 'Advanced', title: 'Mezmur phrasing', description: 'Let the sung text guide the ornament and rhythm.', bpm: 70, pattern: '123- 234- 321-', focus: ['Choose a source recording from the library and listen to one short passage.', 'Listen for breath, text stress and the end of each phrase. The practice pattern below is a drill, not a hymn.', 'Check any numbered transcription with a singer who knows the same version.'] },
  { id: 'accompaniment', level: 'Advanced', title: 'Accompany a congregation', description: 'Support the singing without crowding it.', bpm: 65, pattern: '1--- 5--- 1--- 1---', focus: ['Ask the group leader which key and version they sing, and when accompaniment is appropriate.', 'Give a clear starting pitch. Rehearse a sparse pulse under the singers and leave space for breaths.', 'Follow the lead singer’s cues rather than imposing the practice tempo. Review one verse together.'] },
];

// Qenet track: the same five string-number variations in each of the ten qenet, so the
// hand learns one set of moves and the ear hears how each tuning colours it. These are
// practice drills, not hymn melodies; each lesson ends with a real line from the library.
export const qenetVariations = [
  { id: 'scale', name: 'Scale up and down', pattern: '123456 654321' },
  { id: 'pairs', name: 'Neighbour pairs', pattern: '1212 2323 3434 4545 5656' },
  { id: 'skips', name: 'Skip a string', pattern: '1324 3546 6453 4231' },
  { id: 'chords', name: 'Broken chords', pattern: '135 246 531 642' },
  { id: 'jumps', name: 'Wide jumps and octave', pattern: '1515 2626 1616 161-' },
];

lessons.push(...tunings.map((tuning) => ({
  id: `qenet-${tuning.id}`,
  level: 'Qenet',
  qenet: tuning.id,
  title: `${tuning.number}. ${tuning.name}`,
  description: `Five finger variations in ${tuning.name}, then a mezmur line in the same tuning.`,
  bpm: 66,
  pattern: qenetVariations[0].pattern,
  variations: qenetVariations,
  focus: [
    'Tune your krar to this qenet with the tuner below the exercise, string by string.',
    'Play each variation slowly with the click. Tick it once every note sounds clean and even, then try it without looking.',
    'Finish with the mezmur line from this qenet. Listen first, then play along slowly.',
  ],
})));

// The mezmur library lives in /data/mezmur-library.json (static JSON, cached offline).
export const libraryUrl = '/data/mezmur-library.json';
